/**
 * 对照实验（2026-11-15）：同一批账、同一批原话，「直接发给通用 AI 对话」对「走 TripSplit 录入 + 代码结算」。
 * 要回答的问题：DeepSeek 也能听懂一句话记账，用户自己开个对话、写一段提示词，和这个产品最后算出来的账差多少。
 *
 * 账本：复用核账评测的 12 本构造账本（eval/reconcile-cases.ts），只留没埋问题的账目，账面就是真值。
 * 原话：每笔一句，谁付、多少、谁分都说全。原来有文字 / 语音原话的沿用，没说谁分的补半句；手动、截图录入的按账面另写一句。
 *
 * 运行：npx tsx scripts/eval-chat-baseline.ts <arm> [--label x] [--only c01,c02] [--concurrency 4] [--dry]
 *   product      产品路径：extract()（默认 sonnet）→ decide() → 代码结算。被追问时按真值补一句；补完仍不入账的算手动补全（按真值记）。
 *   product-cmp  同上，录入解析换成 COMPARE_ENV_FILE 指的模型（同一份提示词、同一个 schema、同一个 decide()）。
 *   chat-turns   通用 AI 对话：开头一段提示词，之后一句一轮发过去，最后说「结算」。
 *   chat-paste   通用 AI 对话：所有原话编号后一次贴过去，直接要结算。
 *   --dry        只打印账本和原话，不调模型。
 * 对话两个 arm 默认走 scripts/compare.ts 的配置（COMPARE_ENV_FILE、COMPARE_EXTRA_BODY，关思考传 '{"thinking":{"type":"disabled"}}'）。
 *   --chat-model claude-sonnet-5-5 [--thinking]：对话改走 Anthropic 接口（不带系统提示、不带工具，就是一个普通对话）；--thinking 打开自适应思考。
 *   2026-11-15 腾讯云上那把 DeepSeek key 的免费额度跑到一半用完，剩下的账本用这个开关拿 Claude 的模型顶上。
 *
 * 判分：每人净额和真值比，所有人都差在 1 元以内算这本账结算正确（分摊到分时进位方式不同会差几分钱，不算错）。
 * 结果写到 eval/results/chat-baseline/<时间>-<arm>[-label].json。
 */
import Anthropic from "@anthropic-ai/sdk";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { reconcileCases } from "../eval/reconcile-cases";
import { decide, extract } from "../lib/extract/extract";
import { systemPrompt, userContent } from "../lib/extract/prompt";
import { ModelOutputSchema, type ExtractRequest, type ExtractResponse } from "../lib/extract/schema";
import { computeBalances, round2 } from "../lib/settle";
import type { Expense, Trip } from "../lib/types";
import { compareConfig, compareJSON } from "./compare";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}

/* ---------- 账本和原话 ---------- */
type Entry = { id: string; text: string; kind: string; truth: Expense };
type Ledger = { id: string; title: string; size: string; trip: Trip; entries: Entry[]; fx: { code: string; rate: number } | null };

const CUR: Record<string, string> = { JPY: "日元", THB: "泰铢", CNY: "人民币" };
const nameOf = (trip: Trip, id: string) => trip.members.find((m) => m.id === id)?.name ?? id;
function listNames(trip: Trip, ids: string[]) {
  const ns = ids.map((id) => nameOf(trip, id));
  return ns.length <= 2 ? ns.join("和") : `${ns.slice(0, -1).join("、")}和${ns[ns.length - 1]}`;
}
const splitMode = (e: Expense) => e.split?.mode ?? (e.shares ? "shares" : "equal");
/** 这笔账属于哪种分法：评分时按它分组。 */
function kindOf(trip: Trip, e: Expense): string {
  if (e.treat) return "请客";
  if (splitMode(e) !== "equal") return "按份数";
  if (!e.participantIds.includes(e.payerId)) return "替人垫付";
  if (e.participantIds.length < trip.members.length) return "部分人";
  return "全员均摊";
}
function whoClause(trip: Trip, e: Expense, k: number): string {
  const n = trip.members.length;
  const P = nameOf(trip, e.payerId);
  const kind = kindOf(trip, e);
  if (kind === "按份数") return `，${P}算两份，其他人一人一份`;
  if (kind === "全员均摊") return ["，大家一起", `，${n} 个人 AA`, "，大家平摊"][k % 3];
  if (kind === "部分人") return `，只有${listNames(trip, e.participantIds)}${e.participantIds.length === 2 ? "两个人" : ""}分`;
  return "";
}
function unitOf(e: Expense, foreignTrip: boolean) {
  if (e.currency !== "CNY") return ` ${CUR[e.currency] ?? e.currency}`;
  return foreignTrip ? " 人民币" : "";
}
/** 原话里已经说了谁分 */
const SAYS_WHO = /大家|个人|只有|垫付|算两份|平摊|AA|不用 A/;
function sentence(trip: Trip, e: Expense, k: number, foreignTrip: boolean): string {
  const P = nameOf(trip, e.payerId);
  const U = unitOf(e, foreignTrip);
  const kind = kindOf(trip, e);
  const said = e.evidence && (e.evidence.kind === "text" || e.evidence.kind === "voice") ? e.evidence.text : undefined;
  if (said) return SAYS_WHO.test(said) ? said : said + whoClause(trip, e, k);
  if (kind === "请客") return `${P}请大家的${e.note} ${e.amount}${U}，不用 A`;
  if (kind === "替人垫付") return `${P}帮${listNames(trip, e.participantIds)}垫付的${e.note} ${e.amount}${U}，${P}没参加`;
  return [`${P}付了${e.note} ${e.amount}${U}`, `${e.note} ${e.amount}${U}，${P}付的`][k % 2] + whoClause(trip, e, k);
}

function ledgers(): Ledger[] {
  return reconcileCases().map((c) => {
    const planted = new Set(c.truth.flatMap((t) => t.ids));
    const trip: Trip = { ...c.snap.trip, rules: undefined };
    const all = trip.members.map((m) => m.id);
    const fxE = c.snap.expenses.find((e) => e.currency !== "CNY" && e.rate);
    const fx = fxE ? { code: fxE.currency, rate: fxE.rate! } : null;
    const keep = c.snap.expenses.filter((e) => !planted.has(e.id) && e.status === "confirmed" && e.amount > 0 && e.participantIds.length > 0 && all.includes(e.payerId));
    return { id: c.id, title: c.title.split(" · ").slice(0, 2).join(" · "), size: c.size, trip, fx, entries: keep.map((e, i) => ({ id: e.id, text: sentence(trip, e, i, !!fx), kind: kindOf(trip, e), truth: e })) };
  });
}

/* ---------- 判分 ---------- */
function netsOf(trip: Trip, expenses: Expense[]): Record<string, number> {
  return Object.fromEntries(computeBalances(trip, expenses, []).map((b) => [nameOf(trip, b.memberId), b.net]));
}
function score(truth: Record<string, number>, got: Record<string, number> | null) {
  if (!got) return { correct: false, exact: false, maxDiff: null as number | null, moved: null as number | null, diffs: null as Record<string, number> | null };
  const diffs = Object.fromEntries(Object.keys(truth).map((n) => [n, round2((got[n] ?? 0) - truth[n])]));
  const abs = Object.values(diffs).map(Math.abs);
  const maxDiff = Math.max(...abs);
  return { correct: maxDiff <= 1, exact: maxDiff <= 0.011, maxDiff: round2(maxDiff), moved: round2(abs.reduce((a, b) => a + b, 0) / 2), diffs };
}

/* ---------- 产品路径 ---------- */
async function extractCompare(req: ExtractRequest): Promise<ExtractResponse> {
  const user = userContent(req).flatMap((b) => (b.type === "text" ? [{ type: "text" as const, text: b.text }] : []));
  const res = await compareJSON({ system: systemPrompt(req.trip, req.habits ?? []), user, schema: ModelOutputSchema, maxTokens: 2048 });
  if (!res.output) throw new Error(`模型输出不符合结构：${res.problem}`);
  return { ...decide(req.trip, res.output), usage: res.usage, usageDetail: { input: res.usage.input, cacheWrite: 0, cacheRead: 0, output: res.usage.output } };
}
function oracle(l: Ledger, e: Expense): string {
  const P = nameOf(l.trip, e.payerId);
  const kind = kindOf(l.trip, e);
  const who = kind === "请客" ? `${P}请客，其他人不用出` : kind === "替人垫付" ? `是帮${listNames(l.trip, e.participantIds)}垫付的，${P}自己没参加` : kind === "按份数" ? `${P}算两份，其他人一人一份` : kind === "部分人" ? `只有${listNames(l.trip, e.participantIds)}分` : "大家一起分";
  return `${P}付的，${e.amount}${unitOf(e, !!l.fx).trim() || "元"}，${who}`;
}
function wrongFields(trip: Trip, truth: Expense, got: Expense): string[] {
  const w: string[] = [];
  if (Math.abs(got.amount - truth.amount) > 0.001) w.push("金额");
  if (got.currency !== truth.currency) w.push("币种");
  if (got.payerId !== truth.payerId) w.push("付款人");
  if ([...got.participantIds].sort().join() !== [...truth.participantIds].sort().join()) w.push("参与人");
  if (!!got.treat !== !!truth.treat) w.push("请客");
  const weights = (e: Expense) => (splitMode(e) === "equal" ? "" : e.participantIds.map((id) => `${id}:${e.split?.values?.[id] ?? e.shares?.[id] ?? 1}`).sort().join());
  if (splitMode(truth) !== splitMode(got) || weights(truth) !== weights(got)) w.push("分摊方式");
  return w;
}
type Usage = { input: number; cacheWrite: number; cacheRead: number; output: number };
async function runProduct(l: Ledger, useCompare: boolean, usage: Usage) {
  const call = async (req: ExtractRequest) => {
    for (let a = 0; ; a++) {
      try {
        const r = useCompare ? await extractCompare(req) : await extract(req);
        if (r.usageDetail) for (const k of ["input", "cacheWrite", "cacheRead", "output"] as const) usage[k] += r.usageDetail[k];
        return r;
      } catch (err) {
        if (a >= 2) return null;
        await new Promise((res) => setTimeout(res, 1500 * (a + 1)));
        void err;
      }
    }
  };
  const booked: Expense[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const en of l.entries) {
    const t0 = Date.now();
    const req: ExtractRequest = { trip: l.trip, kind: "text", text: en.text };
    let r = await call(req);
    let path: "auto" | "ask" | "manual" | "reject" | "error" = r ? (r.decision === "auto" ? "auto" : r.decision === "ask" ? "ask" : "reject") : "error";
    const first = r?.decision ?? "error";
    const questions = r?.decision === "ask" ? r.questions : [];
    if (r && r.decision === "ask") {
      const r2 = await call({ ...req, supplement: oracle(l, en.truth), previous: r.raw });
      if (r2 && r2.decision === "auto") r = r2;
      else path = "manual";
    }
    const ms = Date.now() - t0;
    let e: Expense;
    if ((path === "auto" || path === "ask") && r) {
      const d = r.draft;
      e = { ...en.truth, amount: d.amount ?? 0, currency: d.currency, rate: d.currency === l.trip.currency ? undefined : l.fx && d.currency === l.fx.code ? l.fx.rate : undefined, payerId: d.payerId ?? "", participantIds: d.participantIds ?? [], treat: d.treat, split: d.split, shares: undefined, evidence: undefined, source: "text", confidence: d.confidence, status: "confirmed" };
    } else {
      // 手动补全 / 被拒后用表单记：用户照着真值填，这一笔是对的，但要算一次人工
      e = en.truth;
    }
    booked.push(e);
    const wrong = path === "auto" || path === "ask" ? wrongFields(l.trip, en.truth, e) : [];
    rows.push({ id: en.id, kind: en.kind, text: en.text, first, path, questions, wrong, ms });
  }
  return { booked, rows };
}

/* ---------- 通用 AI 对话 ---------- */
type Msg = { role: "system" | "user" | "assistant"; content: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type ChatUsage = { input: number; output: number; cacheWrite: number; cacheRead: number };
/** --chat-model 给了就走 Anthropic，否则走 .env.compare 里配的 OpenAI 兼容接口。 */
const CHAT = { model: null as string | null, thinking: false };
let _anthropic: Anthropic | null = null;
async function chatAnthropic(messages: Msg[], maxTokens: number, usage: ChatUsage): Promise<string> {
  _anthropic ??= new Anthropic();
  // 普通对话应用都会缓存前文；这里给最后一条用户消息打缓存点，只影响计费，不影响回答。
  const msgs = messages.map((m, i) => ({ role: m.role as "user" | "assistant", content: [{ type: "text" as const, text: m.content, ...(i === messages.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}) }] }));
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await _anthropic.messages.create({ model: CHAT.model!, max_tokens: maxTokens, messages: msgs, ...(CHAT.thinking ? { thinking: { type: "adaptive" as const } } : {}) });
      usage.input += res.usage.input_tokens;
      usage.cacheWrite += res.usage.cache_creation_input_tokens ?? 0;
      usage.cacheRead += res.usage.cache_read_input_tokens ?? 0;
      usage.output += res.usage.output_tokens;
      const out = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
      if (out) return out;
      if (attempt >= 2) throw new Error(`空回复（stop_reason=${res.stop_reason}）`);
      maxTokens = Math.min(32_000, maxTokens * 2);
    } catch (err) {
      if (attempt >= 4 || (err instanceof Anthropic.APIError && err.status && err.status < 500 && err.status !== 429)) throw err;
      await sleep(3000 * (attempt + 1));
    }
  }
}
async function chat(messages: Msg[], maxTokens: number, usage: ChatUsage): Promise<string> {
  if (CHAT.model) return chatAnthropic(messages, maxTokens, usage);
  const cfg = compareConfig();
  const body: Record<string, unknown> = { model: cfg.model, messages, max_tokens: maxTokens };
  if (process.env.COMPARE_EXTRA_BODY) Object.assign(body, JSON.parse(process.env.COMPARE_EXTRA_BODY));
  let last = "";
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) });
      const text = (await res.text()).replaceAll(cfg.apiKey, "***");
      if (res.ok) {
        const j = JSON.parse(text) as { choices?: { message?: { content?: unknown }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
        usage.input += j.usage?.prompt_tokens ?? 0;
        usage.output += j.usage?.completion_tokens ?? 0;
        const c = j.choices?.[0]?.message?.content;
        const out = (typeof c === "string" ? c : "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
        if (out) return out;
        last = `空回复（finish_reason=${j.choices?.[0]?.finish_reason}）`;
        // 思考把输出额度用完了：放宽再试
        body.max_tokens = Math.min(32_000, Number(body.max_tokens) * 2);
        continue;
      }
      last = `${res.status} ${text.slice(0, 200)}`;
      if (res.status === 429 || res.status >= 500) { await sleep(3000 * (attempt + 1)); continue; }
      break;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
      await sleep(3000 * (attempt + 1));
    }
  }
  throw new Error(`对话接口报错：${last}`);
}
function intro(l: Ledger, turns: boolean): string {
  const t = l.trip;
  const fx = l.fx ? `${CUR[l.fx.code]}按 1 ${CUR[l.fx.code]} = ${l.fx.rate} 元人民币折算。` : "";
  const head = `我们 ${t.members.length} 个人（${t.members.map((m) => m.name).join("、")}）一起出去旅行，我是${nameOf(t, t.selfMemberId ?? t.members[0].id)}，负责记账。`;
  return turns ? `${head}接下来我会把每一笔花销发给你，你帮我记着。${fx}最后我说“结算”的时候，告诉我每个人该收还是该付多少钱（人民币），以及谁转给谁。` : `${head}${fx}`;
}
const FINAL = "先简单说明，最后单独列一段“净额”，每人一行，格式“姓名：金额”，应收为正、应付为负，单位人民币，保留两位小数。";
function parseNets(raw: string, names: string[]): Record<string, number> | null {
  const text = raw.replace(/[*`_]/g, "");
  const i = text.lastIndexOf("净额");
  const tail = i >= 0 ? text.slice(i) : text;
  const out: Record<string, number> = {};
  for (const nm of names) {
    const re = new RegExp(`${nm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[：:]([^0-9\\n]{0,10}?)([0-9][0-9,]*(?:\\.[0-9]+)?)([^\\n]{0,12})`, "g");
    let m: RegExpExecArray | null;
    let last: RegExpExecArray | null = null;
    while ((m = re.exec(tail))) last = m;
    if (!last) return null;
    const pre = last[1];
    const post = last[3];
    const neg = /[-−–—﹣－]/.test(pre) || /应付|需付|要付|应支付|付出|欠/.test(pre) || (!/[+＋]|应收/.test(pre) && /应付|需付|要付|应支付/.test(post));
    out[nm] = (neg ? -1 : 1) * Number(last[2].replace(/,/g, ""));
  }
  return out;
}
async function runChat(l: Ledger, turns: boolean, usage: ChatUsage) {
  const messages: Msg[] = [];
  const replies: string[] = [];
  let final: string;
  const t0 = Date.now();
  if (turns) {
    messages.push({ role: "user", content: intro(l, true) });
    messages.push({ role: "assistant", content: await chat(messages, 4096, usage) });
    for (const en of l.entries) {
      messages.push({ role: "user", content: en.text });
      const r = await chat(messages, 4096, usage);
      replies.push(r.slice(0, 160));
      messages.push({ role: "assistant", content: r });
    }
    messages.push({ role: "user", content: `结算。${FINAL}` });
    final = await chat(messages, 16_000, usage);
  } else {
    messages.push({ role: "user", content: `${intro(l, false)}下面是这次旅行的全部花销，帮我结算：每个人该收还是该付多少钱（人民币），以及谁转给谁。\n\n${l.entries.map((en, i) => `${i + 1}. ${en.text}`).join("\n")}\n\n${FINAL}` });
    final = await chat(messages, 16_000, usage);
  }
  return { final, replies, ms: Date.now() - t0 };
}

/* ---------- 主流程 ---------- */
async function pool<T, R>(items: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await f(items[k]); } }));
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const arm = argv[0];
  const opt = (name: string) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const label = opt("--label");
  const only = opt("--only")?.split(",");
  const conc = Number(opt("--concurrency") ?? 4);
  let all = ledgers();
  if (only) all = all.filter((l) => only.includes(l.id));

  if (argv.includes("--dry") || !arm) {
    for (const l of all) {
      const kinds: Record<string, number> = {};
      for (const en of l.entries) kinds[en.kind] = (kinds[en.kind] ?? 0) + 1;
      console.log(`\n== ${l.id} ${l.title}｜${l.trip.members.length} 人｜${l.entries.length} 笔｜${JSON.stringify(kinds)}${l.fx ? `｜${l.fx.code} ${l.fx.rate}` : ""}`);
      console.log(intro(l, true));
      for (const en of l.entries.slice(0, argv.includes("--all") ? 999 : 6)) console.log(`  [${en.kind}] ${en.text}`);
      console.log("  真值净额：", JSON.stringify(netsOf(l.trip, l.entries.map((e) => e.truth))));
    }
    console.log(`\n共 ${all.length} 本、${all.reduce((a, l) => a + l.entries.length, 0)} 笔`);
    return;
  }
  if (!["product", "product-cmp", "chat-turns", "chat-paste"].includes(arm)) throw new Error("arm 只认 product / product-cmp / chat-turns / chat-paste");

  const isChat = arm.startsWith("chat");
  CHAT.model = isChat ? opt("--chat-model") ?? null : null;
  CHAT.thinking = argv.includes("--thinking");
  const cmp = arm !== "product" && !CHAT.model ? compareConfig() : null;
  const { EXTRACT_MODEL } = await import("../lib/claude");
  const { estimateCostDetailed } = await import("../lib/telemetry");
  const model = CHAT.model ?? (cmp ? cmp.model : EXTRACT_MODEL);
  const usage: Usage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  const chatUsage: ChatUsage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  const t0 = Date.now();

  const results = await pool(all, conc, async (l) => {
    const truth = netsOf(l.trip, l.entries.map((e) => e.truth));
    const names = l.trip.members.map((m) => m.name);
    try {
      if (isChat) {
        const r = await runChat(l, arm === "chat-turns", chatUsage);
        const got = parseNets(r.final, names);
        const s = score(truth, got);
        console.log(`${s.correct ? "✓" : "✗"} ${l.id} ${String(l.entries.length).padStart(2)} 笔  最大偏差 ${s.maxDiff ?? "解析失败"}  错分金额 ${s.moved ?? "-"}  ${Math.round(r.ms / 1000)}s`);
        return { id: l.id, title: l.title, size: l.size, members: names.length, entries: l.entries.length, truth, got, ...s, ms: r.ms, final: r.final, replies: r.replies };
      }
      const r = await runProduct(l, arm === "product-cmp", usage);
      const got = netsOf(l.trip, r.booked);
      const s = score(truth, got);
      const c = (p: string) => r.rows.filter((x) => x.path === p).length;
      const silent = r.rows.filter((x) => (x.wrong as string[]).length > 0);
      console.log(`${s.correct ? "✓" : "✗"} ${l.id} ${String(l.entries.length).padStart(2)} 笔  直接入账 ${c("auto")}  追问后入账 ${c("ask")}  手动 ${c("manual") + c("reject") + c("error")}  记错 ${silent.length}  最大偏差 ${s.maxDiff}${silent.length ? "   ← " + silent.map((x) => `${x.id}:${(x.wrong as string[]).join("/")}`).join(" ") : ""}`);
      return { id: l.id, title: l.title, size: l.size, members: names.length, entries: l.entries.length, truth, got, ...s, rows: r.rows };
    } catch (err) {
      console.log(`✗ ${l.id} ERROR ${err instanceof Error ? err.message : err}`);
      return { id: l.id, title: l.title, size: l.size, members: names.length, entries: l.entries.length, truth, got: null, correct: false, exact: false, maxDiff: null, moved: null, diffs: null, error: err instanceof Error ? err.message : String(err) };
    }
  });

  const bySize: Record<string, { n: number; correct: number }> = {};
  for (const r of results) { bySize[r.size] ??= { n: 0, correct: 0 }; bySize[r.size].n++; if (r.correct) bySize[r.size].correct++; }
  const rows = results.flatMap((r) => ("rows" in r && r.rows ? (r.rows as Record<string, unknown>[]) : []));
  const count = (p: string) => rows.filter((x) => x.path === p).length;
  const ms = rows.map((x) => x.ms as number);
  const summary = {
    at: new Date().toISOString(),
    arm,
    label,
    model,
    provider: cmp ? cmp.host : "anthropic",
    extraBody: (isChat && !CHAT.model) || arm === "product-cmp" ? process.env.COMPARE_EXTRA_BODY ?? null : null,
    thinking: CHAT.model ? (CHAT.thinking ? "adaptive" : "off") : undefined,
    jsonMode: arm === "product-cmp" ? process.env.COMPARE_JSON_MODE ?? "json_object" : null,
    ledgers: results.length,
    entries: results.reduce((a, r) => a + r.entries, 0),
    correct: results.filter((r) => r.correct).length,
    exact: results.filter((r) => r.exact).length,
    parseFailed: isChat ? results.filter((r) => r.got == null && !("error" in r)).map((r) => r.id) : undefined,
    errors: results.filter((r) => "error" in r).map((r) => r.id),
    bySize,
    ...(isChat
      ? { tokens: chatUsage, cost_usd: CHAT.model ? estimateCostDetailed(model, chatUsage) : null }
      : {
          entryPaths: { auto: count("auto"), ask: count("ask"), manual: count("manual"), reject: count("reject"), error: count("error") },
          silentWrong: rows.filter((x) => (x.wrong as string[]).length > 0).length,
          silentWrongByKind: Object.fromEntries([...new Set(rows.map((x) => x.kind as string))].map((k) => [k, `${rows.filter((x) => x.kind === k && (x.wrong as string[]).length > 0).length}/${rows.filter((x) => x.kind === k).length}`])),
          msMean: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null,
          tokens: usage,
          cost_usd: cmp ? null : estimateCostDetailed(model, usage),
        }),
    wallMs: Date.now() - t0,
  };
  console.log("\n" + JSON.stringify(summary, null, 2));
  mkdirSync("eval/results/chat-baseline", { recursive: true });
  const file = `eval/results/chat-baseline/${summary.at.replace(/[:.]/g, "-")}-${arm}${label ? "-" + label.replace(/[^\w一-龥-]+/g, "_") : ""}.json`;
  writeFileSync(file, JSON.stringify({ summary, results }, null, 2));
  console.log(`结果已写入 ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

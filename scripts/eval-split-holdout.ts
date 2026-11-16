/**
 * 分摊规则的补充验证（2026-11-15）：通用 AI 对照实验里发现「X 算两份」会被记成均摊、有一句垫付被记成请客，
 * 改了提示词和输出结构之后，原来那 12 本账是照着错例改的，再测一遍不能算数。
 * 这里另写 14 句没出现过的说法（按份数 6、垫付 4、请客对照 2、现在记不了应当追问的 2），只跑一遍。
 * 句子是我自己写的，不是用户原话。
 *
 * 运行：npx tsx scripts/eval-split-holdout.ts [--label 说明]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extract } from "../lib/extract/extract";
import type { Trip } from "../lib/types";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}

const trip: Trip = { id: "h1", name: "重庆三日", currency: "CNY", members: [{ id: "m1", name: "小安" }, { id: "m2", name: "阿哲" }, { id: "m3", name: "圆圆" }, { id: "m4", name: "大鹏" }], startDate: "2026-04-03", endDate: "2026-04-05", createdAt: "2026-04-03T08:00:00.000Z", selfMemberId: "m1" };
const ALL = ["小安", "阿哲", "圆圆", "大鹏"];

type Case = { id: string; kind: string; text: string; decision: "auto" | "ask"; amount?: number; payer?: string; participants?: string[]; treat?: boolean; shares?: Record<string, number> | null };
const CASES: Case[] = [
  { id: "s1", kind: "按份数", text: "火锅 480，阿哲付的，阿哲吃得多算两份，其他人各一份", decision: "auto", amount: 480, payer: "阿哲", participants: ALL, treat: false, shares: { 阿哲: 2, 小安: 1, 圆圆: 1, 大鹏: 1 } },
  { id: "s2", kind: "按份数", text: "大鹏付了烧烤 350，大鹏、小安、阿哲、圆圆按 2:1:1:1 分", decision: "auto", amount: 350, payer: "大鹏", participants: ALL, treat: false, shares: { 大鹏: 2, 小安: 1, 阿哲: 1, 圆圆: 1 } },
  { id: "s3", kind: "按份数", text: "KTV 600 圆圆付的，小安和阿哲各算两份，圆圆和大鹏一人一份", decision: "auto", amount: 600, payer: "圆圆", participants: ALL, treat: false, shares: { 小安: 2, 阿哲: 2, 圆圆: 1, 大鹏: 1 } },
  { id: "s4", kind: "按份数", text: "小安付了自助餐 520，大鹏带了女朋友算两份，其余一人一份，我们四个", decision: "auto", amount: 520, payer: "小安", participants: ALL, treat: false, shares: { 大鹏: 2, 小安: 1, 阿哲: 1, 圆圆: 1 } },
  { id: "s5", kind: "按份数", text: "晚饭 300 阿哲付，圆圆只吃了一点算半份，其他三个人一人一份", decision: "auto", amount: 300, payer: "阿哲", participants: ALL, treat: false, shares: { 圆圆: 0.5, 小安: 1, 阿哲: 1, 大鹏: 1 } },
  { id: "s6", kind: "按份数", text: "打车 90 小安付的，就小安、阿哲、圆圆三个人坐，阿哲拿着大行李算两份", decision: "auto", amount: 90, payer: "小安", participants: ["小安", "阿哲", "圆圆"], treat: false, shares: { 阿哲: 2, 小安: 1, 圆圆: 1 } },
  { id: "a1", kind: "垫付", text: "大鹏帮小安和圆圆垫付了门票 160，大鹏自己没进去", decision: "auto", amount: 160, payer: "大鹏", participants: ["小安", "圆圆"], treat: false, shares: null },
  { id: "a2", kind: "垫付", text: "阿哲替圆圆代付了奶茶 18，回头圆圆转给他", decision: "auto", amount: 18, payer: "阿哲", participants: ["圆圆"], treat: false, shares: null },
  { id: "a3", kind: "垫付", text: "小安先帮阿哲、圆圆、大鹏把船票买了 240，他自己晕船没上船", decision: "auto", amount: 240, payer: "小安", participants: ["阿哲", "圆圆", "大鹏"], treat: false, shares: null },
  { id: "a4", kind: "垫付", text: "圆圆给阿哲和大鹏垫的夜宵钱 96，她自己没吃", decision: "auto", amount: 96, payer: "圆圆", participants: ["阿哲", "大鹏"], treat: false, shares: null },
  { id: "t1", kind: "请客", text: "阿哲请大家喝的奶茶 72，不用 A", decision: "auto", amount: 72, payer: "阿哲", participants: ["小安", "圆圆", "大鹏"], treat: true, shares: null },
  { id: "t2", kind: "请客", text: "这顿算大鹏的，火锅 388，大家都吃了", decision: "auto", amount: 388, payer: "大鹏", participants: ["小安", "阿哲", "圆圆"], treat: true, shares: null },
  { id: "u1", kind: "记不了应追问", text: "晚饭 400 小安付的，阿哲多出 50，剩下的四个人平摊", decision: "ask" },
  { id: "u2", kind: "记不了应追问", text: "酒店 900 大鹏付的，小安出一半，其余三个人平摊另一半", decision: "ask" },
];

async function main() {
  const label = (() => { const i = process.argv.indexOf("--label"); return i >= 0 ? process.argv[i + 1] : undefined; })();
  const { EXTRACT_MODEL } = await import("../lib/claude");
  const nameOf = (id?: string) => trip.members.find((m) => m.id === id)?.name ?? null;
  const rows: Record<string, unknown>[] = [];
  for (const c of CASES) {
    const r = await extract({ trip, kind: "text", text: c.text });
    const d = r.draft;
    const got = {
      decision: r.decision,
      amount: d.amount ?? null,
      payer: nameOf(d.payerId),
      participants: (d.participantIds ?? []).map((id) => nameOf(id)!).sort(),
      treat: !!d.treat,
      shares: d.split?.mode === "shares" ? Object.fromEntries(Object.entries(d.split.values ?? {}).map(([id, v]) => [nameOf(id)!, v])) : null,
    };
    const wrong: string[] = [];
    if (got.decision !== c.decision) wrong.push("决策");
    if (c.decision === "auto" && got.decision === "auto") {
      if (got.amount !== c.amount) wrong.push("金额");
      if (got.payer !== c.payer) wrong.push("付款人");
      if (got.participants.join() !== [...c.participants!].sort().join()) wrong.push("参与人");
      if (got.treat !== c.treat) wrong.push("请客");
      // 份数只看比例：2:1:1:1 和 4:2:2:2 是一回事
      const ratio = (s: Record<string, number> | null | undefined) => { if (!s) return ""; const min = Math.min(...Object.values(s)); return Object.entries(s).map(([k, v]) => `${k}:${Math.round((v / min) * 100) / 100}`).sort().join(); };
      if (ratio(got.shares) !== ratio(c.shares)) wrong.push("分摊方式");
    }
    rows.push({ id: c.id, kind: c.kind, text: c.text, pass: wrong.length === 0, wrong, got, questions: r.questions });
    console.log(`${wrong.length ? "✗" : "✓"} ${c.id} [${c.kind}] ${c.text}\n     → ${got.decision} ${got.amount} ${got.payer} ${got.participants.join("/")}${got.treat ? " 请客" : ""}${got.shares ? " 份数 " + JSON.stringify(got.shares) : ""}${wrong.length ? "   ← " + wrong.join("、") : ""}${r.decision === "ask" ? "   问：" + r.questions.join(" / ") : ""}`);
  }
  const byKind: Record<string, string> = {};
  for (const k of [...new Set(CASES.map((c) => c.kind))]) byKind[k] = `${rows.filter((r) => r.kind === k && r.pass).length}/${rows.filter((r) => r.kind === k).length}`;
  const summary = { at: new Date().toISOString(), label, model: EXTRACT_MODEL, cases: CASES.length, passed: rows.filter((r) => r.pass).length, byKind };
  console.log("\n" + JSON.stringify(summary, null, 2));
  mkdirSync("eval/results/chat-baseline", { recursive: true });
  const file = `eval/results/chat-baseline/${summary.at.replace(/[:.]/g, "-")}-split-holdout${label ? "-" + label : ""}.json`;
  writeFileSync(file, JSON.stringify({ summary, rows }, null, 2));
  console.log(`结果已写入 ${file}`);
}

main().catch((e) => { console.error(e); process.exit(1); });

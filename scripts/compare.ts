/**
 * 评测专用：用 OpenAI 兼容接口（/chat/completions）调别家模型，和 Claude 跑同一份提示词、同一份评测集。
 * DeepSeek、通义千问、Kimi、智谱、豆包、OpenAI、Gemini 都提供这种接口。产品路径不走这里。
 *
 * 配置读项目根目录的 .env.compare（被 .gitignore 的 .env* 排除，不进仓库）；
 * 换个位置就设环境变量 COMPARE_ENV_FILE=<路径>。
 *
 * 厂商自己的请求参数用环境变量 COMPARE_EXTRA_BODY 传 JSON，例如通义关思考：COMPARE_EXTRA_BODY='{"enable_thinking":false}'。
 *
 * 和 Claude 路径的两处不同，写报告时要说明：
 * 1. Claude 用的是原生结构化输出（保证符合 schema）；这里是 JSON 模式 + 把 schema 写进系统提示，再由本地校验。
 *    校验不过算这一例失败，不重试。
 * 2. 成本按「不打缓存折扣」的普通价算，和 Claude 的 cost_usd_cold / cost_usd_flat 比，不要和 cost_usd 比。
 */
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";

export const compareEnvFile = () => process.env.COMPARE_ENV_FILE ?? ".env.compare";

function loadCompareEnv(): void {
  const file = compareEnvFile();
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export interface CompareConfig {
  baseUrl: string;
  host: string;
  apiKey: string;
  model: string;
  /** 每百万 token 的美元价；没填就是 null，成本不算。 */
  priceIn: number | null;
  priceOut: number | null;
}

export function compareConfig(): CompareConfig {
  loadCompareEnv();
  const e = process.env;
  const missing = ["COMPARE_API_KEY", "COMPARE_BASE_URL", "COMPARE_MODEL"].filter((k) => !e[k]?.trim());
  if (missing.length) throw new Error(`${compareEnvFile()} 里还没填：${missing.join("、")}`);
  const num = (v?: string) => (v?.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
  const baseUrl = e.COMPARE_BASE_URL!.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  return { baseUrl, host: new URL(baseUrl).host, apiKey: e.COMPARE_API_KEY!.trim(), model: e.COMPARE_MODEL!.trim(), priceIn: num(e.COMPARE_PRICE_IN_USD), priceOut: num(e.COMPARE_PRICE_OUT_USD) };
}

export function compareCost(cfg: CompareConfig, input: number, output: number): number | null {
  if (cfg.priceIn == null || cfg.priceOut == null) return null;
  return Math.round(((input * cfg.priceIn + output * cfg.priceOut) / 1e6) * 1e6) / 1e6;
}

export type ComparePart = { type: "text"; text: string } | { type: "image"; mediaType: string; data: string };

export interface CompareResult<T> {
  /** 校验通过的结构化输出；模型没按 schema 给就是 null。 */
  output: T | null;
  /** output 为 null 时说明哪里不对（不是 JSON，或哪个字段不符合 schema）。 */
  problem?: string;
  raw: string;
  usage: { input: number; output: number };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function compareJSON<T>(opts: { system: string; user: ComparePart[]; schema: z.ZodType<T>; maxTokens: number }): Promise<CompareResult<T>> {
  const cfg = compareConfig();
  const system = `${opts.system}\n\n## 输出格式\n只输出一个 JSON 对象，不要解释，不要 Markdown 代码块。它必须符合下面这份 JSON Schema，required 里的字段一个都不能少，没有值的填 null：\n${JSON.stringify(z.toJSONSchema(opts.schema))}`;
  const user = opts.user.some((p) => p.type === "image")
    ? opts.user.map((p) => (p.type === "text" ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: `data:${p.mediaType};base64,${p.data}` } }))
    : opts.user.map((p) => (p.type === "text" ? p.text : "")).join("\n");
  // 带思考的模型会把思考也算进输出上限，给宽一点，免得 JSON 被截断。
  const maxTokens = Number(process.env.COMPARE_MAX_TOKENS) || Math.max(opts.maxTokens, 4096);
  // COMPARE_JSON_MODE=json_schema：让厂商按 schema 约束输出（和 Claude 的原生结构化输出是同一类做法），厂商不支持会直接报错；默认是 json_object。
  const strictSchema = process.env.COMPARE_JSON_MODE === "json_schema";
  const response_format = strictSchema ? { type: "json_schema", json_schema: { name: "result", strict: true, schema: z.toJSONSchema(opts.schema) } } : { type: "json_object" };
  const body: Record<string, unknown> = { model: cfg.model, messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format, max_tokens: maxTokens };
  // 厂商自己的开关（比如通义的 enable_thinking）用 COMPARE_EXTRA_BODY 传一段 JSON，原样并进请求体。
  if (process.env.COMPARE_EXTRA_BODY) Object.assign(body, JSON.parse(process.env.COMPARE_EXTRA_BODY));

  let last = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180_000),
    });
    const text = (await res.text()).replaceAll(cfg.apiKey, "***");
    if (res.ok) {
      const j = JSON.parse(text) as { choices?: { message?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
      const c = j.choices?.[0]?.message?.content;
      const raw = (typeof c === "string" ? c : Array.isArray(c) ? c.map((p: { text?: string }) => p.text ?? "").join("") : "").replace(/<think>[\s\S]*?<\/think>/g, "");
      const a = raw.indexOf("{");
      const b = raw.lastIndexOf("}");
      let output: T | null = null;
      let problem: string | undefined = "没有输出 JSON";
      if (a >= 0 && b > a) {
        try {
          const parsed = opts.schema.safeParse(JSON.parse(raw.slice(a, b + 1)));
          if (parsed.success) { output = parsed.data; problem = undefined; }
          else problem = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "(根)"}: ${i.message}`).join("；");
        } catch { problem = "输出不是合法 JSON（可能被截断）"; }
      }
      return { output, problem, raw, usage: { input: j.usage?.prompt_tokens ?? 0, output: j.usage?.completion_tokens ?? 0 } };
    }
    last = `${res.status} ${text.slice(0, 300)}`;
    // 各家接口的小差异：有的只认 max_completion_tokens，有的不支持 response_format。按报错改一次再发。
    if (res.status === 400 && /max_completion_tokens/.test(text) && "max_tokens" in body) { body.max_completion_tokens = body.max_tokens; delete body.max_tokens; continue; }
    if (res.status === 400 && /response_format/.test(text) && "response_format" in body && !strictSchema) { delete body.response_format; continue; }
    if (res.status === 429 || res.status >= 500) { await sleep(2000 * (attempt + 1)); continue; }
    break;
  }
  throw new Error(`对比模型接口报错：${last}`);
}

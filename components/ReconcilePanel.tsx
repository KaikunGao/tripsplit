"use client";
import { useEffect, useRef, useState } from "react";
import { ChangePreview } from "@/components/ChangePreview";
import { ExpenseCard, ExpenseRows } from "@/components/ExpenseCard";
import { Badge, Empty, Icon, Notice, Section, Skeleton, SkeletonCard, Spinner } from "@/components/ui";
import type { ReconcileResult } from "@/lib/agent/run";
import { demoResults } from "@/lib/demo";
import { actions, fingerprint, useStore } from "@/lib/store";
import type { Expense, ProposedChange, Trip } from "@/lib/types";
import { ask, toast } from "@/lib/ui-bus";

const SEV = { high: "danger", medium: "warn", low: "gray" } as const;
const SEV_LABEL = { high: "高", medium: "中", low: "低" } as const;
const TYPE: Record<string, string> = { duplicate: "重复录入", participants: "参与人", payer: "付款人", amount_outlier: "金额异常", pending: "待补全", date: "日期", other: "其他" };

type Finding = ReconcileResult["findings"][number];

export function ReconcilePanel({ trip, expenses, autoRun = false }: { trip: Trip; expenses: Expense[]; autoRun?: boolean }) {
  const { prefs } = useStore();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  /* 示例旅行：账本没动过时直接展示预先跑好的一次真实核账结果，不用先等 30 秒 */
  const [res, setRes] = useState<ReconcileResult | null>(() => demoResults(trip, expenses)?.reconcile ?? null);
  const [preset, setPreset] = useState(() => res != null);
  const [applied, setApplied] = useState<Record<string, "applied" | "ignored">>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showTrace, setShowTrace] = useState(false);

  async function run() {
    setBusy(true);
    setErr("");
    setRes(null);
    setPreset(false);
    setApplied({});
    setOpen({});
    try {
      const r = await fetch("/api/reconcile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ trip, expenses, habits: prefs.habits }) });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.error ?? "核账失败");
      setRes(data);
      actions.setLastReconcile(trip.id, fingerprint(expenses));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "核账失败");
    } finally {
      setBusy(false);
    }
  }

  /* 从结算页跳过来的"先核账"：挂载后自动跑一次（ref 防重复，不用 state） */
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoRun && !autoStarted.current && expenses.length > 0) {
      autoStarted.current = true;
      void run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun]);

  /** 忽略并把理由记成规则：本次旅行规则（Agent 下次不再报）或长期习惯（录入和核账都参考）。 */
  function ignore(f: Finding, reason: string, scope: "none" | "trip" | "habit") {
    setApplied((s) => ({ ...s, [f.id]: "ignored" }));
    const text = reason.trim();
    if (!text || scope === "none") return;
    if (scope === "trip") actions.addRule(trip.id, text);
    else actions.addHabit(text);
  }

  function apply(fid: string, c: ProposedChange) {
    if (c.action === "delete") actions.deleteExpense(c.expenseId, "agent-confirmed");
    else if (c.patch) actions.updateExpense(c.expenseId, c.patch, "agent-confirmed");
    setApplied((s) => ({ ...s, [fid]: "applied" }));
  }
  const applyOne = (fid: string, c: ProposedChange) => (apply(fid, c), !trip.locked && toast(c.action === "delete" ? "已删除，账本和结算已更新" : "已修改，账本和结算已更新"));

  /** 一键接受：只处理高危且带修改建议、且还没被处理过的条目。 */
  const highTodo = (res?.findings ?? []).filter((f) => f.severity === "high" && f.proposed_change && !applied[f.id]);
  async function applyAllHigh() {
    const n = highTodo.length;
    if (!(await ask({ title: `接受 ${n} 条高危建议并立即应用？`, body: "每条都会写入修改记录，可在账本里再改回来。", confirmLabel: "全部接受" }))) return;
    for (const f of highTodo) apply(f.id, f.proposed_change!);
    if (!trip.locked) toast(`已应用 ${n} 条建议，账本和结算已更新`);
  }

  const byId = (id: string) => expenses.find((e) => e.id === id);
  const counts = (res?.findings ?? []).reduce((a, f) => ((a[f.severity] = (a[f.severity] ?? 0) + 1), a), {} as Record<string, number>);
  const done = Object.values(applied).length;

  return (
    <div className="space-y-5">
      <Section
        title="核账"
        right={
          <button className="btn btn-primary" disabled={busy || expenses.length === 0} onClick={run}>
            {busy ? <Spinner /> : <Icon name="shield" className="h-4 w-4" />} {busy ? "核查中…" : res ? "重新核账" : "开始核账"}
          </button>
        }
      >
        <p className="text-sm leading-relaxed text-ink-600">
          核账<b className="font-semibold text-ink-900">只读不写</b>：先跑规则体检、查重、分类统计和结算预览，再由模型把结果和全部账目逐项核对，提交带证据的结论。所有修改建议都要你逐条确认才会生效。
        </p>
        {preset && res && (
          <div className="mt-4 text-[13px]">
            <Notice icon="sparkle">下面是对这本示例账跑出的一次真实核账结果，可以直接逐条确认或忽略，账本、预算和结算会跟着变。点「重新核账」会现场再跑一遍，约 30 秒。</Notice>
          </div>
        )}
        {err && <p className="mt-3 text-sm text-danger-700">{err}</p>}
      </Section>

      {busy && (
        <>
          <div className="card fade p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2 text-sm text-ink-600">
              <Spinner /> 正在核查，通常需要 20 到 40 秒
            </div>
            <Skeleton lines={2} />
          </div>
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </>
      )}

      {!busy && !res && (trip.rules?.length || prefs.habits.length) ? <RulesSection trip={trip} habits={prefs.habits} /> : null}

      {!busy && !res && expenses.length === 0 && (
        <div className="card">
          <Empty icon={<Icon name="shield" className="h-6 w-6" />} title="还没有可核的账" hint="先录几笔消费，再来查重、查漏、查异常。" compact />
        </div>
      )}

      {res && (
        <>
          {/* 摘要行：结论 + 按严重度计数 + 一键接受 */}
          <Section
            title="结论"
            className="fade"
            right={
              <span className="hidden text-xs text-ink-400 sm:inline">
                {res.mode === "pipeline" ? `${res.trace.filter((t) => t.kind === "tool" && t.name !== "get_trip" && t.name !== "list_expenses").length} 项检查 · 1 次模型调用` : `${res.usage.turns} 轮 · ${res.trace.filter((t) => t.kind === "tool").length} 次工具调用`}
              </span>
            }
          >
            <p className="text-[15px] leading-relaxed">{res.summary}</p>
            {res.findings.length > 0 && (
              <div className="mt-4 h-1 overflow-hidden rounded-full bg-fill" role="progressbar" aria-label="已处理的建议" aria-valuemin={0} aria-valuemax={res.findings.length} aria-valuenow={done}>
                <div className="h-full w-full rounded-full bg-brand-500 transition-transform duration-500 ease-out" style={{ transform: `translateX(${(done / res.findings.length) * 100 - 100}%)` }} />
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {(["high", "medium", "low"] as const).map((s) => counts[s] > 0 && (
                <Badge key={s} tone={SEV[s]}>
                  {SEV_LABEL[s]} {counts[s]}
                </Badge>
              ))}
              {res.findings.length === 0 && <Badge tone="ok">没有发现问题</Badge>}
              {res.findings.length > 0 && <span className="text-xs tabular-nums text-ink-400">已处理 {done} / {res.findings.length}</span>}
              {highTodo.length > 0 && (
                <button className="btn btn-primary btn-sm ml-auto" onClick={applyAllHigh}>
                  <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.25} /> 一键接受 {highTodo.length} 条高危建议
                </button>
              )}
            </div>
          </Section>

          {res.findings.map((f) => (
            <FindingCard key={f.id} f={f} trip={trip} byId={byId} open={!!open[f.id]} onToggle={() => setOpen((s) => ({ ...s, [f.id]: !s[f.id] }))} applied={applied[f.id]} onApply={() => applyOne(f.id, f.proposed_change!)} onIgnore={(reason, scope) => ignore(f, reason, scope)} />
          ))}

          <RulesSection trip={trip} habits={prefs.habits} />

          <div>
            <button className="btn btn-ghost btn-sm" onClick={() => setShowTrace((s) => !s)} aria-expanded={showTrace}>
              {showTrace ? "收起" : "查看"}{res.mode === "pipeline" ? "检查过程" : " Agent 执行轨迹"}
              <span className="font-normal tabular-nums text-ink-400">
                {(res.usage.input / 1000).toFixed(1)}k 入 / {res.usage.output} 出
              </span>
              <Icon name="chevron" className={`h-3.5 w-3.5 text-ink-400 transition-transform duration-200 ease-out ${showTrace ? "rotate-180" : ""}`} />
            </button>
            {showTrace && (
              <ol className="fade mt-3 space-y-2">
                {res.trace.map((t, i) => (
                  <li key={i} className="card p-3.5 text-xs">
                    {t.kind === "plan" && (
                      <>
                        <Badge tone="brand">Planning</Badge>
                        <p className="mt-1 whitespace-pre-wrap">{t.text}</p>
                      </>
                    )}
                    {t.kind === "text" && <p className="whitespace-pre-wrap text-ink-600">{t.text}</p>}
                    {t.kind === "tool" && (
                      <>
                        <div className="flex items-center gap-2">
                          <Badge>{res.mode === "pipeline" ? "检查" : "工具"}</Badge>
                          <span className="mono font-semibold">{t.name}</span>
                          <span className="text-ink-400">{t.ms}ms</span>
                        </div>
                        <pre className="mono mt-1 overflow-x-auto text-ink-400">入参 {JSON.stringify(t.input)}</pre>
                        <pre className="mono mt-1 max-h-40 overflow-auto text-ink-600">回传 {JSON.stringify(t.output, null, 1)}</pre>
                      </>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** 发现卡：默认折叠成一行标题 + 一句建议 + 操作；展开看证据、相关账目和字段级预览。 */
function FindingCard({ f, trip, byId, open, onToggle, applied, onApply, onIgnore }: { f: Finding; trip: Trip; byId: (id: string) => Expense | undefined; open: boolean; onToggle: () => void; applied?: "applied" | "ignored"; onApply: () => void; onIgnore: (reason: string, scope: "none" | "trip" | "habit") => void }) {
  const state = applied ? "opacity-60" : "";
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const ignoreUi = (
    <div className="well fade mt-3 space-y-2.5 p-3.5 text-sm">
      <p className="text-xs text-ink-600">为什么忽略？写一句，下次核账就不再报这种情况（可不填）。</p>
      <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={`例：${f.type === "payer" ? "阿强只付钱不吃，是请客" : f.type === "duplicate" ? "这两笔确实是两顿" : "这笔没问题"}`} autoFocus />
      <div className="flex flex-wrap gap-1.5">
        <button className="btn btn-ghost btn-sm" onClick={() => onIgnore(reason, "trip")} disabled={!reason.trim()}>
          记为本次旅行规则
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => onIgnore(reason, "habit")} disabled={!reason.trim()}>
          记为长期习惯
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => onIgnore("", "none")}>
          仅忽略
        </button>
        <button className="btn btn-sm ml-auto text-ink-400" onClick={() => setAsking(false)}>
          取消
        </button>
      </div>
    </div>
  );
  return (
    <section className={`card fade overflow-hidden transition-opacity duration-300 ${state}`}>
      <button type="button" onClick={onToggle} className="flex w-full items-start gap-3 p-4 text-left -outline-offset-2 sm:px-5" aria-expanded={open}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={SEV[f.severity]}>{SEV_LABEL[f.severity]}</Badge>
            <Badge>{TYPE[f.type] ?? f.type}</Badge>
            {applied === "applied" && <Badge tone="ok">已应用</Badge>}
            {applied === "ignored" && <Badge>已忽略</Badge>}
          </div>
          <h3 className="mt-2 text-[15px] font-semibold leading-snug">{f.title}</h3>
          {!open && <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink-600">{f.suggestion}</p>}
        </div>
        <Icon name="chevron" className={`mt-1 h-4 w-4 shrink-0 text-ink-400 transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`} />
      </button>

      {/* 展开区始终在页面里，用行高做展开动画 */}
      <div className="fold" data-open={open} inert={!open}>
        <div>
          <div className="space-y-3 border-t border-line px-4 pb-4 pt-4 sm:px-5">
            <dl className="space-y-2.5 text-sm leading-relaxed">
              <div className="flex gap-3">
                <dt className="w-8 shrink-0 text-xs leading-6 text-ink-400">证据</dt>
                <dd className="text-ink-600">{f.evidence}</dd>
              </div>
              <div className="flex gap-3">
                <dt className="w-8 shrink-0 text-xs leading-6 text-ink-400">建议</dt>
                <dd className="text-ink-900">{f.suggestion}</dd>
              </div>
            </dl>
            {f.expense_ids.length > 0 && (
              <ExpenseRows>
                {f.expense_ids.map((id) => {
                  const e = byId(id);
                  return e ? <ExpenseCard key={id} trip={trip} e={e} /> : <p key={id} className="row px-4 py-3 text-xs text-ink-400 sm:px-5">#{id} 已不存在</p>;
                })}
              </ExpenseRows>
            )}
          </div>
        </div>
      </div>

      {!f.proposed_change && !applied && (
        <div className="px-4 pb-4 sm:px-5">
          <div className="flex gap-2">
            <button className="btn btn-ghost btn-sm" onClick={() => setAsking((a) => !a)}>
              忽略
            </button>
            {!open && (
              <button className="btn btn-ghost btn-sm ml-auto" onClick={onToggle}>
                看证据
              </button>
            )}
          </div>
          {asking && ignoreUi}
        </div>
      )}
      {f.proposed_change && (
        <div className="px-4 pb-4 sm:px-5">
          {open ? (
            <>
              <ChangePreview trip={trip} expense={byId(f.proposed_change.expenseId)} change={f.proposed_change} applied={applied} onApply={onApply} onIgnore={() => setAsking(true)} />
              {asking && !applied && ignoreUi}
            </>
          ) : (
            !applied && (
              <>
                <div className="flex gap-2">
                  <button className={`btn btn-sm ${f.proposed_change.action === "delete" ? "btn-danger" : "btn-primary"}`} onClick={onApply}>
                    确认{f.proposed_change.action === "delete" ? "删除" : "修改"}
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => setAsking((a) => !a)}>
                    忽略
                  </button>
                  <button className="btn btn-ghost btn-sm ml-auto" onClick={onToggle}>
                    看证据
                  </button>
                </div>
                {asking && ignoreUi}
              </>
            )
          )}
        </div>
      )}
    </section>
  );
}

/** Agent 记忆：本次旅行规则（忽略理由回流）+ 跨行程长期习惯，都可手动增删。 */
function RulesSection({ trip, habits }: { trip: Trip; habits: string[] }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [scope, setScope] = useState<"trip" | "habit">("habit");
  const rules = trip.rules ?? [];
  return (
    <section className="card overflow-hidden">
      <button type="button" className="row-link flex w-full items-center justify-between p-4 text-left -outline-offset-2 sm:px-5" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="text-[15px] font-semibold">
          核账记忆 <span className="ml-1.5 text-xs font-normal tabular-nums text-ink-400">本次规则 {rules.length} · 长期习惯 {habits.length}</span>
        </span>
        <Icon name="chevron" className={`h-4 w-4 text-ink-400 transition-transform duration-200 ease-out ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="fade space-y-4 border-t border-line p-4 text-sm sm:px-5">
          <p className="text-xs text-ink-400">忽略建议时填写的理由会落到这里：本次规则只影响这次旅行的核账；长期习惯会同时喂给录入解析和核账。</p>
          <div>
            <h4 className="mb-1.5 text-xs font-medium text-ink-400">本次旅行规则</h4>
            {rules.length === 0 && <p className="text-xs text-ink-400">暂无</p>}
            <ul className="space-y-1">
              {rules.map((r) => (
                <li key={r} className="well flex items-start justify-between gap-2 px-3 py-2">
                  <span>{r}</span>
                  <button className="link shrink-0 text-xs" onClick={() => actions.removeRule(trip.id, r)}>
                    删除
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="mb-1.5 text-xs font-medium text-ink-400">长期习惯（跨行程）</h4>
            {habits.length === 0 && <p className="text-xs text-ink-400">暂无，例如「阿强经常只付钱不吃」「住宿都是我用信用卡付」</p>}
            <ul className="space-y-1">
              {habits.map((h) => (
                <li key={h} className="well flex items-start justify-between gap-2 px-3 py-2">
                  <span>{h}</span>
                  <button className="link shrink-0 text-xs" onClick={() => actions.removeHabit(h)}>
                    删除
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex gap-2">
            <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="手动添加一条" onKeyDown={(e) => e.key === "Enter" && text.trim() && ((scope === "trip" ? actions.addRule(trip.id, text) : actions.addHabit(text)), setText(""))} />
            <select className="input w-32 shrink-0" value={scope} onChange={(e) => setScope(e.target.value as "trip" | "habit")}>
              <option value="habit">长期习惯</option>
              <option value="trip">本次规则</option>
            </select>
            <button className="btn btn-ghost" disabled={!text.trim()} onClick={() => ((scope === "trip" ? actions.addRule(trip.id, text) : actions.addHabit(text)), setText(""))}>
              添加
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

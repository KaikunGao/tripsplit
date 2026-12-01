"use client";
import { useState } from "react";
import { ChangePreview } from "@/components/ChangePreview";
import { ExpenseCard, ExpenseRows } from "@/components/ExpenseCard";
import { Badge, Empty, Icon, Section, Skeleton, Spinner } from "@/components/ui";
import { DEMO_QUESTIONS, demoResults, type DemoReport } from "@/lib/demo";
import { printReport } from "@/lib/export";
import { money } from "@/lib/format";
import type { SearchResult } from "@/lib/search/answer";
import { actions } from "@/lib/store";
import type { Expense, ProposedChange, Trip } from "@/lib/types";

const EXAMPLES = ["第一天晚上那顿火锅是谁付的？", "小林付的超过 300 的账", "10月2号的门票花了多少", "把钟水饺那笔的参与人改成大家", "这趟餐饮一共花了多少，谁付得最多"];

type Report = DemoReport;

export function SearchPanel({ trip, expenses }: { trip: Trip; expenses: Expense[] }) {
  /* 示例旅行：账本没动过时预填一问一答（和报告），都是预先对示例账真实跑出来的 */
  const [demo] = useState(() => demoResults(trip, expenses));
  const [q, setQ] = useState(demo?.search?.query ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<SearchResult | null>(demo?.search?.result ?? null);
  const [applied, setApplied] = useState<Record<number, "applied" | "ignored">>({});
  const [report, setReport] = useState<Report | null>(demo?.report ?? null);
  const [reportBusy, setReportBusy] = useState(false);

  async function search(query = q) {
    if (!query.trim()) return;
    setBusy(true);
    setErr("");
    setRes(null);
    setApplied({});
    try {
      const r = await fetch("/api/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ trip, expenses, query }) });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.error ?? "检索失败");
      setRes(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "检索失败");
    } finally {
      setBusy(false);
    }
  }

  async function genReport() {
    setReportBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ trip, expenses }) });
      const data = await r.json();
      if (!r.ok || !data.ok) throw new Error(data.error ?? "生成失败");
      setReport(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "生成失败");
    } finally {
      setReportBusy(false);
    }
  }

  function apply(i: number, c: ProposedChange) {
    if (c.action === "delete") actions.deleteExpense(c.expenseId, "search-confirmed");
    else if (c.patch) actions.updateExpense(c.expenseId, c.patch, "search-confirmed");
    setApplied((s) => ({ ...s, [i]: "applied" }));
  }

  const byId = (id: string) => expenses.find((e) => e.id === id);

  return (
    <div className="space-y-5">
      <Section title="问账本">
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-400" />
          <input className="input !min-h-12 !rounded-full !pl-11 !pr-24" value={q} onChange={(e) => setQ(e.target.value)} placeholder="用自然语言描述：那天在景区吃的…" enterKeyHint="search" onKeyDown={(e) => e.key === "Enter" && search()} />
          <button className="btn btn-primary btn-sm absolute right-2 top-1/2 -translate-y-1/2" disabled={busy || !q.trim()} onClick={() => search()}>
            {busy ? <Spinner /> : "检索"}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(DEMO_QUESTIONS[trip.id] ?? EXAMPLES).map((x) => (
            <button key={x} className="chip !text-xs" onClick={() => (setQ(x), search(x))}>
              {x}
            </button>
          ))}
        </div>
        {err && <p className="mt-3 text-sm text-danger-700">{err}</p>}
      </Section>

      {busy && (
        <div className="card fade p-4 sm:p-5">
          <div className="mb-3 flex items-center gap-2 text-sm text-ink-600">
            <Spinner /> 先把问题转成筛选条件，再在账本里做语义检索…
          </div>
          <Skeleton lines={3} />
        </div>
      )}

      {expenses.length === 0 && !res && (
        <div className="card">
          <Empty icon={<Icon name="search" className="h-6 w-6" />} title="账本还没有内容" hint="先录几笔消费，再来用一句话找账、改账或要统计。" compact />
        </div>
      )}

      {res && (
        <Section
          title="回答"
          className="fade"
          right={
            <span className="flex gap-1">
              <Badge tone="brand">{{ find: "找账", modify: "改账", summarize: "统计" }[res.filters.intent] ?? res.filters.intent}</Badge>
              {res.relaxed && <Badge tone="warn">条件已放宽</Badge>}
            </span>
          }
        >
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{res.answer.answer}</p>
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-ink-600">
            {[
              res.filters.date_from && `日期 ≥ ${res.filters.date_from}`,
              res.filters.date_to && `日期 ≤ ${res.filters.date_to}`,
              res.filters.amount_min != null && `金额 ≥ ${res.filters.amount_min}`,
              res.filters.amount_max != null && `金额 ≤ ${res.filters.amount_max}`,
              res.filters.payer && `付款人 ${res.filters.payer}`,
              !!res.filters.participants?.length && `参与 ${res.filters.participants.join("、")}`,
              res.filters.category && `分类 ${res.filters.category}`,
              !!res.filters.keywords?.length && `关键词 ${res.filters.keywords.join(" / ")}`,
              `置信 ${Math.round(res.answer.confidence * 100)}%`,
            ]
              .filter((x): x is string => typeof x === "string")
              .map((x) => (
                <span key={x} className="rounded-md bg-fill px-1.5 py-0.5 tabular-nums">
                  {x}
                </span>
              ))}
          </div>

          {res.answer.citations.length > 0 && (
            <div className="mt-5">
              <h3 className="mb-2 text-xs font-medium text-ink-400">证据引用（{res.answer.citations.length}）</h3>
              <ExpenseRows>
                {res.answer.citations.map((id) => {
                  const e = byId(id);
                  return e ? <ExpenseCard key={id} trip={trip} e={e} /> : null;
                })}
              </ExpenseRows>
            </div>
          )}

          {res.answer.proposed_changes.length > 0 && (
            <div className="mt-5 space-y-2">
              <h3 className="text-xs font-medium text-ink-400">修改预览（需确认）</h3>
              {res.answer.proposed_changes.map((c, i) => (
                <ChangePreview key={i} trip={trip} expense={byId(c.expenseId)} change={c} applied={applied[i]} onApply={() => apply(i, c)} onIgnore={() => setApplied((s) => ({ ...s, [i]: "ignored" }))} />
              ))}
            </div>
          )}

          <details className="mt-5 text-xs text-ink-400">
            <summary className="w-fit select-none transition-colors hover:text-ink-900">检索候选（{res.hits.length}）</summary>
            <ul className="well mt-2 space-y-1 overflow-x-auto p-3">
              {res.hits.map((h) => (
                <li key={h.id} className="mono whitespace-nowrap">
                  {h.score.toFixed(3)} {h.matched.length ? `[${h.matched.join(",")}]` : ""} {h.text}
                </li>
              ))}
            </ul>
          </details>
        </Section>
      )}

      <Section
        title="消费报告"
        right={
          <span className="flex gap-1.5">
            {report && (
              <button className="btn btn-ghost btn-sm" onClick={() => printReport(trip, expenses, report.aggregate, report.narrative)}>
                导出 PDF
              </button>
            )}
            <button className="btn btn-ghost btn-sm" disabled={reportBusy || expenses.length === 0} onClick={genReport}>
              {reportBusy ? <Spinner /> : null} {report ? "重新生成" : "生成报告"}
            </button>
          </span>
        }
      >
        {reportBusy ? (
          <Skeleton lines={4} />
        ) : !report ? (
          <p className="text-sm leading-relaxed text-ink-400">按分类 / 按天 / 按人聚合，并由模型写成一段小结。数字来自确定性聚合，模型只负责措辞。</p>
        ) : (
          <div className="fade space-y-4 text-sm">
            <h3 className="text-base font-semibold">{report.narrative?.title}</h3>
            <ul className="space-y-1.5 leading-relaxed">
              {report.narrative?.highlights.map((h, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-400" />
                  {h}
                </li>
              ))}
            </ul>
            <p className="leading-relaxed text-ink-600">{report.narrative?.narrative}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Table title="按分类" rows={Object.entries(report.aggregate.byCategory)} />
              <Table title="按天" rows={Object.entries(report.aggregate.byDay)} />
              <Table title="谁垫付" rows={Object.entries(report.aggregate.byPayer)} />
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}

/** 小表：每行下面一条细线，长度按占最大值的比例。 */
function Table({ title, rows }: { title: string; rows: [string, number][] }) {
  const sorted = [...rows].sort((a, b) => b[1] - a[1]);
  const max = Math.max(...sorted.map((r) => r[1]), 1);
  return (
    <div className="well p-3.5">
      <div className="mb-2.5 text-xs font-medium text-ink-400">{title}</div>
      <div className="space-y-2">
        {sorted.map(([k, v]) => (
          <div key={k}>
            <div className="flex justify-between gap-2 text-xs">
              <span className="truncate">{k}</span>
              <span className="tabular-nums">{money(v)}</span>
            </div>
            <div className="mt-1 h-0.5 rounded-full bg-fill">
              <div className="h-full rounded-full bg-ink-900/70" style={{ width: `${Math.max(2, (v / max) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

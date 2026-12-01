"use client";
import { useMemo, useState } from "react";
import { BudgetPanel } from "@/components/BudgetPanel";
import { ExpenseCard, SOURCE_LABEL } from "@/components/ExpenseCard";
import { ExpenseForm, type ExpenseFormValue } from "@/components/ExpenseForm";
import { Sheet } from "@/components/Sheet";
import { Badge, Empty, Icon, Money } from "@/components/ui";
import { exportLedgerCsv } from "@/lib/export";
import { day, localStamp, money, weekday } from "@/lib/format";
import { homeAmount } from "@/lib/settle";
import { actions } from "@/lib/store";
import type { AuditEntry, Expense, Trip } from "@/lib/types";
import { toast } from "@/lib/ui-bus";

const monthDay = (d: string) => `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日`;

export function LedgerPanel({ trip, expenses, audit }: { trip: Trip; expenses: Expense[]; audit: AuditEntry[] }) {
  const [editing, setEditing] = useState<Expense | null>(null);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<"all" | "pending" | string>("all");
  const [showAudit, setShowAudit] = useState(false);

  const list = useMemo(() => {
    let l = expenses;
    if (filter === "pending") l = l.filter((e) => e.status === "pending");
    else if (filter !== "all") l = l.filter((e) => e.payerId === filter || e.participantIds.includes(filter));
    return [...l].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }, [expenses, filter]);

  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>();
    for (const e of list) m.set(day(e.occurredAt), [...(m.get(day(e.occurredAt)) ?? []), e]);
    return [...m.entries()];
  }, [list]);

  const total = expenses.filter((e) => e.status === "confirmed").reduce((a, e) => a + homeAmount(e), 0);
  const pending = expenses.filter((e) => e.status === "pending").length;

  const closeForm = () => (setEditing(null), setAdding(false));
  function save(v: ExpenseFormValue) {
    if (trip.locked) return void toast("这次旅行已结清并锁定，先在「结算」里解锁再改账", "danger");
    if (editing) actions.updateExpense(editing.id, { ...v, status: "confirmed", confidence: 1 });
    else actions.addExpense({ ...v, tripId: trip.id, source: "manual", confidence: 1, status: "confirmed" });
    toast(editing ? "已保存修改" : "已记一笔");
    closeForm();
  }
  function remove(e: Expense) {
    actions.deleteExpense(e.id);
    if (!trip.locked) toast("已删除这笔消费");
    closeForm();
  }

  const chips: { key: string; label: string }[] = [{ key: "all", label: "全部" }, ...(pending > 0 ? [{ key: "pending", label: `待补全 ${pending}` }] : []), ...trip.members.map((m) => ({ key: m.id, label: m.name }))];

  return (
    <div className="space-y-5">
      {/* 总览：合计 + 预算进度，账本最上面的一张卡 */}
      <section className="card overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pb-5 pt-5 sm:px-6 sm:pt-6">
          <div className="min-w-0">
            <div className="text-xs text-ink-400">合计 · {expenses.length} 笔</div>
            <Money value={total} currency={trip.currency} className="mt-3 block text-[2.75rem] sm:text-[3.25rem]" />
          </div>
          <button type="button" className="btn btn-primary btn-sm hidden md:inline-flex" onClick={() => (setEditing(null), setAdding(true))}>
            <Icon name="plus" className="h-3.5 w-3.5" strokeWidth={2.25} /> 记一笔
          </button>
        </div>
        <BudgetPanel trip={trip} expenses={expenses} />
      </section>

      {/* 筛选：单行横向滚动 */}
      {expenses.length > 0 && (
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          {chips.map((c) => (
            <button key={c.key} className={`chip ${filter === c.key ? "chip-on" : ""}`} aria-pressed={filter === c.key} onClick={() => setFilter(c.key)}>
              {c.label}
            </button>
          ))}
        </div>
      )}

      {(adding || editing) && (
        <Sheet
          title={editing ? "编辑消费" : "手动记一笔"}
          sub={
            editing && (
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge tone="brand">{SOURCE_LABEL[editing.source]}录入</Badge>
                {editing.source !== "manual" && <Badge tone={editing.confidence >= 0.8 ? "ok" : editing.confidence >= 0.7 ? "warn" : "danger"}>置信度 {Math.round(editing.confidence * 100)}%</Badge>}
                <span>创建于 {localStamp(editing.createdAt)}</span>
              </span>
            )
          }
          onClose={closeForm}
        >
          {(close) => (
            <>
              {editing?.evidence?.text && <p className="well mb-4 px-3.5 py-2.5 text-xs leading-relaxed text-ink-600">原始证据：{editing.evidence.text}</p>}
              {editing?.evidence?.thumbnail && <img src={editing.evidence.thumbnail} alt="凭证" className="mb-4 max-h-40 rounded-xl" />}
              <ExpenseForm
                key={editing?.id ?? "new"}
                trip={trip}
                initial={editing ?? undefined}
                missing={editing?.status === "pending" ? ["amount", "participants"].filter((k) => (k === "amount" ? !editing.amount : editing.participantIds.length === 0)) : []}
                onSubmit={save}
                onCancel={close}
                onDelete={editing ? () => remove(editing) : undefined}
              />
            </>
          )}
        </Sheet>
      )}

      {groups.map(([d, es]) => (
        <section key={d}>
          <div className="mb-2 flex items-baseline justify-between px-1 text-sm">
            <span className="font-semibold" title={d}>
              {monthDay(d)}
              <span className="ml-1.5 font-normal text-ink-400">周{weekday(d)}</span>
            </span>
            <span className="tabular-nums text-ink-400">{money(es.filter((e) => e.status === "confirmed").reduce((a, e) => a + homeAmount(e), 0), trip.currency)}</span>
          </div>
          <div className="card overflow-hidden">
            {es.map((e) => (
              <ExpenseCard key={e.id} trip={trip} e={e} onClick={() => (setAdding(false), setEditing(e))} />
            ))}
          </div>
        </section>
      ))}

      {expenses.length === 0 && (
        <div className="card">
          <Empty
            icon={<Icon name="list" className="h-6 w-6" />}
            title="账本还是空的"
            hint="去「录入」用一句话、一张支付截图或一段语音记第一笔，或者在这里手动记。"
            action={
              <button className="btn btn-ghost" onClick={() => setAdding(true)}>
                手动记一笔
              </button>
            }
          />
        </div>
      )}
      {expenses.length > 0 && list.length === 0 && <p className="py-8 text-center text-sm text-ink-400">没有匹配的消费。</p>}

      {expenses.length > 0 && (
        <div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-ghost btn-sm" onClick={() => setShowAudit((s) => !s)} aria-expanded={showAudit}>
              修改记录 <span className="tabular-nums text-ink-400">{audit.length}</span>
              <Icon name="chevron" className={`h-3.5 w-3.5 text-ink-400 transition-transform duration-200 ease-out ${showAudit ? "rotate-180" : ""}`} />
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => exportLedgerCsv(trip, expenses)}>
              导出 Excel（CSV）
            </button>
          </div>
          <div className="fold" data-open={showAudit}>
            <div>
              <ul className="card mt-3 space-y-2 p-4 text-xs text-ink-600">
                {audit.map((a) => (
                  <li key={a.id} className="flex items-start gap-2">
                    <span className="mono shrink-0 pt-px text-ink-400">{localStamp(a.at)}</span>
                    <Badge tone={a.origin === "user" ? "gray" : "brand"}>{a.origin === "user" ? "用户" : a.origin === "agent-confirmed" ? "核账建议·已确认" : "检索建议·已确认"}</Badge>
                    <span className="min-w-0 pt-px leading-relaxed">{a.summary}</span>
                  </li>
                ))}
                {audit.length === 0 && <li>暂无。</li>}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 手机上悬浮的"记一笔"，停在底部标签栏上方；平板和桌面用总览卡右上角那个按钮 */}
      {!adding && !editing && (
        <button
          type="button"
          onClick={() => (setEditing(null), setAdding(true))}
          className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-10 flex h-12 items-center gap-1.5 rounded-full bg-ink-900 pl-4 pr-5 text-sm font-semibold text-surface shadow-[var(--shadow-btn)] transition-transform duration-150 ease-out active:scale-[0.97] md:hidden"
          aria-label="手动记一笔"
        >
          <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} /> 记一笔
        </button>
      )}
    </div>
  );
}

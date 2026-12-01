"use client";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Badge, Empty, Icon, Money, Notice, Section } from "@/components/ui";
import { shareSettlementCard } from "@/lib/export";
import { localStamp, money } from "@/lib/format";
import { memberName, settlePlan } from "@/lib/settle";
import { actions } from "@/lib/store";
import type { Expense, Trip } from "@/lib/types";
import { ask, toast } from "@/lib/ui-bus";

export function SettlePanel({ trip, expenses, onReconcile }: { trip: Trip; expenses: Expense[]; onReconcile?: () => void }) {
  const { paid, remaining, balances, allClear } = settlePlan(trip, expenses);
  const pending = expenses.filter((e) => e.status === "pending").length;
  const total = balances.reduce((a, b) => a + b.paid, 0);
  const [shared, setShared] = useState("");

  if (expenses.length === 0)
    return (
      <div className="card">
        <Empty icon={<Icon name="scale" className="h-6 w-6" />} title="还没有可结算的消费" hint="录入几笔后，这里会算出每人收支和最少转账方案。" compact />
      </div>
    );

  const text = [
    `【${trip.name}】结算方案（合计 ${money(total, trip.currency)}）`,
    ...remaining.map((t) => `${memberName(trip.members, t.from)} → ${memberName(trip.members, t.to)}：${money(t.amount, trip.currency)}`),
    ...paid.map((t) => `${memberName(trip.members, t.from)} → ${memberName(trip.members, t.to)}：${money(t.amount, trip.currency)} ✓已转`),
  ].join("\n");

  /* 还没转钱的人：提醒文案 */
  const owing = [...new Set(remaining.map((t) => t.from))].map((id) => ({ id, name: memberName(trip.members, id), amount: remaining.filter((t) => t.from === id).reduce((a, t) => a + t.amount, 0) }));

  return (
    <div className="space-y-5">
      {trip.locked && (
        <Notice
          tone="ok"
          icon="lock"
          action={
            <button className="btn btn-sm bg-surface/70 text-ink-900 hover:bg-surface" onClick={async () => (await ask({ title: "解锁账本？", body: "解锁后可以继续改账，之前的已转记录会保留。", confirmLabel: "解锁" })) && actions.setLocked(trip.id, false)}>
              解锁
            </button>
          }
        >
          已全部结清，账本已锁定，不能再增删改账目。
        </Notice>
      )}
      {pending > 0 && (
        <Notice tone="warn" icon="alert">
          还有 {pending} 笔待补全的消费未计入结算，建议先在账本里补全或删除。
        </Notice>
      )}
      {onReconcile && !trip.locked && (
        <Notice
          icon="shield"
          action={
            <button className="btn btn-primary btn-sm" onClick={onReconcile}>
              先核账
            </button>
          }
        >
          账本自上次核账后有改动，结算前建议再核一遍账，查查重复和异常。
        </Notice>
      )}

      <section className="card overflow-hidden">
        <div className="px-5 pb-5 pt-5 sm:px-6 sm:pt-6">
          <div className="text-xs text-ink-400">
            合计 · {trip.members.length} 人 · 人均 {money(trip.members.length ? Math.round((total / trip.members.length) * 100) / 100 : 0, trip.currency)}
          </div>
          <Money value={total} currency={trip.currency} className="mt-3 block text-[2.5rem] sm:text-5xl" />
        </div>
        <table className="w-full text-sm">
          <thead className="text-xs text-ink-400">
            <tr className="border-t border-line">
              <th className="py-2.5 pl-5 text-left font-medium sm:pl-6">成员</th>
              <th className="py-2.5 text-right font-medium">已垫付</th>
              <th className="py-2.5 text-right font-medium">应分摊</th>
              <th className="py-2.5 pr-5 text-right font-medium sm:pr-6">净额</th>
            </tr>
          </thead>
          <tbody>
            {balances.map((b) => (
              <tr key={b.memberId} className="border-t border-line">
                <td className="py-3 pl-5 sm:pl-6">
                  <span className="inline-flex items-center gap-2.5 font-medium">
                    <Avatar name={memberName(trip.members, b.memberId)} size="md" />
                    {memberName(trip.members, b.memberId)}
                  </span>
                </td>
                <td className="py-3 text-right tabular-nums text-ink-600">{money(b.paid, trip.currency)}</td>
                <td className="py-3 text-right tabular-nums text-ink-600">{money(b.owed, trip.currency)}</td>
                <td className={`py-3 pr-5 text-right font-semibold tabular-nums tracking-tight sm:pr-6 ${b.net > 0 ? "text-ok-700" : b.net < 0 ? "text-danger-700" : ""}`}>
                  {b.net > 0 ? "+" : b.net < 0 ? "−" : ""}
                  {money(Math.abs(b.net), trip.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-line px-5 py-3 text-xs text-ink-400 sm:px-6">净额为正表示应收，为负表示应付。</p>
      </section>

      <Section
        title={allClear ? "已全部结清" : `还需转账（${remaining.length} 笔）`}
        right={
          <span className="flex gap-1.5">
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                await navigator.clipboard.writeText(text);
                toast("结算方案已复制");
              }}
            >
              复制文字
            </button>
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                const r = await shareSettlementCard(trip, remaining, paid, total);
                setShared(r === "shared" ? "已分享" : "图片已保存");
                setTimeout(() => setShared(""), 2000);
              }}
            >
              <Icon name="image" className="h-3.5 w-3.5" /> {shared || "生成图片发群里"}
            </button>
          </span>
        }
      >
        {remaining.length === 0 ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm text-ok-700">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-ok-100">
                <Icon name="check" className="h-3 w-3" strokeWidth={2.5} />
              </span>
              {paid.length ? "所有转账都已完成。" : "已经平了，不需要转账。"}
            </p>
            {allClear && !trip.locked && (
              <button className="btn btn-primary btn-sm" onClick={() => actions.setLocked(trip.id, true)}>
                <Icon name="lock" className="h-3.5 w-3.5" /> 锁定账本，防止误改
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {remaining.map((t, i) => (
              <li key={`${t.from}-${t.to}-${i}`} className="well flex items-center justify-between gap-2 py-2.5 pl-3 pr-2.5 text-sm">
                <span className="inline-flex min-w-0 items-center gap-2">
                  <Avatar name={memberName(trip.members, t.from)} size="md" />
                  <span className="truncate font-medium">{memberName(trip.members, t.from)}</span>
                  <Icon name="arrow" className="mx-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                  <Avatar name={memberName(trip.members, t.to)} size="md" />
                  <span className="truncate font-medium">{memberName(trip.members, t.to)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2.5">
                  <span className="text-[15px] font-semibold tabular-nums tracking-tight">{money(t.amount, trip.currency)}</span>
                  <button className="btn btn-sm bg-surface text-ink-900 shadow-card hover:bg-ink-900 hover:text-surface" onClick={() => (actions.markPaid(trip.id, t), toast(`已标记：${memberName(trip.members, t.from)} 转给 ${memberName(trip.members, t.to)}`))} disabled={trip.locked}>
                    <Icon name="check" className="h-3.5 w-3.5" strokeWidth={2.25} /> 已转
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        {owing.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-4 text-xs text-ink-600">
            <span className="mr-1 text-ink-400">还没转的人</span>
            {owing.map((o) => (
              <Badge key={o.id} tone="warn">
                {o.name} {money(o.amount, trip.currency)}
              </Badge>
            ))}
            <button
              className="link ml-auto"
              onClick={async () => {
                await navigator.clipboard.writeText(`提醒一下～${trip.name}的账还差：${owing.map((o) => `${o.name} ${money(o.amount, trip.currency)}`).join("，")}，转完回个消息哈`);
                toast("催款文案已复制");
              }}
            >
              复制催款文案
            </button>
          </div>
        )}

        {paid.length > 0 && (
          <div className="mt-4 border-t border-line pt-4">
            <h3 className="mb-2 text-xs font-medium text-ink-400">已转（{paid.length}）</h3>
            <ul className="space-y-2">
              {paid.map((p, i) => (
                <li key={i} className="flex items-center justify-between gap-2 text-xs text-ink-600">
                  <span className="flex min-w-0 items-center gap-1.5 tabular-nums">
                    <Icon name="check" className="h-3.5 w-3.5 shrink-0 text-ok-700" strokeWidth={2.25} />
                    {memberName(trip.members, p.from)} → {memberName(trip.members, p.to)} {money(p.amount, trip.currency)} <span className="text-ink-400">· {localStamp(p.paidAt)}</span>
                  </span>
                  {!trip.locked && (
                    <button className="link shrink-0" onClick={() => actions.unmarkPaid(trip.id, i)}>
                      撤销
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>
    </div>
  );
}

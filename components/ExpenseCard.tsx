"use client";
import { Avatar, AvatarStack } from "@/components/Avatar";
import { Badge, CATEGORY_ICON, Icon } from "@/components/ui";
import { hhmm, money } from "@/lib/format";
import { homeAmount, memberName } from "@/lib/settle";
import type { Expense, Trip } from "@/lib/types";

export const SOURCE_LABEL: Record<Expense["source"], string> = { manual: "手动", text: "文字", image: "截图", voice: "语音", agent: "核账" };

/**
 * 账目行：只显示"需要你处理"的状态（待补全 / 参与人为空 / 不在行程日期内），
 * 来源、置信度等元信息放到编辑态里看。参与人用头像圈，没参与的人只留一圈细线。
 * 它只是一行，行与行之间用细线分隔：放在账本的日卡片里，或者放进 ExpenseRows（卡片内部通栏的一组行）。
 * 不再单独包成小卡片，避免卡片里再套卡片。
 */
export function ExpenseCard({ trip, e, onClick }: { trip: Trip; e: Expense; onClick?: () => void }) {
  const d = e.occurredAt.slice(0, 10);
  const outside = (trip.startDate && d < trip.startDate) || (trip.endDate && d > trip.endDate);
  const payer = memberName(trip.members, e.payerId);
  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), onClick()) : undefined}
      className={`row flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5 ${onClick ? "row-link cursor-pointer -outline-offset-2" : ""}`}
    >
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full bg-fill ${e.status === "pending" ? "text-ink-400" : "text-ink-600"}`}>
        <Icon name={CATEGORY_ICON[e.category] ?? "receipt"} className="h-[17px] w-[17px]" />
        <span className="sr-only">{e.category}</span>
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[15px] font-medium leading-snug">{e.note || e.category}</span>
          {e.status === "pending" && <Badge tone="warn">待补全</Badge>}
          {outside && <Badge tone="warn">不在行程内</Badge>}
          {e.treat && <Badge tone="brand">请客</Badge>}
          {e.split && e.split.mode !== "equal" && <Badge>{{ shares: "按份", percent: "按比例", exact: "指定额" }[e.split.mode]}</Badge>}
        </div>
        {/* 窄屏放不下时整项换行，不把词拆开；分类文字在手机上省掉，左边的图标已经在说分类 */}
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 whitespace-nowrap text-xs text-ink-400">
          <span className="tabular-nums">{hhmm(e.occurredAt)}</span>
          <span className="hidden sm:inline" aria-hidden="true">
            · {e.category}
          </span>
          <span>·</span>
          <Avatar name={payer} size="xs" title={`${payer} 付`} />
          <span>付</span>
          <Icon name="arrow" className="h-3 w-3 text-ink-300" />
          {e.participantIds.length ? <AvatarStack members={trip.members} activeIds={e.participantIds} size="xs" /> : <span className="text-danger-700">参与人为空</span>}
        </div>
      </div>
      <div className={`shrink-0 text-right text-[15px] font-semibold tabular-nums tracking-tight ${e.status === "pending" ? "text-ink-400" : ""}`}>
        {money(e.amount, e.currency)}
        {e.currency !== trip.currency && <div className="text-[11px] font-normal tracking-normal text-ink-400">≈ {money(homeAmount(e), trip.currency)}</div>}
      </div>
    </div>
  );
}

/** 卡片内部通栏的一组账目行：上下各一条细线，左右顶到卡片边（卡片内边距是 p-4 sm:p-5 时用）。 */
export function ExpenseRows({ children }: { children: React.ReactNode }) {
  return <div className="-mx-4 border-y border-line sm:-mx-5">{children}</div>;
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { AvatarStack } from "@/components/Avatar";
import { Sheet } from "@/components/Sheet";
import { Badge, Empty, Field, Icon, Money, spot, type IconName } from "@/components/ui";
import { isDemoTrip } from "@/lib/demo";
import { dateSpan, money } from "@/lib/format";
import { health } from "@/lib/health";
import { newId } from "@/lib/ids";
import { DEMO_DONE_TRIP_ID, DEMO_TRIP_ID } from "@/lib/seed";
import { actions, useStore } from "@/lib/store";
import type { Trip } from "@/lib/types";
import { ask } from "@/lib/ui-bus";

const order = (i: number) => ({ "--i": i }) as CSSProperties;

export default function Home() {
  const { trips, expenses } = useStore();
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-9 sm:space-y-11">
      <div className="rise flex items-end justify-between gap-4">
        <h1 className="text-[2rem] font-semibold leading-none sm:text-[2.75rem]">我的旅行</h1>
        <button className="btn btn-primary" onClick={() => setOpen(true)}>
          <Icon name="plus" className="h-4 w-4" strokeWidth={2.25} /> 创建旅行
        </button>
      </div>

      {open && <CreateTrip onClose={() => setOpen(false)} />}

      <DemoGuide trips={trips} />

      {trips.length === 0 ? (
        <div className="card rise" style={order(1)}>
          <Empty
            icon={<Icon name="map" className="h-6 w-6" />}
            title="还没有旅行"
            hint="创建一次旅行，拉上同行的人，之后每笔消费用一句话、一张截图或一段语音就能记下。"
            action={
              <div className="flex gap-2">
                <button className="btn btn-primary" onClick={() => setOpen(true)}>
                  创建旅行
                </button>
                <button className="btn btn-ghost" onClick={() => actions.resetDemo()}>
                  看看示例
                </button>
              </div>
            }
          />
        </div>
      ) : (
        <section>
          <div className="rise mb-4 flex items-baseline gap-2" style={order(4)}>
            <h2 className="text-[15px] font-semibold">全部旅行</h2>
            <span className="text-sm tabular-nums text-ink-400">{trips.length}</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2 md:gap-5">
            {trips.map((t, i) => {
              const es = expenses.filter((e) => e.tripId === t.id);
              const h = health(t, es);
              const todo = h.pending + h.flagged;
              return (
                <Link key={t.id} href={`/trip/${t.id}${t.locked ? "?tab=settle" : isDemoTrip(t.id) ? "?tab=ledger" : ""}`} onPointerMove={spot} className="group card card-link spot rise block p-5 sm:p-6" style={order(5 + i)}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-lg font-semibold">{t.name}</h3>
                      <p className="mt-1 text-xs tabular-nums text-ink-400">
                        {dateSpan(t.startDate, t.endDate)} · {t.members.length} 人
                      </p>
                    </div>
                    <AvatarStack members={t.members} size="md" max={4} />
                  </div>

                  <div className="mt-8 flex items-end justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xs text-ink-400">总支出 · {h.count} 笔</div>
                      <Money value={h.total} currency={t.currency} className="mt-2.5 block text-[2.5rem] sm:text-5xl" />
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-xs text-ink-400">{h.myNet == null ? "我的净额" : h.myNet > 0 ? "我应收" : h.myNet < 0 ? "我应付" : "我已结清"}</div>
                      <div className={`mt-1.5 text-xl font-semibold tabular-nums tracking-tight ${h.myNet == null || h.myNet === 0 ? "" : h.myNet > 0 ? "text-ok-700" : "text-danger-700"}`}>{h.myNet == null ? "—" : money(Math.abs(h.myNet), t.currency)}</div>
                      {h.myNet === 0 && <div className="mt-0.5 text-[11px] text-ink-400">不用转账</div>}
                    </div>
                  </div>

                  <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {h.pending > 0 && <Badge tone="warn">{h.pending} 笔待补全</Badge>}
                      {h.flagged > 0 && <Badge tone="danger">{h.flagged} 笔待核账</Badge>}
                      {h.duplicates > 0 && <Badge tone="danger">{h.duplicates} 组疑似重复</Badge>}
                      {todo === 0 && h.duplicates === 0 && h.count > 0 && <Badge tone="ok">账本干净</Badge>}
                      {t.locked && <Badge tone="ok">已结清 · 已锁账</Badge>}
                      {t.shareCode && <Badge tone="brand">云同步中</Badge>}
                      {h.count === 0 && <Badge>还没有消费</Badge>}
                    </div>
                    <Icon name="arrow" className="h-4 w-4 shrink-0 text-ink-300 transition-[translate,color] duration-200 ease-out group-hover:translate-x-1 group-hover:text-ink-900" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <div className="rise space-y-5" style={order(7)}>
        <JoinByCode />
        {trips.length > 0 && (
          <p className="text-xs leading-relaxed text-ink-400">
            数据保存在本机浏览器；AI 功能只接收账本快照、只返回建议，不会替你改账。{" "}
            <button className="link" onClick={async () => (await ask({ title: "重置为示例数据？", body: "本机现有数据会被清空。", confirmLabel: "重置", danger: true })) && actions.resetDemo()}>
              重置为示例数据
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * 示例导览：本机还留着示例旅行时，在首页给三个直达入口，
 * 第一次来的人不用自己摸索就能看到核账、查询、结算各自用起来的样子。
 */
function DemoGuide({ trips }: { trips: Trip[] }) {
  const has = (id: string) => trips.some((t) => t.id === id);
  const steps: { href: string; icon: IconName; title: string; text: string }[] = [
    ...(has(DEMO_TRIP_ID)
      ? [
          { href: `/trip/${DEMO_TRIP_ID}?tab=reconcile`, icon: "shield" as const, title: "看一次核账", text: "成都这趟刚玩完还没对账。核账查出了记了两次的火锅、多打一个 0 的包车，逐条确认后预算和结算跟着变。" },
          { href: `/trip/${DEMO_TRIP_ID}?tab=search`, icon: "search" as const, title: "用一句话问账本", text: "「第一天晚上那顿火锅是谁付的？」回答会带上对应的账目，也可以直接说「把那笔改成大家平摊」。" },
        ]
      : []),
    ...(has(DEMO_DONE_TRIP_ID) ? [{ href: `/trip/${DEMO_DONE_TRIP_ID}?tab=settle`, icon: "scale" as const, title: "看一趟结清的账", text: "大阪京都这趟已经全部转完并锁账：日元按当日汇率折算，请客、按份、按比例各有一笔，还有消费报告。" }] : []),
  ];
  if (steps.length === 0) return null;
  return (
    <section>
      <div className="rise max-w-2xl" style={order(1)}>
        <h2 className="text-[15px] font-semibold">先看看用起来是什么样</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-600">下面两趟旅行是示例数据，只存在你的浏览器里，可以随便点、随便改，改乱了页面底部能一键重置。</p>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3 md:gap-4">
        {steps.map((s, i) => (
          <Link key={s.href} href={s.href} onPointerMove={spot} className="group card card-link spot rise flex flex-col p-4 sm:p-5" style={order(2 + i)}>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-fill text-ink-900 transition-colors duration-200 group-hover:bg-brand-600 group-hover:text-white">
              <Icon name={s.icon} className="h-[18px] w-[18px]" />
            </span>
            <span className="mt-5 flex items-center gap-1.5 text-[15px] font-semibold">
              {s.title}
              <Icon name="arrow" className="h-3.5 w-3.5 text-ink-300 transition-[translate,color] duration-200 ease-out group-hover:translate-x-1 group-hover:text-ink-900" />
            </span>
            <span className="mt-1.5 block text-[13px] leading-relaxed text-ink-600">{s.text}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function CreateTrip({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [members, setMembers] = useState("我, ");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [err, setErr] = useState("");

  function submit() {
    const names = members.split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean);
    if (!name.trim()) return setErr("请填写旅行名称");
    if (names.length < 2) return setErr("至少两位成员");
    if (new Set(names).size !== names.length) return setErr("成员名不能重复");
    if (start && end && end < start) return setErr("结束日期早于开始日期");
    const ms = names.map((n) => ({ id: newId("m"), name: n }));
    const trip = actions.createTrip({ name: name.trim(), currency: "CNY", members: ms, startDate: start || undefined, endDate: end || undefined, selfMemberId: ms[0].id });
    router.push(`/trip/${trip.id}`);
  }

  return (
    <Sheet title="创建旅行" onClose={onClose}>
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field label="旅行名称">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="如：成都四日游" data-autofocus />
          </Field>
          <Field label="成员（逗号分隔，第一位是你自己）" hint="录入时说“我付的”会默认指向第一位成员">
            <input className="input" value={members} onChange={(e) => setMembers(e.target.value)} placeholder="我, 小明, 小华" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="开始日期">
              <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="结束日期">
              <input className="input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
          {err && <p className="text-sm text-danger-700">{err}</p>}
          <div className="flex gap-2 pt-1">
            <button type="submit" className="btn btn-primary flex-1">
              创建
            </button>
            <button type="button" className="btn btn-ghost" onClick={close}>
              取消
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

/** 收到邀请链接的人也可以直接贴链接或邀请码加入。 */
function JoinByCode() {
  const router = useRouter();
  const [v, setV] = useState("");
  const code = v.trim().match(/([a-z2-9]{10})\s*$/)?.[1] ?? "";
  return (
    <div className="flex max-w-md items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <Icon name="link" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
        <input className="input !rounded-full !pl-10" value={v} onChange={(e) => setV(e.target.value)} placeholder="粘贴邀请链接或邀请码加入旅行" onKeyDown={(e) => e.key === "Enter" && code && router.push(`/join/${code}`)} />
      </div>
      <button className="btn btn-ghost" disabled={!code} onClick={() => router.push(`/join/${code}`)}>
        加入
      </button>
    </div>
  );
}

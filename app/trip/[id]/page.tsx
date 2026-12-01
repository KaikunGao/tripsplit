"use client";
import Link from "next/link";
import { Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AvatarStack } from "@/components/Avatar";
import { EntryPanel } from "@/components/EntryPanel";
import { LedgerPanel } from "@/components/LedgerPanel";
import { ReconcilePanel } from "@/components/ReconcilePanel";
import { SearchPanel } from "@/components/SearchPanel";
import { SettlePanel } from "@/components/SettlePanel";
import { SharePanel, SyncChip } from "@/components/SharePanel";
import { Empty, Icon, Seg, type IconName } from "@/components/ui";
import { dateSpan } from "@/lib/format";
import { actions, fingerprint, useStore } from "@/lib/store";
import { startSync } from "@/lib/sync/client";
import { ask } from "@/lib/ui-bus";
import { useDesktop } from "@/lib/use-media";

const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: "entry", label: "录入", icon: "pen" },
  { key: "ledger", label: "账本", icon: "list" },
  { key: "search", label: "查询", icon: "search" },
  { key: "reconcile", label: "核账", icon: "shield" },
  { key: "settle", label: "结算", icon: "scale" },
];
type Tab = "entry" | "ledger" | "search" | "reconcile" | "settle";

export default function TripPage() {
  return (
    <Suspense fallback={null}>
      <TripInner />
    </Suspense>
  );
}

function TripInner() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const tab = (sp.get("tab") as Tab) || "entry";
  const { trips, expenses, audit, prefs } = useStore();
  const desktop = useDesktop();
  const autoReconcile = sp.get("auto") === "1";
  const [share, setShare] = useState(false);
  const shareCode = trips.find((t) => t.id === id)?.shareCode;
  useEffect(() => (shareCode ? startSync(id) : undefined), [id, shareCode]);
  /* 桌面两栏占满标题以下的整屏高度：量出两栏顶边离页面顶部多远，写成 CSS 变量给高度计算用 */
  const splitRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = splitRef.current;
    if (!desktop || !el) return;
    const measure = () => el.style.setProperty("--split-top", `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, [desktop]);
  const trip = trips.find((t) => t.id === id);
  if (!trip)
    return (
      <div className="card fade mx-auto max-w-md">
        <Empty
          icon={<Icon name="map" className="h-6 w-6" />}
          title="旅行不存在"
          hint="数据存在本机浏览器，换设备不会同步。"
          action={
            <Link href="/" className="btn btn-ghost">
              返回旅行列表
            </Link>
          }
        />
      </div>
    );
  const es = expenses.filter((e) => e.tripId === trip.id);
  const pending = es.filter((e) => e.status === "pending").length;
  const go = (k: Tab) => router.replace(`/trip/${trip.id}?tab=${k}`, { scroll: false });
  /* 结算前自动核账：账本指纹和上次核账时不同就提示 */
  const stale = es.length > 0 && prefs.lastReconcile[trip.id] !== fingerprint(es);
  const toReconcile = () => router.replace(`/trip/${trip.id}?tab=reconcile&auto=1`);

  const ledger = <LedgerPanel trip={trip} expenses={es} audit={audit.filter((a) => a.tripId === trip.id)} />;
  const panel = (k: Tab) =>
    k === "entry" ? <EntryPanel trip={trip} expenses={es} /> : k === "search" ? <SearchPanel trip={trip} expenses={es} /> : k === "reconcile" ? <ReconcilePanel trip={trip} expenses={es} autoRun={autoReconcile} /> : k === "settle" ? <SettlePanel trip={trip} expenses={es} onReconcile={stale ? toReconcile : undefined} /> : ledger;
  /* 桌面双栏时账本常驻左栏，右栏显示其余面板；深链到 ?tab=ledger 就在右栏放录入。 */
  const rightTab: Tab = tab === "ledger" ? "entry" : tab;
  const pendingDot = pending > 0 ? <span className="rounded-full bg-warn-100 px-1.5 text-[11px] font-semibold tabular-nums text-warn-700">{pending}</span> : null;

  /* 平板和桌面：分段控件。桌面双栏时它只管右栏，所以放在右栏顶上，并去掉「账本」这一项 */
  const segTabs = (desktop ? TABS.filter((t) => t.key !== "ledger") : TABS).map((t) => ({ ...t, badge: t.key === "ledger" ? pendingDot : null }));
  const seg = <Seg label="功能" items={segTabs} value={desktop ? rightTab : tab} onChange={go} className="hidden md:grid md:w-fit" />;

  return (
    <div className="space-y-5 md:space-y-6">
      {/* 头部：一行标题 + 日期，右侧头像圈 + 更多菜单 */}
      <div className="rise flex items-center gap-2 sm:gap-3">
        <Link href="/" className="icon-btn -ml-1.5" aria-label="返回旅行列表">
          <Icon name="back" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold leading-tight sm:text-[1.75rem]">{trip.name}</h1>
          <p className="mt-0.5 truncate text-xs tabular-nums text-ink-400 sm:mt-1">
            {dateSpan(trip.startDate, trip.endDate)} · {trip.members.length} 人
          </p>
        </div>
        <SyncChip trip={trip} onClick={() => setShare(true)} />
        <AvatarStack members={trip.members} size="md" max={5} />
        <MoreMenu
          items={[
            { label: trip.shareCode ? "邀请链接 / 同步状态" : "邀请同行者（云同步）", onClick: () => setShare(true) },
            { label: "重置为示例数据", onClick: async () => (await ask({ title: "重置为示例数据？", body: "本机现有数据会被清空。", confirmLabel: "重置", danger: true })) && (actions.resetDemo(), router.push("/")) },
            { label: "删除这次旅行", danger: true, onClick: async () => (await ask({ title: `删除「${trip.name}」？`, body: "这次旅行和它的全部账目都会从本机删除。", confirmLabel: "删除", danger: true })) && (actions.deleteTrip(trip.id), router.push("/")) },
          ]}
        />
      </div>

      {/*
        内容：手机/平板单栏；lg 以上双栏，左账本右面板。只渲染一份，避免两套面板状态。
        双栏时两栏各自滚动、都不超过一屏：账本再长，右边正在用的面板也一直在眼前。
      */}
      {desktop ? (
        <div ref={splitRef} className="split grid grid-cols-[minmax(0,5fr)_minmax(0,6fr)] gap-7">
          <div className="pane fade" tabIndex={-1}>
            {ledger}
          </div>
          <div className="flex min-h-0 flex-col gap-5">
            {seg}
            {/* key 跟着标签走：换标签时这一栏重新挂载，滚动位置回到顶部 */}
            <div key={rightTab} className="pane fade" tabIndex={-1}>
              {panel(rightTab)}
            </div>
          </div>
        </div>
      ) : (
        <>
          {seg}
          {/* 切换时只做淡入：这里不能用位移动画，否则账本里固定在屏幕上的「记一笔」会被带着走 */}
          <div key={tab} className="fade">
            {panel(tab)}
          </div>
        </>
      )}

      {share && <SharePanel trip={trip} onClose={() => setShare(false)} />}

      {/* 手机：底部悬浮的玻璃标签栏 */}
      <nav className="tabbar glass md:hidden" role="tablist" aria-label="功能" style={{ "--n": TABS.length, "--i": TABS.findIndex((t) => t.key === tab) } as CSSProperties}>
        <span className="tabbar-thumb" aria-hidden="true" />
        <div className="relative grid grid-cols-5">
          {TABS.map((t) => {
            const on = tab === t.key;
            return (
              <button key={t.key} role="tab" aria-selected={on} onClick={() => go(t.key)} className={`relative flex flex-col items-center gap-0.5 rounded-[1.45rem] py-1.5 text-[11px] font-medium transition-colors duration-200 active:scale-95 ${on ? "text-brand-700" : "text-ink-400"}`}>
                <Icon name={t.icon} className="h-[21px] w-[21px]" strokeWidth={on ? 2 : 1.75} />
                {t.label}
                {t.key === "ledger" && pending > 0 && <span className="absolute right-[22%] top-1 grid h-4 min-w-4 place-items-center rounded-full bg-warn-700 px-1 text-[10px] font-bold text-surface">{pending}</span>}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/** "⋯" 下拉菜单：危险操作（删除）收在这里，不占头部位置。 */
function MoreMenu({ items }: { items: { label: string; onClick: () => void; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => (document.removeEventListener("mousedown", close), document.removeEventListener("keydown", esc));
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="icon-btn" aria-haspopup="menu" aria-expanded={open} aria-label="更多操作">
        <Icon name="more" />
      </button>
      {open && (
        <div role="menu" className="menu glass absolute right-0 top-11 z-30 min-w-52">
          {items.map((i) => (
            <button key={i.label} role="menuitem" onClick={() => (setOpen(false), i.onClick())} className={`menu-item ${i.danger ? "text-danger-700" : ""}`}>
              {i.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

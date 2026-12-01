"use client";
import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

export function Badge({ tone = "gray", children }: { tone?: "gray" | "brand" | "warn" | "danger" | "ok"; children: ReactNode }) {
  const cls = {
    gray: "bg-fill text-ink-600",
    brand: "text-ink-900 inset-ring inset-ring-ink-900/15",
    warn: "badge-dot bg-warn-100 text-warn-700",
    danger: "badge-dot bg-danger-100 text-danger-700",
    ok: "badge-dot bg-ok-100 text-ok-700",
  }[tone];
  return <span className={`badge ${cls}`}>{children}</span>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block text-xs font-medium text-ink-400">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-ink-400">{hint}</span>}
    </label>
  );
}

export function Section({ title, children, right, className = "" }: { title: string; children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      <div className="mb-3.5 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** 一条提示：锁账、待补全、建议先核账这类横幅。 */
export function Notice({ tone = "info", icon, children, action }: { tone?: "info" | "warn" | "ok"; icon?: IconName; children: ReactNode; action?: ReactNode }) {
  const cls = { info: "bg-fill text-ink-600", warn: "bg-warn-100 text-warn-700", ok: "bg-ok-100 text-ok-700" }[tone];
  return (
    <div className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 text-sm ${cls}`}>
      {icon && <Icon name={icon} className="h-4 w-4 shrink-0" />}
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function ConfidenceBar({ value, label }: { value: number; label: string }) {
  const tone = value >= 0.8 ? "bg-ok-700" : value >= 0.7 ? "bg-warn-700" : "bg-danger-700";
  return (
    <div className="flex items-center gap-2.5 text-xs text-ink-600">
      <span className="w-12 text-ink-400">{label}</span>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-fill">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <span className="mono w-7 text-right tabular-nums">{Math.round(value * 100)}</span>
    </div>
  );
}

/** 转圈：颜色跟着所在文字走，放在深色按钮里也看得见。 */
export function Spinner() {
  return <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current/20 border-t-current [animation-duration:0.6s]" />;
}

/** 骨架屏：一组灰条，用于 AI 请求进行中的占位。 */
export function Skeleton({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  const widths = ["w-11/12", "w-3/4", "w-5/6", "w-2/3", "w-4/5"];
  return (
    <div className={`space-y-2.5 ${className}`} aria-busy="true" aria-live="polite">
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className={`skeleton h-3.5 ${widths[i % widths.length]}`} />
      ))}
    </div>
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <div className="skeleton h-5 w-10 rounded-full" />
        <div className="skeleton h-4 w-40" />
      </div>
      <Skeleton lines={lines} />
    </div>
  );
}

/** 空状态：图标 + 标题 + 一句提示 + 可选操作。 */
export function Empty({ icon, title, hint, action, compact = false }: { icon: ReactNode; title: string; hint?: string; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={`flex flex-col items-center px-6 text-center ${compact ? "py-9" : "py-14"}`}>
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-fill text-ink-600">{icon}</div>
      <p className="font-semibold">{title}</p>
      {hint && <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-ink-400">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

const SYMBOL = (currency: string) => (currency === "CNY" ? "¥" : `${currency} `);
const digits = (n: number, max = 2) => n.toLocaleString("zh-CN", { minimumFractionDigits: 0, maximumFractionDigits: max });

/**
 * 大号金额：货币符号缩小、变淡，数字用等宽字形。
 * 数值变化时（比如接受了一条核账建议）数字会滚到新值，让人看得出「这里跟着变了」；首次出现不滚。
 */
export function Money({ value, currency = "CNY", className = "" }: { value: number; currency?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    const el = ref.current;
    if (!el || from === value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = performance.now();
    let raf = requestAnimationFrame(function tick(t) {
      const p = Math.min(1, (t - t0) / 650);
      el.textContent = p < 1 ? digits(from + (value - from) * (1 - Math.pow(1 - p, 4)), 0) : digits(value);
      if (p < 1) raf = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(raf);
      el.textContent = digits(value);
    };
  }, [value]);
  return (
    <span className={`display ${className}`}>
      <span className="money-sym">{SYMBOL(currency)}</span>
      <span ref={ref}>{digits(value)}</span>
    </span>
  );
}

/** 分段控件：选中项下面有一块滑块跟着移动；左右方向键可以切换。 */
export function Seg<T extends string>({ items, value, onChange, label, className = "" }: { items: { key: T; label: string; icon?: IconName; badge?: ReactNode }[]; value: T; onChange: (k: T) => void; label?: string; className?: string }) {
  const index = Math.max(
    0,
    items.findIndex((x) => x.key === value),
  );
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    /* 键盘切换不放滑动动画（样式里 .seg[data-kbd] 关掉过渡），鼠标或手指再点时恢复 */
    e.currentTarget.setAttribute("data-kbd", "");
    const next = (index + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
    onChange(items[next].key);
    (e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next] as HTMLElement | undefined)?.focus();
  }
  return (
    <div className={`seg ${className}`} role="tablist" aria-label={label} style={{ "--n": items.length, "--i": index } as CSSProperties} onKeyDown={onKey} onPointerDown={(e) => e.currentTarget.removeAttribute("data-kbd")}>
      <span className="seg-thumb" aria-hidden="true" />
      {items.map((it) => (
        <button key={it.key} type="button" role="tab" aria-selected={value === it.key} tabIndex={value === it.key ? 0 : -1} className="seg-item" onClick={() => onChange(it.key)}>
          {it.icon && <Icon name={it.icon} className="h-4 w-4" />}
          {it.label}
          {it.badge}
        </button>
      ))}
    </div>
  );
}

/** 配合 .spot：把指针位置写成 CSS 变量，卡片上的高光跟着走。 */
export function spot(e: PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
}

/** 单色线性图标，路径取自 Lucide。 */
export function Icon({ name, className = "h-5 w-5", strokeWidth = 1.75 }: { name: IconName; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

export type IconName =
  | "pen"
  | "list"
  | "search"
  | "shield"
  | "scale"
  | "mic"
  | "image"
  | "text"
  | "plus"
  | "more"
  | "back"
  | "sun"
  | "moon"
  | "map"
  | "check"
  | "chevron"
  | "x"
  | "arrow"
  | "lock"
  | "link"
  | "alert"
  | "sparkle"
  | "food"
  | "car"
  | "bed"
  | "ticket"
  | "bag"
  | "music"
  | "receipt";

/** 消费分类对应的图标。 */
export const CATEGORY_ICON: Record<string, IconName> = { 餐饮: "food", 交通: "car", 住宿: "bed", 门票: "ticket", 购物: "bag", 娱乐: "music", 其他: "receipt" };

const ICONS: Record<IconName, ReactNode> = {
  pen: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h13M8 12h13M8 18h13" />
      <path d="M3 6h.01M3 12h.01M3 18h.01" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  shield: (
    <>
      <path d="M20 13c0 5-3.5 7.5-7.7 8.9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.6a1 1 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  scale: (
    <>
      <path d="m16 16 3-8 3 8c-.9.7-1.9 1-3 1s-2.1-.3-3-1" />
      <path d="m2 16 3-8 3 8c-.9.7-1.9 1-3 1s-2.1-.3-3-1" />
      <path d="M7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
    </>
  ),
  mic: (
    <>
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3" />
    </>
  ),
  image: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </>
  ),
  text: (
    <>
      <path d="M17 6.1H3M21 12.1H3M15.1 18H3" />
    </>
  ),
  plus: <path d="M5 12h14M12 5v14" />,
  more: (
    <>
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </>
  ),
  back: <path d="m15 18-6-6 6-6" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4" />
    </>
  ),
  moon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />,
  map: (
    <>
      <path d="M14.1 6 8 3 3 5v15l5-2 6.1 3L21 19V4z" />
      <path d="M8 3v15M14 6v15" />
    </>
  ),
  check: <path d="M20 6 9 17l-5-5" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  lock: (
    <>
      <rect width="18" height="11" x="3" y="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.8 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5M12 16h.01" />
    </>
  ),
  sparkle: <path d="M12 3l1.9 5.6a2 2 0 0 0 1.5 1.5L21 12l-5.6 1.9a2 2 0 0 0-1.5 1.5L12 21l-1.9-5.6a2 2 0 0 0-1.5-1.5L3 12l5.6-1.9a2 2 0 0 0 1.5-1.5Z" />,
  food: (
    <>
      <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20" />
      <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
    </>
  ),
  car: (
    <>
      <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="17" r="2" />
      <path d="M9 17h6" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
  bed: <path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9" />,
  ticket: (
    <>
      <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
      <path d="M13 5v2M13 17v2M13 11v2" />
    </>
  ),
  bag: (
    <>
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4ZM3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </>
  ),
  receipt: (
    <>
      <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
};

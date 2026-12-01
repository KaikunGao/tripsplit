"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** 弹层打开期间：锁住页面滚动，把焦点放进弹层，关掉后还给原来的元素。 */
export function useModal(ref: React.RefObject<HTMLElement | null>) {
  /* 在首次渲染时就记下触发弹层的元素：等到 effect 里再读，焦点可能已经被 autoFocus 拿走了 */
  const [prev] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  useEffect(() => {
    const el = ref.current;
    /* 弹层里标了 data-autofocus 的元素优先拿焦点（不用 React 的 autoFocus：开发模式下 effect 会跑两遍，焦点会被还回去） */
    if (el && !el.contains(document.activeElement)) (el.querySelector<HTMLElement>("[data-autofocus]") ?? el).focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [ref, prev]);
}

/** Tab 在弹层内部循环，不跑到背后的页面上。 */
export function trapTab(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "Tab") return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === e.currentTarget)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

/**
 * 弹层：手机上从底部滑上来，桌面上居中弹出。
 * 点遮罩、按 Esc、点右上角都能关；内容超高时在弹层内部滚动，标题栏不动。
 * children 写成函数时会拿到 close（带收起动画），给弹层里的「取消」按钮用。
 */
export function Sheet({ title, sub, onClose, children, wide = false }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode | ((close: () => void) => ReactNode); wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  useModal(ref);

  function close() {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, 170);
  }

  return createPortal(
    <div
      className="overlay"
      data-closing={closing || undefined}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        close();
      }}
    >
      <div ref={ref} className="sheet" style={wide ? { maxWidth: "40rem" } : undefined} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={trapTab}>
        <div className="sheet-grip" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4 sm:px-6 sm:pt-5">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">{title}</h2>
            {sub && <div className="mt-1 text-xs text-ink-400">{sub}</div>}
          </div>
          <button type="button" className="icon-btn -mr-1.5 -mt-1" onClick={close} aria-label="关闭">
            <Icon name="x" className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">{typeof children === "function" ? children(close) : children}</div>
      </div>
    </div>,
    document.body,
  );
}

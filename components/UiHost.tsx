"use client";
import { useRef, useSyncExternalStore } from "react";
import { trapTab, useModal } from "@/components/Sheet";
import { Icon } from "@/components/ui";
import { answer, uiBus, type UiState } from "@/lib/ui-bus";

/** 挂在 layout 里：把 toast() 和 ask() 发出来的东西画到页面上。 */
export function UiHost() {
  const state = useSyncExternalStore(uiBus.subscribe, uiBus.get, uiBus.server);
  return (
    <>
      {state.ask && <Confirm ask={state.ask} />}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[70] flex flex-col items-center gap-2 px-4 md:bottom-8" role="status" aria-live="polite">
        {state.toasts.map((t) => (
          <div key={t.id} className="toast">
            <span className={`grid h-4 w-4 place-items-center rounded-full ${t.tone === "danger" ? "bg-danger-700" : "bg-ok-700"} text-surface`}>
              <Icon name={t.tone === "danger" ? "x" : "check"} className="h-2.5 w-2.5" strokeWidth={3} />
            </span>
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}

function Confirm({ ask }: { ask: NonNullable<UiState["ask"]> }) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref);
  return (
    <div
      className="overlay !z-[60] !items-center"
      onMouseDown={(e) => e.target === e.currentTarget && answer(false)}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        answer(false);
      }}
    >
      <div ref={ref} className="dialog" role="alertdialog" aria-modal="true" aria-label={ask.title} tabIndex={-1} onKeyDown={trapTab}>
        <h2 className="text-base font-semibold leading-snug">{ask.title}</h2>
        {ask.body && <p className="mt-2 text-sm leading-relaxed text-ink-600">{ask.body}</p>}
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => answer(false)}>
            {ask.cancelLabel ?? "取消"}
          </button>
          <button type="button" className={`btn ${ask.danger ? "btn-danger" : "btn-primary"}`} onClick={() => answer(true)} data-autofocus>
            {ask.confirmLabel ?? "确定"}
          </button>
        </div>
      </div>
    </div>
  );
}

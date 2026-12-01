"use client";
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui";

const KEY = "tripsplit.theme";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

/* 默认永远是浅色；只有用户自己切到深色并存下来，才是深色。不跟随系统的深色设置。 */
function isDark() {
  try {
    return localStorage.getItem(KEY) === "dark";
  } catch {
    return false;
  }
}

/** 深浅色切换：默认浅色（不跟随系统）；手动选择写入 localStorage 并挂到 <html data-theme>（layout 里的内联脚本首屏就会读它）。 */
export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);

  function toggle() {
    const next = dark ? "light" : "dark";
    try {
      localStorage.setItem(KEY, next);
    } catch {}
    document.documentElement.dataset.theme = next;
    listeners.forEach((l) => l());
  }

  return (
    <button type="button" onClick={toggle} className="icon-btn" title={dark ? "切换到浅色" : "切换到深色"} aria-label={dark ? "切换到浅色模式" : "切换到深色模式"}>
      <Icon name={dark ? "sun" : "moon"} className="h-[18px] w-[18px]" />
    </button>
  );
}

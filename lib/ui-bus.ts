/**
 * 全局的轻提示和确认框：任何地方（组件、store、导出函数）都能调，由 layout 里的 <UiHost /> 负责画出来。
 * 这个文件不碰 DOM，服务端和测试脚本里引入也没问题（调用会被直接忽略）。
 */
export type Toast = { id: number; text: string; tone?: "ok" | "danger" };
export type AskOptions = { title: string; body?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean };
type Pending = AskOptions & { resolve: (v: boolean) => void };
export type UiState = { toasts: Toast[]; ask: Pending | null };

const EMPTY: UiState = { toasts: [], ask: null };
let state: UiState = EMPTY;
let seq = 0;
const listeners = new Set<() => void>();
const set = (next: UiState) => {
  state = next;
  listeners.forEach((l) => l());
};

export const uiBus = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => void listeners.delete(cb);
  },
  get: () => state,
  server: () => EMPTY,
};

/** 底部弹一条两秒多的提示。 */
export function toast(text: string, tone?: Toast["tone"]) {
  if (typeof window === "undefined") return;
  const id = ++seq;
  set({ ...state, toasts: [...state.toasts.slice(-2), { id, text, tone }] });
  window.setTimeout(() => set({ ...state, toasts: state.toasts.filter((t) => t.id !== id) }), tone === "danger" ? 4200 : 2600);
}

/** 代替浏览器自带的 confirm()：返回用户点了确认还是取消。 */
export function ask(opts: AskOptions): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  return new Promise((resolve) => {
    state.ask?.resolve(false);
    set({ ...state, ask: { ...opts, resolve } });
  });
}

export function answer(v: boolean) {
  const a = state.ask;
  if (!a) return;
  set({ ...state, ask: null });
  a.resolve(v);
}

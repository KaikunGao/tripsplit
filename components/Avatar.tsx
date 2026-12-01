"use client";
import type { Member } from "@/lib/types";

/*
 * 头像只用墨色的五个深浅，按名字哈希固定分配，同一个人在所有页面深浅一致。
 * 数字是墨色占比：前两档底深字浅，后三档底浅字深。认人主要靠头像里的那个字。
 * 中间档（40–65）故意不用：那一段的底色配深字浅字都不够对比度，深色模式下尤其明显。
 */
const TONES: [number, "light" | "dark"][] = [
  [88, "light"],
  [70, "light"],
  [30, "dark"],
  [18, "dark"],
  [8, "dark"],
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** 名字取最后一个字（中文名习惯），英文名取首字母。 */
function initial(name: string) {
  const t = name.trim();
  if (!t) return "?";
  return /^[a-z]/i.test(t) ? t[0].toUpperCase() : t[t.length - 1];
}

const SIZE = { xs: "h-5 w-5 text-[10px]", sm: "h-6 w-6 text-[11px]", md: "h-8 w-8 text-xs", lg: "h-10 w-10 text-sm" } as const;

export function Avatar({ name, size = "sm", muted = false, title }: { name: string; size?: keyof typeof SIZE; muted?: boolean; title?: string }) {
  const [mix, fg] = TONES[hash(name) % TONES.length];
  return (
    <span
      title={title ?? name}
      aria-label={name}
      className={`inline-grid shrink-0 place-items-center rounded-full font-semibold ring-2 ring-surface ${SIZE[size]} ${muted ? "text-ink-400" : ""}`}
      style={
        muted
          ? { background: "var(--c-surface)", boxShadow: "inset 0 0 0 1px var(--c-ink-200), 0 0 0 2px var(--c-surface)" }
          : {
              background: `linear-gradient(145deg, rgb(255 255 255 / 0.14), transparent 60%), color-mix(in srgb, var(--c-ink-900) ${mix}%, var(--c-surface))`,
              color: fg === "light" ? "var(--c-surface)" : "var(--c-ink-900)",
            }
      }
    >
      {initial(name)}
    </span>
  );
}

/**
 * 叠放头像：按成员顺序排列，activeIds 之外的人只留一圈细线，一眼看出谁没参与。
 * activeIds 省略时全员实心（用于行程头部）。
 */
export function AvatarStack({ members, activeIds, size = "sm", max = 6 }: { members: Member[]; activeIds?: string[]; size?: keyof typeof SIZE; max?: number }) {
  const active = activeIds ? new Set(activeIds) : null;
  const shown = members.slice(0, max);
  const rest = members.length - shown.length;
  const label = active ? members.filter((m) => active.has(m.id)).map((m) => m.name).join("、") || "参与人为空" : members.map((m) => m.name).join("、");
  return (
    <span className={`inline-flex items-center ${size === "xs" ? "-space-x-1" : "-space-x-1.5"}`} title={label} aria-label={label}>
      {shown.map((m) => (
        <Avatar key={m.id} name={m.name} size={size} muted={!!active && !active.has(m.id)} title={active && !active.has(m.id) ? `${m.name}（未参与）` : m.name} />
      ))}
      {rest > 0 && <span className={`inline-grid place-items-center rounded-full bg-ink-100 font-semibold text-ink-600 ring-2 ring-surface ${SIZE[size]}`}>+{rest}</span>}
    </span>
  );
}

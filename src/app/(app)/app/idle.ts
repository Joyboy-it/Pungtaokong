export type IdleState = "active" | "warn" | "logout";

export type IdleLimits = { warnAfterMs: number; logoutAfterMs: number };

/** เตือนที่ 13 นาที ออกจากระบบที่ 15 นาที (เตือน 2 นาทีก่อน ตาม MASTER.md) */
export const DEFAULT_IDLE_LIMITS: IdleLimits = { warnAfterMs: 13 * 60_000, logoutAfterMs: 15 * 60_000 };

export function idleState(lastActivityAt: number, now: number, limits: IdleLimits): IdleState {
  const idleMs = now - lastActivityAt;
  if (idleMs >= limits.logoutAfterMs) return "logout";
  if (idleMs >= limits.warnAfterMs) return "warn";
  return "active";
}

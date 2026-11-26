import type { Action } from "@/modules/approval";

export type Step = { round: number; action: string; actorId: string };

/** ผู้ใช้คนนี้เคยทำขั้นใดขั้นหนึ่งใน "รอบปัจจุบัน" ของรายการนี้แล้วหรือยัง (ใช้ซ่อนปุ่มที่ approval จะปฏิเสธอยู่แล้ว) */
export function actedInRound(steps: Step[], round: number, actorId: string, ...actions: Action[]): boolean {
  return steps.some((s) => s.round === round && s.actorId === actorId && (actions as string[]).includes(s.action));
}

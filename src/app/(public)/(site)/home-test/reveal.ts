import type { CSSProperties } from "react";

export type RevealEffect = "up" | "down" | "left" | "right" | "fade";

const STEP_MS = 90;

/** แอตทริบิวต์ของเอฟเฟกต์เล่นตอนเปิดหน้า (CSS ล้วน ไม่รอ JavaScript) step ไล่หน่วงทีละ 90ms เหมือน reveal */
export function enter(step = 0): { "data-enter": ""; style?: CSSProperties } {
  if (step <= 0) return { "data-enter": "" };
  return { "data-enter": "", style: { "--reveal-delay": `${step * STEP_MS}ms` } as CSSProperties };
}

/** แอตทริบิวต์ของเอฟเฟกต์เลื่อนถึงแล้วเล่น step คือลำดับในกลุ่ม ใช้ไล่หน่วงทีละ 90ms */
export function reveal(effect: RevealEffect, step = 0): { "data-reveal": RevealEffect; style?: CSSProperties } {
  if (step <= 0) return { "data-reveal": effect };
  return { "data-reveal": effect, style: { "--reveal-delay": `${step * STEP_MS}ms` } as CSSProperties };
}

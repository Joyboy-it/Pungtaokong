"use server";

import { z } from "zod";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { INVALID_INPUT, runAction } from "./run-action";
import type { ActionResult } from "./run-action";

const takesPart = (actor: Actor) =>
  can(actor, "record.create") || can(actor, "record.review") || can(actor, "record.approve") || can(actor, "record.post");

/** ดำเนินการกับคำขอกลับรายการ (ใช้ร่วมกันระหว่างรายจ่ายและยอดยกมา) สิทธิ์ละเอียดและการแยกหน้าที่ตัดสินที่โมดูล */
export async function actOnReversalAction(input: {
  id: string;
  action: "submit" | "review" | "approve" | "sendBack" | "reject" | "post";
  reason?: string;
}): Promise<ActionResult> {
  const parsed = z
    .object({
      id: z.string().uuid(),
      action: z.enum(["submit", "review", "approve", "sendBack", "reject", "post"]),
      reason: z.string().max(1000).optional(),
    })
    .safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(takesPart, async (tx, actor) => {
    await reversals.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason });
  });
}

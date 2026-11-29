"use server";

import { z } from "zod";
import type { Status } from "@/modules/approval";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { INVALID_INPUT, runAction } from "../run-action";
import type { ActionResult } from "../run-action";
import { canSeeIncome, takesPart } from "./access";

const id = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().max(max);
const amount = z.string().max(40);
const reason = z.string().max(1000);

const isMaker = (actor: Actor) => can(actor, "record.create");

type Created = { ok: true; id: string } | { ok: false; message: string };
type Acted = { ok: true; status: Status } | { ok: false; message: string };

/* ───────── รอบประมูล ───────── */

const eventFields = {
  name: text(200),
  heldOn: day,
  place: text(300).optional(),
  responsible: text(200).optional(),
  note: text(1000).optional(),
};

export async function createEventAction(input: {
  name: string;
  heldOn: string;
  place?: string;
  responsible?: string;
  note?: string;
}): Promise<Created> {
  const parsed = z.object(eventFields).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, async (tx, actor) => {
    const created = await auction.events.create(tx, actor, parsed.data);
    return { id: created.id };
  });
}

export async function updateEventAction(input: {
  id: string;
  name?: string;
  heldOn?: string;
  place?: string;
  responsible?: string;
  note?: string;
}): Promise<ActionResult> {
  const parsed = z.object({ id, ...eventFields }).partial({ name: true, heldOn: true }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: eventId, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => auction.events.update(tx, actor, eventId, patch));
}

/* ───────── ผู้ประมูล ───────── */

const bidderFields = { kind: z.enum(["person", "company"]), name: text(200), phone: text(50).optional() };

export async function createBidderAction(input: { kind: "person" | "company"; name: string; phone?: string }): Promise<Created> {
  const parsed = z.object(bidderFields).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, async (tx, actor) => {
    const created = await auction.bidders.create(tx, actor, parsed.data);
    return { id: created.id };
  });
}

export async function updateBidderAction(input: {
  id: string;
  kind?: "person" | "company";
  name?: string;
  phone?: string;
}): Promise<ActionResult> {
  const parsed = z.object({ id, ...bidderFields }).partial({ kind: true, name: true }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: bidderId, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => auction.bidders.update(tx, actor, bidderId, patch));
}

export async function anonymizeBidderAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, reason }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction((actor) => can(actor, "treasury.manage"), (tx, actor) => auction.bidders.anonymize(tx, actor, parsed.data.id, parsed.data.reason));
}

export type BidderChoice = { id: string; code: string; name: string; phone: string | null };

/** ค้นหาผู้ประมูลสำหรับเลือกในฟอร์มยอดขาย (ไม่รวมผู้ที่ลบข้อมูลแล้ว เพราะขายให้ไม่ได้) */
export async function searchBiddersAction(input: { q: string }): Promise<{ ok: true; rows: BidderChoice[] } | { ok: false; message: string }> {
  const parsed = z.object({ q: text(100) }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ rows: BidderChoice[] }>(canSeeIncome, async (tx, actor) => {
    const { rows } = await auction.bidders.list(tx, actor, { q: parsed.data.q });
    return {
      rows: rows.filter((row) => !row.anonymized).map(({ id: bidderId, code, name, phone }) => ({ id: bidderId, code, name, phone })),
    };
  });
}

/* ───────── สินค้า ───────── */

const productFields = {
  code: text(40),
  name: text(200),
  location: text(200).optional(),
  salePrice: amount,
  cost: amount.optional(),
  stockQty: z.number().int().min(0).max(1_000_000).optional(),
  unit: text(40).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  note: text(1000).optional(),
};

export type ProductChoice = {
  id: string;
  code: string;
  name: string;
  location: string | null;
  salePrice: string;
  unit: string;
  stockQty: number;
};

export async function createProductAction(input: {
  code: string;
  name: string;
  location?: string;
  salePrice: string;
  cost?: string;
  stockQty?: number;
  unit?: string;
  note?: string;
}): Promise<Created> {
  const parsed = z.object(productFields).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, async (tx, actor) => {
    const created = await auction.products.create(tx, actor, parsed.data);
    return { id: created.id };
  });
}

export async function updateProductAction(input: {
  id: string;
  code?: string;
  name?: string;
  location?: string;
  salePrice?: string;
  cost?: string;
  stockQty?: number;
  unit?: string;
  status?: "active" | "inactive";
  note?: string;
}): Promise<ActionResult> {
  const parsed = z.object({ id, ...productFields }).partial({ code: true, name: true, salePrice: true }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: productId, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => auction.products.update(tx, actor, productId, patch));
}

export async function removeProductAction(input: { id: string }): Promise<ActionResult> {
  const parsed = z.object({ id }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, (tx, actor) => auction.products.remove(tx, actor, parsed.data.id));
}

export async function searchProductsAction(input: { q: string }): Promise<{ ok: true; rows: ProductChoice[] } | { ok: false; message: string }> {
  const parsed = z.object({ q: text(100) }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ rows: ProductChoice[] }>(canSeeIncome, async (tx, actor) => {
    const { rows } = await auction.products.list(tx, actor, { q: parsed.data.q, status: "active" });
    return { rows: rows.map(({ id: productId, code, name, location, salePrice, unit, stockQty }) => ({ id: productId, code, name, location, salePrice, unit, stockQty })) };
  });
}

/* ───────── ยอดขาย ───────── */

const itemSchema = z.object({
  productId: id,
  price: amount,
  quantity: z.number().int().positive().max(1_000_000),
  note: text(500).optional(),
});

export async function createSaleDraftAction(input: { eventId: string; bidderId: string }): Promise<Created> {
  const parsed = z.object({ eventId: id, bidderId: id }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, (tx, actor) => auction.sales.createDraft(tx, actor, parsed.data));
}

export async function saveSaleAction(input: {
  id: string;
  items?: { productId: string; price: string; quantity: number; note?: string }[];
  dueOn?: string;
  note?: string;
  settlement?: "cash" | "installment";
  cashAccountId?: string | null;
}): Promise<ActionResult> {
  const parsed = z
    .object({
      id,
      items: z.array(itemSchema).max(100).optional(),
      dueOn: day.optional(),
      note: text(1000).optional(),
      settlement: z.enum(["cash", "installment"]).optional(),
      cashAccountId: id.nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: saleId, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => auction.sales.saveDraft(tx, actor, saleId, patch));
}

export async function actSaleAction(input: {
  id: string;
  action: "submit" | "review" | "approve" | "sendBack" | "reject" | "post";
  reason?: string;
}): Promise<Acted> {
  const parsed = z
    .object({ id, action: z.enum(["submit", "review", "approve", "sendBack", "reject", "post"]), reason: reason.optional() })
    .safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ status: Status }>(takesPart, async (tx, actor) => {
    const result = await auction.sales.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason });
    return { status: result.status };
  });
}

export async function createOpeningSaleAction(input: {
  bidderId: string;
  amount: string;
  asOf: string;
  dueOn: string;
  note?: string;
}): Promise<Created> {
  const parsed = z.object({ bidderId: id, amount, asOf: day, dueOn: day, note: text(1000).optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, (tx, actor) => auction.sales.createOpening(tx, actor, parsed.data));
}

export async function requestSaleReversalAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, reason }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await auction.sales.requestReversal(tx, actor, parsed.data.id, parsed.data.reason);
  });
}

export async function addFollowUpAction(input: {
  saleId: string;
  note: string;
  promisedOn?: string;
  assignee?: string;
}): Promise<ActionResult> {
  const parsed = z.object({ saleId: id, note: text(2000), promisedOn: day.optional(), assignee: text(200).optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(takesPart, async (tx, actor) => {
    await auction.followUps.add(tx, actor, parsed.data);
  });
}

/* ───────── หนี้สูญ ───────── */

export async function createWriteOffAction(input: { saleId: string; amount: string; reason: string }): Promise<Created> {
  const parsed = z.object({ saleId: id, amount, reason }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, (tx, actor) => auction.writeOffs.createDraft(tx, actor, parsed.data));
}

export async function saveWriteOffAction(input: { id: string; amount?: string; reason?: string }): Promise<ActionResult> {
  const parsed = z.object({ id, amount: amount.optional(), reason: reason.optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: writeOffId, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => auction.writeOffs.saveDraft(tx, actor, writeOffId, patch));
}

export async function actWriteOffAction(input: {
  id: string;
  action: "submit" | "review" | "approve" | "sendBack" | "reject" | "post";
  reason?: string;
}): Promise<Acted> {
  const parsed = z
    .object({ id, action: z.enum(["submit", "review", "approve", "sendBack", "reject", "post"]), reason: reason.optional() })
    .safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ status: Status }>(takesPart, async (tx, actor) => {
    const result = await auction.writeOffs.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason });
    return { status: result.status };
  });
}

export async function requestWriteOffReversalAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, reason }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await auction.writeOffs.requestReversal(tx, actor, parsed.data.id, parsed.data.reason);
  });
}

/* ───────── รับชำระ ───────── */

const paymentPatch = {
  amount: amount.optional(),
  paidOn: day.optional(),
  method: z.enum(["cash", "transfer", "cheque"]).optional(),
  financialAccountId: id.optional(),
  chequeNo: text(50).optional(),
  chequeBank: text(200).optional(),
  chequeDate: day.optional(),
  note: text(1000).optional(),
};

export async function createPaymentAction(input: { saleId: string }): Promise<Created> {
  const parsed = z.object({ saleId: id }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, (tx, actor) => auction.payments.createDraft(tx, actor, parsed.data));
}

export async function savePaymentAction(input: {
  id: string;
  amount?: string;
  paidOn?: string;
  method?: "cash" | "transfer" | "cheque";
  financialAccountId?: string;
  chequeNo?: string;
  chequeBank?: string;
  chequeDate?: string;
  note?: string;
}): Promise<ActionResult> {
  const parsed = z.object({ id, ...paymentPatch }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  const { id: paymentId, ...patch } = parsed.data;
  return runAction(isMaker, (tx, actor) => auction.payments.saveDraft(tx, actor, paymentId, patch));
}

export async function actPaymentAction(input: {
  id: string;
  action: "submit" | "review" | "sendBack" | "reject";
  reason?: string;
}): Promise<Acted> {
  const parsed = z.object({ id, action: z.enum(["submit", "review", "sendBack", "reject"]), reason: reason.optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ status: Status }>(takesPart, async (tx, actor) => {
    const result = await auction.payments.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason });
    return { status: result.status };
  });
}

export async function removePaymentProofAction(input: { id: string; documentId: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, documentId: id, reason }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, (tx, actor) => auction.payments.removeProof(tx, actor, parsed.data.id, parsed.data.documentId, parsed.data.reason));
}

export async function requestPaymentReversalAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, reason }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await auction.payments.requestReversal(tx, actor, parsed.data.id, parsed.data.reason);
  });
}

/* ───────── เรียกเก็บเช็ค ───────── */

export async function createClearingAction(input: { chequeId: string; financialAccountId: string; clearedOn: string }): Promise<Created> {
  const parsed = z.object({ chequeId: id, financialAccountId: id, clearedOn: day }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ id: string }>(isMaker, (tx, actor) => auction.cheques.createClearing(tx, actor, parsed.data));
}

export async function actClearingAction(input: {
  id: string;
  action: "submit" | "review" | "sendBack" | "reject";
  reason?: string;
}): Promise<Acted> {
  const parsed = z.object({ id, action: z.enum(["submit", "review", "sendBack", "reject"]), reason: reason.optional() }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction<{ status: Status }>(takesPart, async (tx, actor) => {
    const result = await auction.cheques.act(tx, actor, parsed.data.id, parsed.data.action, { reason: parsed.data.reason });
    return { status: result.status };
  });
}

export async function requestClearingReversalAction(input: { id: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ id, reason }).safeParse(input);
  if (!parsed.success) return INVALID_INPUT;
  return runAction(isMaker, async (tx, actor) => {
    await auction.cheques.requestReversal(tx, actor, parsed.data.id, parsed.data.reason);
  });
}

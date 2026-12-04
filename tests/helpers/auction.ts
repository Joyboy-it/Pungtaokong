import { randomUUID } from "node:crypto";
import type { Tx } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { checker, daysAgo, maker, pdf, reviewAndApprove, today, world } from "./expenses";
import type { World } from "./expenses";

export type AuctionWorld = World & { maker: Actor; bidderId: string; eventDate: string };

/** โลกทดสอบของระบบประมูล: โลกการเงินเดิม + วันที่ประมูล (5 วันก่อน) + ผู้ประมูลหนึ่งคน */
export async function auctionWorld(tx: Tx): Promise<AuctionWorld> {
  const w = await world(tx);
  const by = maker();
  const eventDate = daysAgo(5);
  const { id: bidderId } = await auction.bidders.create(tx, by, { kind: "person", name: "คุณสมชาย ใจดี", phone: "0812345678" });
  return { ...w, maker: by, bidderId, eventDate };
}

/** สินค้าในคลังสำหรับเทส รหัสไม่ซ้ำ จำนวนในทะเบียนไม่เกี่ยวกับยอดขาย */
export async function catalogProduct(
  tx: Tx,
  by: Actor,
  o: { name?: string; salePrice?: string; cost?: string; stockQty?: number; location?: string } = {},
): Promise<string> {
  const { id } = await auction.products.create(tx, by, {
    code: `P-${randomUUID().slice(0, 8)}`,
    name: o.name ?? "พระบูชา",
    location: o.location,
    salePrice: o.salePrice ?? "0.00",
    cost: o.cost ?? "0.00",
    stockQty: o.stockQty ?? 0,
    unit: "องค์",
  });
  return id;
}

/** ร่างยอดขาย (รายการเดียว จำนวน 1) ที่กรอกครบ ยังไม่ส่งตรวจ */
export async function draftSale(tx: Tx, w: AuctionWorld, amount = "50000.00", by: Actor = w.maker): Promise<string> {
  const { id } = await auction.sales.createDraft(tx, by, { heldOn: w.eventDate, bidderId: w.bidderId });
  const productId = await catalogProduct(tx, by, { salePrice: amount });
  await auction.sales.saveDraft(tx, by, id, { items: [{ productId, price: amount, quantity: 1 }] });
  return id;
}

/** ยอดขายที่ Post แล้วโดยกำหนดวันครบกำหนดเอง (ต้องไม่ก่อนวันประมูล) */
export async function postedSaleDue(tx: Tx, w: AuctionWorld, amount: string, dueOn: string): Promise<string> {
  const id = await draftSale(tx, w, amount);
  await auction.sales.saveDraft(tx, w.maker, id, { dueOn });
  await auction.sales.act(tx, w.maker, id, "submit");
  await auction.sales.act(tx, checker(), id, "review");
  return id;
}

/** ยอดขายที่ Post แล้ว (ร่าง → ส่งตรวจ → ตรวจ) คืน id */
export async function postedSale(tx: Tx, w: AuctionWorld, amount = "50000.00"): Promise<string> {
  const id = await draftSale(tx, w, amount);
  await auction.sales.act(tx, w.maker, id, "submit");
  await auction.sales.act(tx, checker(), id, "review");
  return id;
}

/** ยอดขายยกมาที่ Post แล้ว (เส้นทาง B: ตรวจ → อนุมัติ → Post) */
export async function postedOpeningSale(
  tx: Tx,
  w: AuctionWorld,
  o: { amount?: string; asOf?: string; dueOn?: string } = {},
): Promise<string> {
  const { id } = await auction.sales.createOpening(tx, w.maker, {
    bidderId: w.bidderId,
    amount: o.amount ?? "30000.00",
    asOf: o.asOf ?? daysAgo(40),
    dueOn: o.dueOn ?? daysAgo(10),
  });
  await auction.sales.act(tx, w.maker, id, "submit");
  await reviewAndApprove((by, action) => auction.sales.act(tx, by, id, action));
  await auction.sales.act(tx, w.maker, id, "post");
  return id;
}

export type NewPayment = {
  amount?: string;
  method?: "cash" | "transfer";
  paidOn?: string;
  financialAccountId?: string;
  withProof?: boolean;
};

/** ร่างรับชำระที่กรอกครบ (ค่าเริ่มต้น: เงินสด 1,000 วันนี้ โอนแนบสลิปให้เอง) ยังไม่ส่งตรวจ */
export async function draftPayment(tx: Tx, w: AuctionWorld, saleId: string, o: NewPayment = {}): Promise<string> {
  const method = o.method ?? "cash";
  const { id } = await auction.payments.createDraft(tx, w.maker, { saleId });
  await auction.payments.saveDraft(tx, w.maker, id, {
    amount: o.amount ?? "1000.00",
    paidOn: o.paidOn ?? today(),
    method,
    financialAccountId: o.financialAccountId ?? (method === "cash" ? w.financialAccountId : w.bankAccountId),
  });
  if (method === "transfer" && o.withProof !== false) {
    await auction.payments.attachProof(tx, w.maker, id, { name: "สลิป.pdf", bytes: pdf() });
  }
  return id;
}

/** รับชำระที่ Post แล้ว (ร่าง → ส่งตรวจ → ตรวจ) คืน id */
export async function paidPayment(tx: Tx, w: AuctionWorld, saleId: string, o: NewPayment = {}): Promise<string> {
  const id = await draftPayment(tx, w, saleId, o);
  await auction.payments.act(tx, w.maker, id, "submit");
  await auction.payments.act(tx, checker(), id, "review");
  return id;
}

/** ร่างหนี้สูญที่กรอกครบ ยังไม่ส่งตรวจ */
export async function draftWriteOff(tx: Tx, w: AuctionWorld, saleId: string, amount: string, reason = "ติดตามไม่ได้"): Promise<string> {
  const { id } = await auction.writeOffs.createDraft(tx, w.maker, { saleId, amount, reason });
  return id;
}

/** หนี้สูญที่ Post แล้ว (เส้นทาง B: ส่งตรวจ → ตรวจ → อนุมัติ → Post) */
export async function postedWriteOff(tx: Tx, w: AuctionWorld, saleId: string, amount: string, reason?: string): Promise<string> {
  const id = await draftWriteOff(tx, w, saleId, amount, reason);
  await auction.writeOffs.act(tx, w.maker, id, "submit");
  await reviewAndApprove((by, action) => auction.writeOffs.act(tx, by, id, action));
  await auction.writeOffs.act(tx, w.maker, id, "post");
  return id;
}

/** บรรทัดสมุดรายวันของรายการหนึ่ง (รหัสบัญชี เดบิต เครดิต) เรียงตามรหัสบัญชี */
export async function entryLines(tx: Tx, entryId: string): Promise<{ key: string; debit: string; credit: string }[]> {
  const lines = await tx.journalLine.findMany({ where: { entryId }, include: { account: { select: { key: true } } } });
  return lines
    .map((l) => ({ key: l.account.key, debit: l.debit.toFixed(2), credit: l.credit.toFixed(2) }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** คำขอกลับรายการ → ตรวจ → Post จนสำเร็จ */
export async function postReversal(tx: Tx, reversalId: string, by: Actor): Promise<void> {
  await reversals.act(tx, checker(), reversalId, "review");
  await reversals.act(tx, by, reversalId, "post");
}

export { checker };

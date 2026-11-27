import type { Tx } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { Actor } from "@/modules/identity";
import { reversals } from "@/modules/reversals";
import { approver, checker, daysAgo, maker, pdf, reviewAndApprove, today, world } from "./expenses";
import type { World } from "./expenses";

export type AuctionWorld = World & { maker: Actor; eventId: string; bidderId: string; eventDate: string };

/** โลกทดสอบของระบบประมูล: โลกการเงินเดิม + รอบประมูล (5 วันก่อน) + ผู้ประมูลหนึ่งคน */
export async function auctionWorld(tx: Tx): Promise<AuctionWorld> {
  const w = await world(tx);
  const by = maker();
  const eventDate = daysAgo(5);
  const { id: eventId } = await auction.events.create(tx, by, { name: "ประมูลทดสอบ", heldOn: eventDate });
  const { id: bidderId } = await auction.bidders.create(tx, by, { kind: "person", name: "คุณสมชาย ใจดี", phone: "0812345678" });
  return { ...w, maker: by, eventId, bidderId, eventDate };
}

/** ร่างยอดขาย (รายการเดียว) ที่กรอกครบ ยังไม่ส่งตรวจ */
export async function draftSale(tx: Tx, w: AuctionWorld, amount = "50000.00", by: Actor = w.maker): Promise<string> {
  const { id } = await auction.sales.createDraft(tx, by, { eventId: w.eventId, bidderId: w.bidderId });
  await auction.sales.saveDraft(tx, by, id, { items: [{ description: "พระบูชา", price: amount }] });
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
  method?: "cash" | "transfer" | "cheque";
  paidOn?: string;
  financialAccountId?: string;
  withProof?: boolean;
  chequeNo?: string;
  chequeBank?: string;
  chequeDate?: string;
};

/** ร่างรับชำระที่กรอกครบ (ค่าเริ่มต้น: เงินสด 1,000 วันนี้ โอนแนบสลิปให้เอง) ยังไม่ส่งตรวจ */
export async function draftPayment(tx: Tx, w: AuctionWorld, saleId: string, o: NewPayment = {}): Promise<string> {
  const method = o.method ?? "cash";
  const { id } = await auction.payments.createDraft(tx, w.maker, { saleId });
  await auction.payments.saveDraft(tx, w.maker, id, {
    amount: o.amount ?? "1000.00",
    paidOn: o.paidOn ?? today(),
    method,
    ...(method === "cheque"
      ? {
          chequeNo: o.chequeNo ?? "0012345",
          chequeBank: o.chequeBank ?? "ธนาคารทดสอบ",
          chequeDate: o.chequeDate ?? o.paidOn ?? today(),
        }
      : { financialAccountId: o.financialAccountId ?? (method === "cash" ? w.financialAccountId : w.bankAccountId) }),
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

/** บรรทัดสมุดรายวันของรายการหนึ่ง (รหัสบัญชี เดบิต เครดิต) เรียงตามรหัสบัญชี */
export async function entryLines(tx: Tx, entryId: string): Promise<{ key: string; debit: string; credit: string }[]> {
  const lines = await tx.journalLine.findMany({ where: { entryId }, include: { account: { select: { key: true } } } });
  return lines
    .map((l) => ({ key: l.account.key, debit: l.debit.toFixed(2), credit: l.credit.toFixed(2) }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/** คำขอกลับรายการ → ตรวจ → อนุมัติ → Post จนสำเร็จ */
export async function postReversal(tx: Tx, reversalId: string, by: Actor): Promise<void> {
  await reversals.act(tx, checker(), reversalId, "review");
  for (let i = 0; i < 3; i++) {
    if ((await reversals.act(tx, approver(), reversalId, "approve")).status === "approved") break;
  }
  await reversals.act(tx, by, reversalId, "post");
}

export { checker };

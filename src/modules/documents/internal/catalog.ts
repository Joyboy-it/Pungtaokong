import type { Tx } from "@/lib/db";
import { approval, canView } from "@/modules/approval";
import type { Status } from "@/modules/approval";
import type { Actor } from "@/modules/identity";

/** ตรงกับค่า owner type ของบริจาค รายจ่าย และการรับชำระ ไม่ดึงโมดูลเจ้าของมา เพื่อไม่ให้วน import */
const DONATION = "donation";
const EXPENSE = "expense";
const PAYMENT = "auction_payment";
const MEMBER_SALE = "member_code_sale";

const DONATION_CATEGORY = "เงินบริจาค";
const AUCTION_CATEGORY = "รับชำระประมูล";
const MEMBER_CATEGORY = "จำหน่ายรหัสสมาชิก";
const UNKNOWN_CATEGORY = "ไม่ทราบชื่อ";

export type FileCatalogItem = {
  id: string;
  section: "income" | "expense";
  category: string;
  fileName: string;
  uploadedAt: Date;
  href: string;
};

type Doc = { id: string; ownerType: string; ownerId: string; fileName: string; uploadedAt: Date };

function idsOf(docs: Doc[], ownerType: string): string[] {
  return [...new Set(docs.filter((doc) => doc.ownerType === ownerType).map((doc) => doc.ownerId))];
}

function visible(actor: Actor, makerId: string, state: { status: Status; round: number } | undefined): boolean {
  return state !== undefined && canView(actor, { makerId, status: state.status, round: state.round });
}

function categoryLabel(names: string[]): string {
  const unique = [...new Set(names.filter((name) => name.length > 0))].sort((a, b) => a.localeCompare(b, "th"));
  return unique.length > 0 ? unique.join(", ") : UNKNOWN_CATEGORY;
}

/**
 * ไฟล์แนบที่ผู้เรียกเปิดรายการเจ้าของได้ จัดเป็นรายรับหรือรายจ่ายพร้อมชื่อหมวดปัจจุบัน
 * ไม่คืนที่เก็บจริงบนดิสก์
 */
export async function catalog(tx: Tx, actor: Actor): Promise<FileCatalogItem[]> {
  const docs = await tx.document.findMany({
    where: { removedAt: null, ownerType: { in: [DONATION, EXPENSE, PAYMENT, MEMBER_SALE] } },
    orderBy: [{ uploadedAt: "desc" }, { id: "asc" }],
    select: { id: true, ownerType: true, ownerId: true, fileName: true, uploadedAt: true },
  });
  if (docs.length === 0) return [];

  const donationIds = idsOf(docs, DONATION);
  const expenseIds = idsOf(docs, EXPENSE);
  const paymentIds = idsOf(docs, PAYMENT);
  const memberSaleIds = idsOf(docs, MEMBER_SALE);

  const [donations, expenses, payments, memberSales, donationStates, expenseStates, paymentStates, memberSaleStates] = await Promise.all([
    donationIds.length === 0
      ? []
      : tx.donation.findMany({ where: { id: { in: donationIds } }, select: { id: true, makerId: true } }),
    expenseIds.length === 0
      ? []
      : tx.expense.findMany({
          where: { id: { in: expenseIds } },
          select: { id: true, makerId: true, lines: { select: { category: { select: { name: true } } } } },
        }),
    paymentIds.length === 0 ? [] : tx.auctionPayment.findMany({ where: { id: { in: paymentIds } }, select: { id: true, makerId: true } }),
    memberSaleIds.length === 0 ? [] : tx.memberCodeSale.findMany({ where: { id: { in: memberSaleIds } }, select: { id: true, makerId: true } }),
    donationIds.length === 0 ? new Map() : approval.statusOfMany(tx, DONATION, donationIds),
    expenseIds.length === 0 ? new Map() : approval.statusOfMany(tx, EXPENSE, expenseIds),
    paymentIds.length === 0 ? new Map() : approval.statusOfMany(tx, PAYMENT, paymentIds),
    memberSaleIds.length === 0 ? new Map() : approval.statusOfMany(tx, MEMBER_SALE, memberSaleIds),
  ]);

  const donationById = new Map(donations.map((row) => [row.id, row]));
  const expenseById = new Map(expenses.map((row) => [row.id, row]));
  const paymentById = new Map(payments.map((row) => [row.id, row]));
  const memberSaleById = new Map(memberSales.map((row) => [row.id, row]));
  const items: FileCatalogItem[] = [];

  for (const doc of docs) {
    if (doc.ownerType === DONATION) {
      const row = donationById.get(doc.ownerId);
      if (!row || !visible(actor, row.makerId, donationStates.get(row.id))) continue;
      items.push({
        id: doc.id,
        section: "income",
        category: DONATION_CATEGORY,
        fileName: doc.fileName,
        uploadedAt: doc.uploadedAt,
        href: `/app/auction/donations/${row.id}/proof/${doc.id}`,
      });
      continue;
    }
    if (doc.ownerType === EXPENSE) {
      const row = expenseById.get(doc.ownerId);
      if (!row || !visible(actor, row.makerId, expenseStates.get(row.id))) continue;
      items.push({
        id: doc.id,
        section: "expense",
        category: categoryLabel(row.lines.map((line) => line.category.name)),
        fileName: doc.fileName,
        uploadedAt: doc.uploadedAt,
        href: `/app/expenses/${row.id}/files/${doc.id}`,
      });
      continue;
    }
    if (doc.ownerType === MEMBER_SALE) {
      const row = memberSaleById.get(doc.ownerId);
      if (!row || !visible(actor, row.makerId, memberSaleStates.get(row.id))) continue;
      items.push({
        id: doc.id,
        section: "income",
        category: MEMBER_CATEGORY,
        fileName: doc.fileName,
        uploadedAt: doc.uploadedAt,
        href: `/app/members/${row.id}/proof/${doc.id}`,
      });
      continue;
    }
    const row = paymentById.get(doc.ownerId);
    if (!row || !visible(actor, row.makerId, paymentStates.get(row.id))) continue;
    items.push({
      id: doc.id,
      section: "income",
      category: AUCTION_CATEGORY,
      fileName: doc.fileName,
      uploadedAt: doc.uploadedAt,
      href: `/app/auction/payments/${row.id}/proof/${doc.id}`,
    });
  }
  return items;
}

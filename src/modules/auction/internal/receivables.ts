import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { sumMoney, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { approval, canView } from "@/modules/approval";
import type { Actor } from "@/modules/identity";
import { nameOnRecord } from "@/modules/parties";
import { figuresOf } from "./balance";
import { dayDiff, parseDay, toDay } from "./days";
import { AGING_BUCKETS, SALE } from "./types";
import type { AgingBucket, ReceivableRow, SaleKind } from "./types";

/** เกินกำหนดกี่วันอยู่กลุ่มไหน: ยังไม่เกิน/ครบกำหนดวันนี้ = ยังไม่ถึงกำหนด */
export function bucketOf(daysOverdue: number): AgingBucket {
  if (daysOverdue <= 0) return "not_due";
  if (daysOverdue <= 7) return "d1_7";
  if (daysOverdue <= 15) return "d8_15";
  if (daysOverdue <= 30) return "d16_30";
  if (daysOverdue <= 60) return "d31_60";
  return "over_60";
}

type Totals = Record<AgingBucket, string>;

/**
 * ลูกหนี้ค้าง = ยอดขายที่ Post แล้ว ไม่ถูกกลับรายการ และยอดค้างมากกว่าศูนย์ (รวมยอดขายยกมา)
 * ยอดค้างมาจาก `figuresOf` ที่เดียวกับ `sales.outstanding`
 */
async function collect(tx: Tx, actor: Actor, f: { bidderId?: string; today?: string }) {
  const today = f.today === undefined ? bangkokDate(new Date()) : parseDay(f.today);
  const sales = await tx.auctionSale.findMany({
    where: { postedAt: { not: null }, ...(f.bidderId ? { partyId: f.bidderId } : {}) },
    include: { event: { select: { name: true } }, party: { select: { name: true } } },
  });
  const ids = sales.map((s) => s.id);
  const [states, figures, followUps] = await Promise.all([
    approval.statusOfMany(tx, SALE, ids),
    figuresOf(tx, ids),
    ids.length === 0
      ? Promise.resolve([])
      : tx.auctionFollowUp.findMany({ where: { saleId: { in: ids } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
  ]);
  const lastNote = new Map<string, (typeof followUps)[number]>();
  for (const note of followUps) if (!lastNote.has(note.saleId)) lastNote.set(note.saleId, note);

  const rows = sales.flatMap((sale): ReceivableRow[] => {
    const state = states.get(sale.id);
    const figure = figures.get(sale.id);
    if (!state || !figure || !canView(actor, { makerId: sale.makerId, status: state.status, round: state.round })) return [];
    if (figure.reversed || !figure.outstanding.gt(0)) return [];
    const dueOn = toDay(sale.dueOn) as string;
    const daysOverdue = Math.max(0, dayDiff(today, dueOn));
    const note = lastNote.get(sale.id);
    return [
      {
        saleId: sale.id,
        kind: sale.kind as SaleKind,
        docNumber: sale.docNumber,
        bidderId: sale.partyId,
        bidderName: nameOnRecord(sale.postedAt, sale.partyName, sale.party.name),
        eventName: sale.event?.name ?? null,
        dueOn,
        outstanding: toDb(figure.outstanding),
        daysOverdue,
        bucket: bucketOf(daysOverdue),
        lastFollowUp: note ? { promisedOn: toDay(note.promisedOn), assignee: note.assignee, createdAt: note.createdAt } : null,
      },
    ];
  });
  rows.sort((a, b) => b.daysOverdue - a.daysOverdue || a.dueOn.localeCompare(b.dueOn) || a.saleId.localeCompare(b.saleId));
  return rows;
}

const sumOf = (rows: ReceivableRow[]) => toDb(sumMoney(rows.map((r) => new Decimal(r.outstanding))));

/**
 * `totals` และ `total` นับทุกกลุ่มของผู้ถูกกรอง (ตาม bidderId) แม้เลือกดูเฉพาะบางกลุ่ม
 * เพื่อให้หน้าจอแสดงยอดของทุกกลุ่มคู่กับรายการที่กรอง
 */
export async function list(
  tx: Tx,
  actor: Actor,
  f: { bidderId?: string; bucket?: AgingBucket; today?: string } = {},
): Promise<{ rows: ReceivableRow[]; totals: Totals; total: string }> {
  const all = await collect(tx, actor, f);
  const totals = Object.fromEntries(
    AGING_BUCKETS.map((bucket) => [bucket, sumOf(all.filter((r) => r.bucket === bucket))]),
  ) as Totals;
  return { rows: f.bucket ? all.filter((r) => r.bucket === f.bucket) : all, totals, total: sumOf(all) };
}

/** ลูกหนี้คงเหลือรายบุคคล */
export async function byBidder(tx: Tx, actor: Actor, bidderId: string): Promise<{ rows: ReceivableRow[]; total: string }> {
  const rows = await collect(tx, actor, { bidderId });
  return { rows, total: sumOf(rows) };
}

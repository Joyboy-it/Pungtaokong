import Decimal from "decimal.js";
import type { Tx } from "@/lib/db";
import { sumMoney, toDb } from "@/lib/money";
import { bangkokDate } from "@/lib/time";
import { approval, canView } from "@/modules/approval";
import type { Actor } from "@/modules/identity";
import { nameOnRecord } from "@/modules/parties";
import { clean } from "./access";
import { figuresOf } from "./balance";
import { dayDiff, parseDay, toDay } from "./days";
import { AGING_BUCKETS, SALE } from "./types";
import type { AgingBucket, FollowUpFilter, ReceivableRow, SaleKind } from "./types";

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
type Counts = Record<AgingBucket, number>;

/**
 * ลูกหนี้ค้าง = ยอดขายที่ Post แล้ว ไม่ถูกกลับรายการ และยอดค้างมากกว่าศูนย์ (รวมยอดขายยกมา)
 * ยอดค้างมาจาก `figuresOf` ที่เดียวกับ `sales.outstanding`
 */
async function collect(tx: Tx, actor: Actor, f: { bidderId?: string; today?: string }) {
  const today = f.today === undefined ? bangkokDate(new Date()) : parseDay(f.today);
  const sales = await tx.auctionSale.findMany({
    where: { postedAt: { not: null }, ...(f.bidderId ? { partyId: f.bidderId } : {}) },
    include: { party: { select: { code: true, name: true } } },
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
        bidderCode: sale.party.code,
        bidderName: nameOnRecord(sale.postedAt, sale.partyName, sale.party.name),
        heldOn: toDay(sale.heldOn),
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
  f: { bidderId?: string; bucket?: AgingBucket; q?: string; followUp?: FollowUpFilter; today?: string } = {},
): Promise<{
  rows: ReceivableRow[];
  totals: Totals;
  total: string;
  counts: Counts;
  totalCount: number;
  followedCount: number;
  bidderCount: number;
}> {
  const all = await collect(tx, actor, f);
  const totals = Object.fromEntries(
    AGING_BUCKETS.map((bucket) => [bucket, sumOf(all.filter((r) => r.bucket === bucket))]),
  ) as Totals;
  const counts = Object.fromEntries(
    AGING_BUCKETS.map((bucket) => [bucket, all.filter((r) => r.bucket === bucket).length]),
  ) as Counts;
  const needle = clean(f.q)?.toLowerCase() ?? null;
  const rows = all.filter((row) => {
    if (f.bucket && row.bucket !== f.bucket) return false;
    if (f.followUp === "followed" && !row.lastFollowUp) return false;
    if (f.followUp === "none" && row.lastFollowUp) return false;
    if (needle) {
      const hit =
        row.bidderName.toLowerCase().includes(needle) ||
        row.bidderCode.toLowerCase().includes(needle) ||
        (row.docNumber ?? "").toLowerCase().includes(needle) ||
        (row.lastFollowUp?.assignee ?? "").toLowerCase().includes(needle);
      if (!hit) return false;
    }
    return true;
  });
  return {
    rows,
    totals,
    total: sumOf(all),
    counts,
    totalCount: all.length,
    followedCount: all.filter((r) => r.lastFollowUp !== null).length,
    bidderCount: new Set(all.map((r) => r.bidderId)).size,
  };
}

/** ลูกหนี้คงเหลือรายบุคคล */
export async function byBidder(tx: Tx, actor: Actor, bidderId: string): Promise<{ rows: ReceivableRow[]; total: string }> {
  const rows = await collect(tx, actor, { bidderId });
  return { rows, total: sumOf(rows) };
}

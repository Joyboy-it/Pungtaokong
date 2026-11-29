import type { Tx } from "@/lib/db";
import { approval, canView } from "@/modules/approval";
import type { CaseSummary, Status } from "@/modules/approval";
import { record } from "@/modules/audit";
import { displayNames } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { nameOnRecord } from "@/modules/parties";
import { reversals } from "@/modules/reversals";
import { treasury } from "@/modules/treasury";
import { assertMaker, canSeeAuction } from "./access";
import { activeClearingOf, reversalState } from "./balance";
import { parsePastOrToday, toDate, toDay } from "./days";
import { AuctionError } from "./errors";
import { CLEARING, PAYMENT, UNKNOWN_NAME } from "./types";
import type { ChequeRow, ClearingAction, ClearingDetail } from "./types";

const DONATION = "donation";

type DbClearing = NonNullable<Awaited<ReturnType<typeof loadClearing>>>;

async function loadClearing(tx: Tx, id: string) {
  return tx.chequeClearing.findUnique({ where: { id }, include: { cheque: true } });
}

const viewCheck = (actor: Actor, row: Pick<DbClearing, "makerId">, state: Pick<CaseSummary, "status" | "round">) =>
  canView(actor, { makerId: row.makerId, status: state.status, round: state.round });

/** โหลดรายการที่ผู้เรียกมีสิทธิ์เห็น ไม่งั้น NOT_FOUND (ไม่บอกว่ามีอยู่) */
async function access(tx: Tx, actor: Actor, id: string): Promise<{ row: DbClearing; state: CaseSummary }> {
  const row = await loadClearing(tx, id);
  const state = row ? (await approval.statusOfMany(tx, CLEARING, [id])).get(id) : undefined;
  if (!row || !state || !viewCheck(actor, row, state)) throw new AuctionError("NOT_FOUND", `Cheque clearing ${id} not found`);
  return { row, state };
}

/** บัญชีที่เช็คเข้า: ต้องเป็นบัญชีธนาคารที่เปิดใช้และมียอดยกมาไม่หลังวันเรียกเก็บ */
async function checkAccount(tx: Tx, accountId: string, clearedOn: string) {
  const account = await treasury.getFinancialAccount(tx, accountId);
  if (!account || !account.active || account.type !== "bank") {
    throw new AuctionError("ACCOUNT_INVALID", "Choose an active bank account");
  }
  if (!account.openingAsOf || clearedOn < account.openingAsOf) {
    throw new AuctionError("CLEARED_BEFORE_OPENING", "The clearing date is before the account's opening balance (or it has none)");
  }
  return account;
}

/** รับชำระหรือบริจาคที่เป็นต้นทางของเช็คต้องยังใช้งานอยู่ */
async function assertSourceActive(tx: Tx, sourceType: string, sourceId: string): Promise<void> {
  const state = await reversalState(tx, sourceType, sourceId);
  if (state === "reversed") throw new AuctionError("INVALID", "The source of this cheque has been reversed");
  if (state === "pending") throw new AuctionError("REVERSAL_PENDING", "A reversal of the source is awaiting approval");
}

async function receivedOnOf(tx: Tx, sourceType: string, sourceId: string): Promise<string> {
  if (sourceType === DONATION) {
    const donation = await tx.donation.findUnique({ where: { id: sourceId }, select: { receivedOn: true } });
    if (!donation?.receivedOn) throw new AuctionError("NOT_FOUND", `Donation ${sourceId} not found`);
    return toDay(donation.receivedOn) as string;
  }
  const payment = await tx.auctionPayment.findUnique({ where: { id: sourceId }, select: { paidOn: true } });
  if (!payment?.paidOn) throw new AuctionError("NOT_FOUND", `Payment ${sourceId} not found`);
  return toDay(payment.paidOn) as string;
}

export async function listPending(tx: Tx, actor: Actor): Promise<ChequeRow[]> {
  if (!canSeeAuction(actor)) throw new AuctionError("FORBIDDEN", "You may not view cheques");
  const cheques = await tx.cheque.findMany({ orderBy: [{ chequeDate: "asc" }, { createdAt: "asc" }] });
  if (cheques.length === 0) return [];

  const paymentIds = cheques.filter((c) => c.sourceType === PAYMENT).map((c) => c.sourceId);
  const donationIds = cheques.filter((c) => c.sourceType === DONATION).map((c) => c.sourceId);
  const [payments, donations, paymentReversals, donationReversals, clearings] = await Promise.all([
    tx.auctionPayment.findMany({
      where: { id: { in: paymentIds } },
      select: { id: true, docNumber: true, saleId: true, sale: { select: { postedAt: true, partyName: true, party: { select: { name: true } } } } },
    }),
    tx.donation.findMany({
      where: { id: { in: donationIds } },
      select: { id: true, docNumber: true, postedAt: true, partyName: true, party: { select: { name: true } } },
    }),
    tx.reversal.findMany({
      where: { sourceType: PAYMENT, sourceId: { in: paymentIds }, postedAt: { not: null } },
      select: { sourceId: true },
    }),
    tx.reversal.findMany({
      where: { sourceType: DONATION, sourceId: { in: donationIds }, postedAt: { not: null } },
      select: { sourceId: true },
    }),
    tx.chequeClearing.findMany({
      where: { chequeId: { in: cheques.map((c) => c.id) }, postedAt: { not: null } },
      select: { id: true, chequeId: true },
    }),
  ]);
  const clearingReversals = await tx.reversal.findMany({
    where: { sourceType: CLEARING, sourceId: { in: clearings.map((c) => c.id) }, postedAt: { not: null } },
    select: { sourceId: true },
  });
  const reversedPayments = new Set([...paymentReversals, ...donationReversals].map((r) => r.sourceId));
  const reversedClearings = new Set(clearingReversals.map((r) => r.sourceId));
  const cleared = new Set(clearings.filter((c) => !reversedClearings.has(c.id)).map((c) => c.chequeId));
  const paymentById = new Map(payments.map((p) => [p.id, p]));
  const donationById = new Map(donations.map((d) => [d.id, d]));

  return cheques.flatMap((cheque) => {
    if (cleared.has(cheque.id) || reversedPayments.has(cheque.sourceId)) return [];
    if (cheque.sourceType === DONATION) {
      const donation = donationById.get(cheque.sourceId);
      if (!donation) return [];
      return [
        {
          id: cheque.id,
          chequeNo: cheque.chequeNo,
          bank: cheque.bank,
          chequeDate: toDay(cheque.chequeDate) as string,
          amount: cheque.amount.toFixed(2),
          paymentId: donation.id,
          paymentDocNumber: donation.docNumber,
          saleId: donation.id,
          bidderName: nameOnRecord(donation.postedAt, donation.partyName, donation.party?.name ?? "ไม่ระบุชื่อ"),
          sourceHref: `/app/auction/donations/${donation.id}`,
        },
      ];
    }
    const payment = paymentById.get(cheque.sourceId);
    if (!payment) return [];
    return [
      {
        id: cheque.id,
        chequeNo: cheque.chequeNo,
        bank: cheque.bank,
        chequeDate: toDay(cheque.chequeDate) as string,
        amount: cheque.amount.toFixed(2),
        paymentId: payment.id,
        paymentDocNumber: payment.docNumber,
        saleId: payment.saleId,
        bidderName: nameOnRecord(payment.sale.postedAt, payment.sale.partyName, payment.sale.party.name),
        sourceHref: `/app/auction/payments/${payment.id}`,
      },
    ];
  });
}

export async function createClearing(
  tx: Tx,
  by: Actor,
  i: { chequeId: string; financialAccountId: string; clearedOn: string },
): Promise<{ id: string }> {
  assertMaker(by, "record a cheque clearing");
  const cheque = await tx.cheque.findUnique({ where: { id: i.chequeId } });
  if (!cheque) throw new AuctionError("NOT_FOUND", `Cheque ${i.chequeId} not found`);
  const receivedOn = await receivedOnOf(tx, cheque.sourceType, cheque.sourceId);

  const clearedOn = parsePastOrToday(i.clearedOn ?? "");
  if (clearedOn < receivedOn) {
    throw new AuctionError("DATE_ORDER", "The clearing date cannot be before the date the cheque was received");
  }
  await checkAccount(tx, i.financialAccountId, clearedOn);
  if ((await activeClearingOf(tx, cheque.id)) !== null) {
    throw new AuctionError("ALREADY_CLEARED", "This cheque has already been cleared");
  }
  await assertSourceActive(tx, cheque.sourceType, cheque.sourceId);

  const created = await tx.chequeClearing.create({
    data: { chequeId: cheque.id, financialAccountId: i.financialAccountId, clearedOn: toDate(clearedOn), makerId: by.id },
    select: { id: true },
  });
  const { caseId } = await approval.open(tx, {
    recordType: CLEARING,
    recordId: created.id,
    path: "A",
    amount: "0.00",
    makerId: by.id,
  });
  await record(tx, {
    actorId: by.id,
    entityType: CLEARING,
    entityId: created.id,
    action: "create",
    after: { chequeId: cheque.id, financialAccountId: i.financialAccountId, clearedOn, amount: cheque.amount.toFixed(2) },
    approvalCaseId: caseId,
  });
  return created;
}

/**
 * ลงสมุดรายวัน: เดบิตธนาคาร เครดิตเช็ครอเรียกเก็บ
 * ล็อกแถวเช็คก่อน เพื่อให้เรียกเก็บสองรายการพร้อมกันผ่านทั้งคู่ไม่ได้
 */
async function postClearing(tx: Tx, by: Actor, row: DbClearing, caseId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM cheques WHERE id = ${row.chequeId}::uuid FOR UPDATE`;
  if ((await activeClearingOf(tx, row.chequeId)) !== null) {
    throw new AuctionError("ALREADY_CLEARED", "This cheque has already been cleared");
  }
  await assertSourceActive(tx, row.cheque.sourceType, row.cheque.sourceId);
  const clearedOn = toDay(row.clearedOn) as string;
  const account = await checkAccount(tx, row.financialAccountId, clearedOn);

  const amount = row.cheque.amount.toFixed(2);
  const { entryId } = await ledger.postEntry(
    tx,
    {
      sourceType: CLEARING,
      sourceId: row.id,
      occurredOn: clearedOn,
      memo: `เช็คเลขที่ ${row.cheque.chequeNo}`,
      lines: [
        { accountKey: account.ledgerKey, debit: amount, financialAccountId: account.id },
        { accountKey: "CHEQUE_PENDING", credit: amount },
      ],
    },
    by.id,
  );
  await tx.chequeClearing.update({ where: { id: row.id }, data: { journalEntryId: entryId, postedAt: new Date() } });
  await record(tx, {
    actorId: by.id,
    entityType: CLEARING,
    entityId: row.id,
    action: "post",
    after: { journalEntryId: entryId, amount, clearedOn },
    approvalCaseId: caseId,
  });
}

async function run(
  tx: Tx,
  actor: Actor,
  id: string,
  action: ClearingAction,
  i: { reason?: string },
): Promise<{ status: Status }> {
  const { row, state } = await access(tx, actor, id);
  if (action === "submit" && row.makerId !== actor.id) {
    throw new AuctionError("FORBIDDEN", "Only the owner may submit this cheque clearing");
  }
  const result = await approval.act(tx, { caseId: state.caseId, action, actor, reason: i.reason });
  if (action === "submit") {
    await record(tx, { actorId: actor.id, entityType: CLEARING, entityId: id, action: "submit", approvalCaseId: state.caseId });
  }
  if (action === "review" && result.status === "posted") await postClearing(tx, actor, row, state.caseId);
  return { status: result.status };
}

/** ทุกคำสั่งทำใน SAVEPOINT: ถ้าลงบัญชีไม่ได้ สถานะการอนุมัติย้อนกลับทั้งหมด */
export async function act(
  tx: Tx,
  actor: Actor,
  id: string,
  action: ClearingAction,
  i: { reason?: string } = {},
): Promise<{ status: Status }> {
  await tx.$executeRaw`SAVEPOINT auction_clearing_act`;
  try {
    const result = await run(tx, actor, id, action, i);
    await tx.$executeRaw`RELEASE SAVEPOINT auction_clearing_act`;
    return result;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT auction_clearing_act`;
    throw error;
  }
}

export async function getClearing(tx: Tx, actor: Actor, id: string): Promise<ClearingDetail> {
  const { row, state } = await access(tx, actor, id);
  const [history, reversalRows] = await Promise.all([
    approval.historyOf(tx, CLEARING, id),
    reversals.list(tx, { sourceType: CLEARING, sourceId: id }),
  ]);
  const names = await displayNames(tx, [row.makerId, ...history.map((h) => h.actorId)]);
  const latestReversal = reversalRows.at(-1);
  return {
    id: row.id,
    chequeId: row.chequeId,
    chequeNo: row.cheque.chequeNo,
    bank: row.cheque.bank,
    amount: row.cheque.amount.toFixed(2),
    paymentId: row.cheque.sourceId,
    financialAccountId: row.financialAccountId,
    clearedOn: toDay(row.clearedOn) as string,
    makerId: row.makerId,
    makerName: names.get(row.makerId) ?? UNKNOWN_NAME,
    status: state.status,
    round: state.round,
    journalEntryId: row.journalEntryId,
    createdAt: row.createdAt,
    postedAt: row.postedAt,
    history: history.map((h) => ({
      round: h.round,
      action: h.action,
      actorId: h.actorId,
      actorName: names.get(h.actorId) ?? UNKNOWN_NAME,
      reason: h.reason,
      at: h.at,
    })),
    reversed: reversalRows.some((r) => r.postedAt !== null),
    reversal: latestReversal
      ? {
          id: latestReversal.id,
          status: latestReversal.status,
          reason: latestReversal.reason,
          docNumber: latestReversal.docNumber,
        }
      : null,
  };
}

/** เช็คเด้งหลังเรียกเก็บ: กลับรายการการเรียกเก็บก่อน แล้วค่อยกลับรายการรับเช็ค */
export async function requestReversal(tx: Tx, by: Actor, id: string, reason: string): Promise<{ reversalId: string }> {
  const { row, state } = await access(tx, by, id);
  if (state.status !== "posted" || !row.journalEntryId) {
    throw new AuctionError("NOT_POSTED", "Only a posted cheque clearing can be reversed");
  }
  const { id: reversalId } = await reversals.request(tx, by, {
    sourceType: CLEARING,
    sourceId: id,
    entryId: row.journalEntryId,
    amount: row.cheque.amount.toFixed(2),
    reason,
  });
  return { reversalId };
}

import Decimal from "decimal.js";
import { Archive, ArrowLeftRight, Banknote, ChevronDown, ChevronRight, Info, Landmark, Wallet } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { sumMoney, toDb } from "@/lib/money";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import type { FinancialAccountRow } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../guard";
import { PageHead } from "../PageHead";
import { money, thaiDay } from "../format";
import { AccountForm } from "./AccountForm";
import { DeactivateButton } from "./DeactivateButton";
import { OpeningPopup } from "./OpeningPopup";
import { accountTypeLabel, openingTotal } from "./labels";
import styles from "./treasury-overview.module.css";

function sumBalances(rows: FinancialAccountRow[]): Decimal {
  return sumMoney(rows.map((row) => new Decimal(row.balance ?? "0.00")));
}

export default async function TreasuryPage() {
  const actor = await requirePageActor();
  const manage = can(actor, "treasury.manage");
  if (!manage && !can(actor, "report.view") && !can(actor, "record.create")) {
    return (
      <>
        <PageHead backHref="/app" title="บัญชีเงิน" description="ภาพรวมเงินสด บัญชีธนาคาร และยอดยกมาของมูลนิธิ" />
        <Banner tone="error">
          คุณไม่มีสิทธิ์ดูหน้านี้ หน้านี้สำหรับผู้บันทึก ผู้ตรวจสอบ ผู้อนุมัติ และผู้ดูแลการเงิน หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ
        </Banner>
      </>
    );
  }

  const { accounts, openings, transfers } = await withTransaction(async (tx) => ({
    accounts: await treasury.listFinancialAccounts(tx, actor),
    openings: await treasury.openingBalances.list(tx, actor),
    transfers: await treasury.transfers.list(tx, actor),
  }));

  const showBalances = can(actor, "report.view");
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const liveAccounts = accounts.filter((account) => account.active);
  const closedAccounts = accounts.filter((account) => !account.active);
  const cash = liveAccounts.filter((account) => account.type === "cash");
  const banks = liveAccounts.filter((account) => account.type === "bank");

  const cashTotal = showBalances ? sumBalances(cash) : new Decimal(0);
  const bankTotal = showBalances ? sumBalances(banks) : new Decimal(0);
  const grandTotal = cashTotal.plus(bankTotal);
  const showRatio = showBalances && grandTotal.gt(0) && cashTotal.gte(0) && bankTotal.gte(0);
  const cashPct = showRatio ? Math.round(cashTotal.div(grandTotal).mul(100).toNumber()) : 0;
  const bankPct = showRatio ? 100 - cashPct : 0;

  const pendingOpenings = openings.filter(
    (item) => item.status === "draft" || item.status === "pending_review" || item.status === "pending_approval" || item.status === "approved",
  ).length;

  const groups: {
    key: "cash" | "bank";
    title: string;
    rows: FinancialAccountRow[];
    subtotal: Decimal;
  }[] = [
    { key: "cash", title: "เงินสด", rows: cash, subtotal: cashTotal },
    { key: "bank", title: "บัญชีธนาคาร", rows: banks, subtotal: bankTotal },
  ];

  return (
    <div className={styles.page}>
      <PageHead
        backHref="/app"
        title="บัญชีเงิน"
        description="ภาพรวมเงินสด บัญชีธนาคาร และยอดยกมาของมูลนิธิ"
        action={
          <div className={styles.headActions}>
            {can(actor, "record.create") ? (
              <Link href="/app/treasury/transfers/new" className={styles.transferBtn}>
                <ArrowLeftRight size={17} strokeWidth={2} aria-hidden="true" />
                <span>โอนเงินระหว่างบัญชี</span>
              </Link>
            ) : null}
            <OpeningPopup canCreate={can(actor, "record.create")} count={openings.length} pendingCount={pendingOpenings}>
              {openings.length === 0 ? (
                <p className={styles.openingEmpty}>ยังไม่มีรายการยอดยกมา</p>
              ) : (
                <ul className={styles.openingList}>
                  {openings.map((opening) => (
                    <li key={opening.id}>
                      <Link href={`/app/treasury/opening/${opening.id}`} className={styles.openingRow}>
                        <span className={styles.openingMain}>
                          <span className={styles.openingTitle}>{accountNames.get(opening.financialAccountId) ?? "บัญชีเงิน"}</span>
                          <span className={styles.openingDate}>
                            {opening.asOf ? `ยอดยกมา ณ ${thaiDay(opening.asOf)}` : "ยังไม่ได้ระบุวันที่"}
                          </span>
                        </span>
                        <span className={styles.openingRight}>
                          <StatusBadge status={opening.status} round={opening.round} postedWord="บันทึกแล้ว" />
                          {opening.lines.length > 0 ? (
                            <span className={styles.openingAmount}>{`${money(openingTotal(opening.lines))} บาท`}</span>
                          ) : null}
                          <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </OpeningPopup>
            {manage ? <AccountForm /> : null}
          </div>
        }
      />

      {/* สรุปยอดเงินคงเหลือ (หรือสรุปจำนวนบัญชีสำหรับสิทธิ์ที่ไม่เห็นยอด) */}
      {showBalances ? (
        <section className={styles.summaryGrid} aria-label="สรุปยอดเงินคงเหลือ">
          <div className={styles.heroCard}>
            <div className={styles.heroTop}>
              <span className={styles.heroLabel}>
                <Wallet size={18} strokeWidth={2} aria-hidden="true" />
                ยอดเงินคงเหลือรวมทั้งหมด
              </span>
              <span className={styles.heroChip}>{`${liveAccounts.length} บัญชีที่ใช้งาน`}</span>
            </div>
            <p className={styles.heroAmount}>
              {money(toDb(grandTotal))}
              <span className={styles.heroUnit}>บาท</span>
            </p>
            {showRatio ? (
              <div className={styles.ratioWrap}>
                <div className={styles.ratioBar} aria-hidden="true">
                  {cashPct > 0 ? <span className={styles.ratioCash} style={{ width: `${cashPct}%` }} /> : null}
                  {bankPct > 0 ? <span className={styles.ratioBank} style={{ width: `${bankPct}%` }} /> : null}
                </div>
                <div className={styles.ratioLegend}>
                  <span className={styles.legendItem}>
                    <span className={styles.dotCash} aria-hidden="true" />
                    {`เงินสด ${cashPct}%`}
                  </span>
                  <span className={styles.legendItem}>
                    <span className={styles.dotBank} aria-hidden="true" />
                    {`ธนาคาร ${bankPct}%`}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          <div className={styles.statCard}>
            <div className={styles.statHead}>
              <span className={styles.statIconCash} aria-hidden="true">
                <Banknote size={21} strokeWidth={2} />
              </span>
              <span className={styles.statCount}>{`${cash.length} บัญชี`}</span>
            </div>
            <div className={styles.statBody}>
              <span className={styles.statLabel}>เงินสดรวม</span>
              <p className={styles.statValue}>
                {money(toDb(cashTotal))}
                <span className={styles.statUnit}>บาท</span>
              </p>
            </div>
          </div>

          <div className={styles.statCard}>
            <div className={styles.statHead}>
              <span className={styles.statIconBank} aria-hidden="true">
                <Landmark size={21} strokeWidth={2} />
              </span>
              <span className={styles.statCount}>{`${banks.length} บัญชี`}</span>
            </div>
            <div className={styles.statBody}>
              <span className={styles.statLabel}>เงินฝากธนาคารรวม</span>
              <p className={styles.statValue}>
                {money(toDb(bankTotal))}
                <span className={styles.statUnit}>บาท</span>
              </p>
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className={styles.summaryGrid} aria-label="สรุปจำนวนบัญชีเงิน">
            <div className={styles.statCard}>
              <div className={styles.statHead}>
                <span className={styles.statIconTotal} aria-hidden="true">
                  <Wallet size={21} strokeWidth={2} />
                </span>
                <span className={styles.statCount}>ใช้งานอยู่</span>
              </div>
              <div className={styles.statBody}>
                <span className={styles.statLabel}>บัญชีเงินทั้งหมด</span>
                <p className={styles.statValue}>
                  {liveAccounts.length}
                  <span className={styles.statUnit}>บัญชี</span>
                </p>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statHead}>
                <span className={styles.statIconCash} aria-hidden="true">
                  <Banknote size={21} strokeWidth={2} />
                </span>
              </div>
              <div className={styles.statBody}>
                <span className={styles.statLabel}>บัญชีเงินสด</span>
                <p className={styles.statValue}>
                  {cash.length}
                  <span className={styles.statUnit}>บัญชี</span>
                </p>
              </div>
            </div>

            <div className={styles.statCard}>
              <div className={styles.statHead}>
                <span className={styles.statIconBank} aria-hidden="true">
                  <Landmark size={21} strokeWidth={2} />
                </span>
              </div>
              <div className={styles.statBody}>
                <span className={styles.statLabel}>บัญชีธนาคาร</span>
                <p className={styles.statValue}>
                  {banks.length}
                  <span className={styles.statUnit}>บัญชี</span>
                </p>
              </div>
            </div>
          </section>
          <p className={styles.noBalanceNote}>
            <Info size={16} strokeWidth={2} aria-hidden="true" />
            <span>สิทธิ์ของคุณดูได้เฉพาะรายชื่อบัญชีและบันทึกยอดยกมา ไม่แสดงยอดเงินคงเหลือ</span>
          </p>
        </>
      )}

      {/* รายการบัญชีเงิน แยกหมวดเงินสดและบัญชีธนาคาร */}
      <section className={styles.sections} aria-label="บัญชีเงิน">
        {liveAccounts.length === 0 ? (
          <div className={styles.emptyCard}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <Wallet size={26} strokeWidth={1.8} />
            </span>
            <p className={styles.emptyTitle}>ยังไม่มีบัญชีเงินที่ใช้งาน</p>
            <p className={styles.emptyDesc}>
              {manage ? "กดปุ่ม เพิ่มบัญชีเงิน ด้านบนเพื่อสร้างบัญชีเงินสดหรือบัญชีธนาคารแรก" : "ติดต่อผู้ดูแลการเงินเพื่อเพิ่มบัญชีเงิน"}
            </p>
          </div>
        ) : (
          groups.map((group) =>
            group.rows.length === 0 ? null : (
              <div key={group.key} className={styles.sectionBlock}>
                <div className={styles.sectionBar}>
                  <div className={styles.sectionTitleGroup}>
                    <span className={group.key === "cash" ? styles.sectionIconCash : styles.sectionIconBank} aria-hidden="true">
                      {group.key === "cash" ? <Banknote size={18} strokeWidth={2} /> : <Landmark size={18} strokeWidth={2} />}
                    </span>
                    <h2 className={styles.sectionTitle}>{group.title}</h2>
                    <span className={styles.sectionPill}>{group.rows.length}</span>
                  </div>
                  {showBalances ? <span className={styles.sectionSubtotal}>{`${money(toDb(group.subtotal))} บาท`}</span> : null}
                </div>

                <ul className={styles.cardGrid}>
                  {group.rows.map((account) => {
                    const isBank = account.type === "bank";
                    const bal = account.balance !== null ? new Decimal(account.balance) : null;
                    return (
                      <li
                        key={account.id}
                        className={`${styles.accountCard} ${isBank ? styles.cardBank : styles.cardCash}`}
                      >
                        <div className={styles.cardTop}>
                          <div className={styles.cardIdentity}>
                            <span className={isBank ? styles.cardBadgeIconBank : styles.cardBadgeIconCash} aria-hidden="true">
                              {isBank ? <Landmark size={20} strokeWidth={2} /> : <Banknote size={20} strokeWidth={2} />}
                            </span>
                            <div className={styles.cardMeta}>
                              <span className={styles.kickerRow}>
                                <span className={styles.kicker}>{accountTypeLabel(account.type)}</span>
                                <span className={styles.activeDot}>ใช้งาน</span>
                              </span>
                              <span className={styles.accountName}>{account.name}</span>
                              {account.bankName || account.accountNumber ? (
                                <span className={styles.bankMeta}>
                                  {account.bankName ? <span>{account.bankName}</span> : null}
                                  {account.accountNumber ? <span className={styles.accountNumber}>{account.accountNumber}</span> : null}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {account.balance !== null ? (
                          <div className={styles.balanceBox}>
                            <span className={styles.balanceLabel}>ยอดคงเหลือ</span>
                            <span
                              className={[
                                styles.balanceValue,
                                bal?.isZero() ? styles.balanceZero : bal?.isNegative() ? styles.balanceNegative : null,
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {money(account.balance)}
                              <span className={styles.balanceUnit}>บาท</span>
                            </span>
                          </div>
                        ) : null}

                        {manage ? (
                          <div className={styles.cardFoot}>
                            <DeactivateButton id={account.id} name={account.name} />
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ),
          )
        )}

        {transfers.length > 0 ? (
          <div className={styles.sectionBlock}>
            <div className={styles.sectionBar}>
              <div className={styles.sectionTitleGroup}>
                <span className={styles.sectionIconTransfer} aria-hidden="true">
                  <ArrowLeftRight size={18} strokeWidth={2} />
                </span>
                <h2 className={styles.sectionTitle}>รายการโอนเงินระหว่างบัญชี</h2>
                <span className={styles.sectionPill}>{transfers.length}</span>
              </div>
            </div>

            <ul className={styles.transferList}>
              {transfers.slice(0, 10).map((transfer) => {
                const fromName = accountNames.get(transfer.fromAccountId) ?? "บัญชีต้นทาง";
                const toName = accountNames.get(transfer.toAccountId) ?? "บัญชีปลายทาง";
                return (
                  <li key={transfer.id}>
                    <Link href={`/app/treasury/transfers/${transfer.id}`} className={styles.transferRow}>
                      <span className={styles.transferMain}>
                        <span className={styles.transferRoute}>{`${fromName} → ${toName}`}</span>
                        <span className={styles.transferMeta}>
                          {[
                            transfer.docNumber,
                            transfer.transferredOn ? thaiDay(transfer.transferredOn) : "ยังไม่ได้ระบุวันที่",
                            transfer.note,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span className={styles.transferRight}>
                        <StatusBadge status={transfer.status} round={transfer.round} postedWord="โอนแล้ว" />
                        {transfer.amount ? <span className={styles.transferAmount}>{`${money(transfer.amount)} บาท`}</span> : null}
                        <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {closedAccounts.length === 0 ? null : (
          <details className={styles.closed}>
            <summary className={styles.closedSummary}>
              <span className={styles.closedLeft}>
                <Archive size={17} strokeWidth={2} aria-hidden="true" />
                <span>{`บัญชีที่ปิดใช้งาน (${closedAccounts.length} รายการ)`}</span>
              </span>
              <ChevronDown size={18} strokeWidth={2} className={styles.closedChevron} aria-hidden="true" />
            </summary>
            <ul className={styles.closedList}>
              {closedAccounts.map((account) => (
                <li key={account.id} className={styles.closedRow}>
                  <span className={styles.closedInfo}>
                    <span className={styles.kicker}>{accountTypeLabel(account.type)}</span>
                    <span className={styles.closedName}>{account.name}</span>
                    {account.bankName || account.accountNumber ? (
                      <span className={styles.bankMeta}>
                        {[account.bankName, account.accountNumber].filter(Boolean).join(" · ")}
                      </span>
                    ) : null}
                  </span>
                  <span className={styles.closedBadge}>ปิดใช้งาน</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}

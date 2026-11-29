import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { ListRow } from "@/ui/ListRow";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../guard";
import { PageHead } from "../PageHead";
import { money, thaiDay } from "../format";
import { AccountForm } from "./AccountForm";
import { OpeningPopup } from "./OpeningPopup";
import { DeactivateButton } from "./DeactivateButton";
import { accountTypeLabel, openingTotal } from "./labels";
import styles from "./treasury.module.css";

export default async function TreasuryPage() {
  const actor = await requirePageActor();
  const manage = can(actor, "treasury.manage");
  if (!manage && !can(actor, "report.view") && !can(actor, "record.create")) {
    return (
      <>
        <PageHead backHref="/app" title="บัญชีเงิน" description="ดูยอดเงินสด บัญชีธนาคาร และรายการยกยอด" />
        <Banner tone="error">
          คุณไม่มีสิทธิ์ดูหน้านี้ หน้านี้สำหรับผู้บันทึก ผู้ตรวจสอบ ผู้อนุมัติ และผู้ดูแลการเงิน หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ
        </Banner>
      </>
    );
  }

  const { accounts, openings } = await withTransaction(async (tx) => ({
    accounts: await treasury.listFinancialAccounts(tx, actor),
    openings: await treasury.openingBalances.list(tx, actor),
  }));
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const liveAccounts = accounts.filter((account) => account.active);
  const closedAccounts = accounts.filter((account) => !account.active);
  const cash = liveAccounts.filter((account) => account.type === "cash");
  const banks = liveAccounts.filter((account) => account.type === "bank");

  return (
    <>
      <PageHead backHref="/app" title="บัญชีเงิน" description="ดูยอดเงินสด บัญชีธนาคาร และรายการยกยอด" />
      <div className={styles.tabActions}>
        <OpeningPopup canCreate={can(actor, "record.create")}>
          {openings.length === 0 ? <p className={styles.empty}>ยังไม่มีรายการยอดยกมา</p> : null}
          <div className={styles.stack}>
            {openings.map((opening) => (
              <ListRow
                key={opening.id}
                href={`/app/treasury/opening/${opening.id}`}
                title={accountNames.get(opening.financialAccountId) ?? "บัญชีเงิน"}
                subtitle={opening.asOf ? `ยอดยกมา ณ ${thaiDay(opening.asOf)}` : "ยังไม่ได้ระบุวันที่"}
                amount={opening.lines.length > 0 ? money(openingTotal(opening.lines)) : undefined}
                badge={<StatusBadge status={opening.status} round={opening.round} postedWord="บันทึกแล้ว" />}
              />
            ))}
          </div>
        </OpeningPopup>
        {manage ? <AccountForm /> : null}
      </div>

      <section className={styles.group} aria-label="บัญชีเงิน">
        {liveAccounts.length === 0 ? <p className={styles.empty}>ยังไม่มีบัญชีเงินที่ใช้งาน</p> : null}
        {[
          { key: "cash", title: "เงินสด", rows: cash },
          { key: "bank", title: "ธนาคาร", rows: banks },
        ].map((group) =>
          group.rows.length === 0 ? null : (
            <div key={group.key}>
              <h3 className={styles.kind}>{group.title}</h3>
              <ul className={styles.list}>
                {group.rows.map((account) => (
                  <li key={account.id} className={styles.row}>
                    <span className={styles.info}>
                      <span className={styles.kicker}>{accountTypeLabel(account.type)}</span>
                      <span className={styles.name}>{account.name}</span>
                      {account.bankName || account.accountNumber ? (
                        <span className={styles.detail}>{[account.bankName, account.accountNumber].filter(Boolean).join(" · ")}</span>
                      ) : null}
                    </span>
                    {account.balance !== null ? <span className={styles.balance}>{money(account.balance)} บาท</span> : null}
                    {manage ? <DeactivateButton id={account.id} name={account.name} /> : null}
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
        {closedAccounts.length === 0 ? null : (
          <details className={styles.closed}>
            <summary>บัญชีที่ปิดใช้งาน {closedAccounts.length} รายการ</summary>
            <ul className={styles.list}>
              {closedAccounts.map((account) => (
                <li key={account.id} className={styles.row}>
                  <span className={styles.info}>
                    <span className={styles.kicker}>{accountTypeLabel(account.type)}</span>
                    <span className={styles.name}>{account.name}</span>
                  </span>
                  <span className={styles.badge}>ปิดใช้งาน</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}

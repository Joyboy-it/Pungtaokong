import { FilePlus2 } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { ListRow } from "@/ui/ListRow";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../guard";
import { money, thaiDay } from "../format";
import { AccountForm } from "./AccountForm";
import { DeactivateButton } from "./DeactivateButton";
import { accountTypeLabel, openingTotal } from "./labels";
import { PurposeForm } from "./PurposeForm";
import styles from "./treasury.module.css";

export default async function TreasuryPage() {
  const actor = await requirePageActor();
  const manage = can(actor, "treasury.manage");
  if (!manage && !can(actor, "report.view") && !can(actor, "record.create")) {
    return (
      <>
        <h1>เงิน</h1>
        <Banner tone="error">
          คุณไม่มีสิทธิ์ดูหน้านี้ หน้านี้สำหรับผู้บันทึก ผู้ตรวจสอบ ผู้อนุมัติ และผู้ดูแลการเงิน หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ
        </Banner>
      </>
    );
  }

  const { accounts, purposes, openings } = await withTransaction(async (tx) => ({
    accounts: await treasury.listFinancialAccounts(tx, actor),
    purposes: await treasury.listPurposes(tx, actor),
    openings: await treasury.openingBalances.list(tx, actor),
  }));
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));

  return (
    <>
      <h1>เงิน</h1>

      <section className={styles.group}>
        <h2>บัญชีเงิน</h2>
        {accounts.length === 0 ? <p className={styles.empty}>ยังไม่มีบัญชีเงิน</p> : null}
        <ul className={styles.list}>
          {accounts.map((account) => (
            <li key={account.id} className={styles.row}>
              <span className={styles.info}>
                <span className={styles.name}>{account.name}</span>
                <span className={styles.detail}>
                  {[accountTypeLabel(account.type), account.bankName, account.accountNumber].filter(Boolean).join(" · ")}
                </span>
              </span>
              {account.balance !== null ? (
                <span className={styles.amount}>{money(account.balance)} บาท</span>
              ) : null}
              {account.active ? (
                manage ? <DeactivateButton kind="account" id={account.id} name={account.name} /> : null
              ) : (
                <span className={styles.badge}>ปิดใช้งาน</span>
              )}
            </li>
          ))}
        </ul>
        {manage ? <AccountForm /> : null}
      </section>

      <section className={styles.group}>
        <h2>วัตถุประสงค์ของเงิน</h2>
        {purposes.length === 0 ? <p className={styles.empty}>ยังไม่มีวัตถุประสงค์ของเงิน</p> : null}
        <ul className={styles.list}>
          {purposes.map((purpose) => (
            <li key={purpose.id} className={styles.row}>
              <span className={styles.info}>
                <span className={styles.name}>{purpose.name}</span>
                {purpose.description ? <span className={styles.detail}>{purpose.description}</span> : null}
                {purpose.balance !== null && purpose.committed !== null && purpose.available !== null ? (
                  <span className={styles.detail}>
                    ผูกพันแล้ว {money(purpose.committed)} บาท · ใช้ได้ {money(purpose.available)} บาท
                  </span>
                ) : null}
              </span>
              {purpose.balance !== null ? <span className={styles.amount}>{money(purpose.balance)} บาท</span> : null}
              {purpose.active ? (
                manage ? <DeactivateButton kind="purpose" id={purpose.id} name={purpose.name} /> : null
              ) : (
                <span className={styles.badge}>ปิดใช้งาน</span>
              )}
            </li>
          ))}
        </ul>
        {manage ? <PurposeForm /> : null}
      </section>

      <section className={styles.group}>
        <h2>ยอดยกมา</h2>
        {can(actor, "record.create") ? (
          <div className={styles.actions}>
            <LinkButton href="/app/treasury/opening/new" icon={FilePlus2}>
              บันทึกยอดยกมา
            </LinkButton>
          </div>
        ) : null}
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
      </section>
    </>
  );
}

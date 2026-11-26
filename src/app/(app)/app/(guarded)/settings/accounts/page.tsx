import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../guard";
import { AccountForm } from "./AccountForm";
import { AccountRow } from "./AccountRow";
import { ACCOUNT_TYPES } from "./labels";
import styles from "./accounts.module.css";

export default async function AccountsPage() {
  const actor = await requirePageActor();
  if (!can(actor, "chart.manage")) {
    return (
      <>
        <h1>ผังบัญชี</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์จัดการผังบัญชี ส่วนนี้สำหรับผู้ดูแลการเงิน หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const accounts = await withTransaction((tx) => ledger.listAccounts(tx));

  return (
    <>
      <h1>ผังบัญชี</h1>
      <AccountForm />
      {accounts.length === 0 ? <p className={styles.empty}>ยังไม่มีบัญชีในผังบัญชี เพิ่มบัญชีแรกได้จากแบบฟอร์มด้านบน</p> : null}
      {ACCOUNT_TYPES.map((type) => {
        const rows = accounts.filter((account) => account.type === type.value);
        if (rows.length === 0) return null;
        return (
          <section key={type.value} className={styles.group}>
            <h2>{type.label}</h2>
            <ul className={styles.list}>
              {rows.map((account) => (
                <AccountRow key={account.id} account={account} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

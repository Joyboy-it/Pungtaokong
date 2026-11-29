import type { Metadata } from "next";
import { Banner } from "@/ui/Banner";
import { InnerPage } from "../_components/InnerPage";
import { getConfig } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "บริจาค",
  description: "ช่องทางการบริจาคให้มูลนิธิ",
};

export default async function DonatePage() {
  const { donate } = await getConfig();
  const hasBank = donate.bankName !== "" || donate.accountName !== "" || donate.accountNo !== "";
  return (
    <InnerPage title="บริจาค" lead="ร่วมสนับสนุนโครงการของมูลนิธิผ่านการโอนเงิน">
      {donate.note ? <Banner tone="warning">{donate.note}</Banner> : null}
      {hasBank ? (
        <section className={styles.panel} aria-labelledby="donate-transfer">
          <h2 id="donate-transfer">โอนผ่านบัญชีธนาคาร</h2>
          <dl className={styles.dl}>
            {donate.bankName ? (
              <>
                <dt>ธนาคาร</dt>
                <dd>{donate.bankName}</dd>
              </>
            ) : null}
            {donate.accountName ? (
              <>
                <dt>ชื่อบัญชี</dt>
                <dd>{donate.accountName}</dd>
              </>
            ) : null}
            {donate.accountNo ? (
              <>
                <dt>เลขที่บัญชี</dt>
                <dd className={styles.num}>{donate.accountNo}</dd>
              </>
            ) : null}
          </dl>
        </section>
      ) : null}
      {donate.promptPay ? (
        <section className={styles.panel} aria-labelledby="donate-promptpay">
          <h2 id="donate-promptpay">พร้อมเพย์</h2>
          <dl className={styles.dl}>
            <dt>หมายเลขพร้อมเพย์</dt>
            <dd className={styles.num}>{donate.promptPay}</dd>
          </dl>
        </section>
      ) : null}
    </InnerPage>
  );
}
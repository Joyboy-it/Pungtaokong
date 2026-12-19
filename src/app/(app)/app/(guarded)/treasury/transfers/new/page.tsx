import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { PageHead } from "../../../PageHead";
import { TransferForm } from "../TransferForm";

export default async function NewTransferPage() {
  const actor = await requirePageActor();
  if (!can(actor, "record.create")) {
    return (
      <>
        <PageHead backHref="/app/treasury" title="โอนเงินระหว่างบัญชี" description="ย้ายเงินระหว่างบัญชีเงินของมูลนิธิโดยไม่นับเป็นรายรับหรือรายจ่าย" />
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกรายการโอนเงิน หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const accounts = await withTransaction((tx) => treasury.listFinancialAccounts(tx, actor, { activeOnly: true }));

  return (
    <>
      <PageHead
        backHref="/app/treasury"
        title="โอนเงินระหว่างบัญชี"
        description="ย้ายเงินระหว่างบัญชีเงินของมูลนิธิ ระบบจะตรวจยอดคงเหลือของบัญชีต้นทางและส่งให้ผู้ตรวจสอบยืนยัน"
      />
      {accounts.length < 2 ? (
        <Banner tone="warning">ต้องมีบัญชีเงินที่เปิดใช้งานอย่างน้อย 2 บัญชีจึงจะโอนเงินระหว่างบัญชีได้</Banner>
      ) : (
        <TransferForm
          accounts={accounts.map(({ id, name, type, bankName, accountNumber, balance }) => ({
            id,
            name,
            type,
            bankName,
            accountNumber,
            balance,
          }))}
        />
      )}
    </>
  );
}

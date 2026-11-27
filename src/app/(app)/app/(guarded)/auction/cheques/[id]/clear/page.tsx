import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { requireId } from "../../../access";
import { ClearingForm } from "./ClearingForm";

export default async function ClearChequePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const back = "/app/auction/cheques";

  if (!can(actor, "record.create")) {
    return (
      <>
        <BackLink href={back} />
        <h1>บันทึกว่าเช็คเรียกเก็บแล้ว</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกการเรียกเก็บเช็ค หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const { cheques, accounts } = await withTransaction(async (tx) => ({
    cheques: await auction.cheques.listPending(tx, actor),
    accounts: await treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
  }));
  const cheque = cheques.find((row) => row.id === id);

  if (!cheque) {
    return (
      <>
        <BackLink href={back} />
        <h1>บันทึกว่าเช็คเรียกเก็บแล้ว</h1>
        <Banner tone="warning">ไม่พบเช็คใบนี้ในรายการที่รอเรียกเก็บ อาจเรียกเก็บไปแล้วหรือการรับชำระถูกยกเลิก</Banner>
      </>
    );
  }

  return (
    <>
      <BackLink href={back} />
      <ClearingForm
        cheque={{ id: cheque.id, chequeNo: cheque.chequeNo, bank: cheque.bank, amount: cheque.amount, bidderName: cheque.bidderName }}
        accounts={accounts.filter((a) => a.type === "bank").map((a) => ({ id: a.id, name: a.name }))}
      />
    </>
  );
}

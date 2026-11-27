import Decimal from "decimal.js";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { PaymentForm } from "./PaymentForm";

export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const backHref = `/app/auction/sales/${id}`;

  if (!can(actor, "record.create")) {
    return (
      <>
        <BackLink href={backHref} />
        <h1>รับชำระ</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกการรับชำระ หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const data = await orNotFound(() =>
    withTransaction(async (tx) => ({
      sale: await auction.sales.get(tx, actor, id),
      accounts: await treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
    })),
  );
  const { sale, accounts } = data;
  const requestOpen = sale.reversal !== null && sale.reversal.status !== "rejected" && sale.reversal.status !== "cancelled";

  if (sale.status !== "posted" || sale.reversed || requestOpen || new Decimal(sale.outstanding).lte(0)) {
    return (
      <>
        <BackLink href={backHref} />
        <h1>รับชำระ</h1>
        <Banner tone="warning">
          รับชำระได้เฉพาะยอดขายที่บันทึกบัญชีแล้ว ยังไม่ถูกยกเลิก ไม่มีคำขอยกเลิกค้างอยู่ และยังมียอดค้างชำระ
        </Banner>
      </>
    );
  }

  return (
    <>
      <BackLink href={backHref} />
      <PaymentForm
        sale={{ id: sale.id, bidderName: sale.bidderName, outstanding: sale.outstanding, occurredOn: sale.occurredOn }}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, type: a.type }))}
      />
    </>
  );
}

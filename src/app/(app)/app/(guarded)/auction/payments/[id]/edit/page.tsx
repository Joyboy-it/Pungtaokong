import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { PaymentForm } from "../../../sales/[id]/pay/PaymentForm";

export default async function EditPaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const payment = await auction.payments.get(tx, actor, id);
      const sale = await auction.sales.get(tx, actor, payment.saleId);
      const accounts = await treasury.listFinancialAccounts(tx, actor, { activeOnly: true });
      return { payment, sale, accounts };
    }),
  );
  const { payment, sale, accounts } = data;

  if (!can(actor, "record.create") || payment.makerId !== actor.id || payment.status !== "draft") {
    return (
      <>
        <BackLink href={`/app/auction/payments/${id}`} />
        <h1>แก้ไขร่างรับชำระ</h1>
        <Banner tone="warning">แก้ไขได้เฉพาะร่างของคุณที่ยังไม่ได้ส่งตรวจสอบ รายการนี้แก้ไขไม่ได้แล้ว</Banner>
      </>
    );
  }

  return (
    <>
      <BackLink href={`/app/auction/payments/${id}`} />
      <PaymentForm
        sale={{ id: sale.id, bidderName: sale.bidderName, outstanding: sale.outstanding, occurredOn: sale.occurredOn }}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, type: a.type }))}
        draft={{
          id: payment.id,
          amount: payment.amount,
          paidOn: payment.paidOn,
          method: payment.method,
          financialAccountId: payment.financialAccountId,
          chequeNo: payment.chequeNo,
          chequeBank: payment.chequeBank,
          chequeDate: payment.chequeDate,
          note: payment.note,
          proofs: payment.files
            .filter((f) => f.removedAt === null)
            .map((f) => ({ id: f.id, fileName: f.fileName, kind: f.kind, size: f.size })),
        }}
      />
    </>
  );
}

import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { WriteOffForm } from "../../WriteOffForm";

export default async function EditWriteOffPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const writeOff = await auction.writeOffs.get(tx, actor, id);
      const sale = await auction.sales.get(tx, actor, writeOff.saleId);
      return { writeOff, sale };
    }),
  );
  const { writeOff, sale } = data;

  if (!can(actor, "record.create") || writeOff.makerId !== actor.id || writeOff.status !== "draft") {
    return (
      <>
        <BackLink href={`/app/auction/write-offs/${id}`} />
        <h1>แก้ไขร่างตัดหนี้สูญ</h1>
        <Banner tone="warning">แก้ไขได้เฉพาะร่างของคุณที่ยังไม่ได้ส่งตรวจสอบ รายการนี้แก้ไขไม่ได้แล้ว</Banner>
      </>
    );
  }

  return (
    <>
      <BackLink href={`/app/auction/write-offs/${id}`} />
      <WriteOffForm
        sale={{ id: sale.id, bidderName: sale.bidderName, outstanding: sale.outstanding }}
        draft={{ id: writeOff.id, amount: writeOff.amount, reason: writeOff.reason }}
      />
    </>
  );
}

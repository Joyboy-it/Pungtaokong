import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { SaleWizard } from "./SaleWizard";

export default async function EditSalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const sale = await auction.sales.get(tx, actor, id);
      const event = sale.eventId ? await auction.events.get(tx, actor, sale.eventId) : null;
      const bidder = await auction.bidders.get(tx, actor, sale.bidderId);
      return { sale, event, bidder };
    }),
  );
  const { sale, event, bidder } = data;

  if (!can(actor, "record.create") || sale.makerId !== actor.id || sale.status !== "draft" || sale.kind !== "sale" || !event) {
    return (
      <>
        <BackLink href={`/app/auction/sales/${id}`} />
        <h1>แก้ไขร่างยอดขาย</h1>
        <Banner tone="warning">แก้ไขได้เฉพาะร่างของคุณที่ยังไม่ได้ส่งตรวจสอบ รายการนี้แก้ไขไม่ได้แล้ว</Banner>
      </>
    );
  }

  return (
    <>
      <BackLink href={`/app/auction/sales/${id}`} />
      <SaleWizard
        events={[{ id: event.id, name: event.name, heldOn: event.heldOn }]}
        bidders={[]}
        draft={{
          id: sale.id,
          event: { id: event.id, name: event.name, heldOn: event.heldOn },
          bidder: { id: bidder.id, code: bidder.code, name: bidder.name, phone: bidder.phone },
          items: sale.items.map(({ description, price }) => ({ description, price })),
          dueOn: sale.dueOn,
          note: sale.note,
        }}
      />
    </>
  );
}

import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { EventForm } from "../../../EventForm";

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const data = await orNotFound(() =>
    withTransaction(async (tx) => ({
      event: await auction.events.get(tx, actor, id),
      summary: await auction.events.summary(tx, actor, id),
    })),
  );

  return (
    <>
      <BackLink href={`/app/auction/events/${id}`} />
      <h1>แก้ไขรอบประมูล</h1>
      {can(actor, "record.create") ? (
        <EventForm event={data.event} dateLocked={data.summary.saleCount > 0} />
      ) : (
        <Banner tone="error">คุณไม่มีสิทธิ์แก้ไขรอบประมูล หน้านี้สำหรับผู้บันทึกรายการ</Banner>
      )}
    </>
  );
}

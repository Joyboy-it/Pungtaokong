import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { BidderForm } from "../../../BidderForm";

export default async function EditBidderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const bidder = await orNotFound(() => withTransaction((tx) => auction.bidders.get(tx, actor, id)));

  return (
    <>
      <BackLink href={`/app/auction/bidders/${id}`} />
      <h1>แก้ไขผู้ประมูล</h1>
      {!can(actor, "record.create") ? (
        <Banner tone="error">คุณไม่มีสิทธิ์แก้ไขผู้ประมูล หน้านี้สำหรับผู้บันทึกรายการ</Banner>
      ) : bidder.anonymized ? (
        <Banner tone="warning">ผู้ประมูลคนนี้ถูกลบข้อมูลส่วนตัวแล้ว จึงแก้ไขไม่ได้</Banner>
      ) : (
        <BidderForm bidder={bidder} />
      )}
    </>
  );
}

import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { PartyError, party } from "@/modules/parties";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { requireId } from "../../../auction/access";
import { PartyForm } from "../../PartyForm";

export default async function EditPartyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const person = await (async () => {
    try {
      return await withTransaction((tx) => party.get(tx, actor, id));
    } catch (error) {
      if (error instanceof PartyError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
      throw error;
    }
  })();

  return (
    <>
      <BackLink href={`/app/parties/${id}`} />
      <h1>แก้ไขบุคคลภายนอก</h1>
      {!can(actor, "record.create") ? (
        <Banner tone="error">คุณไม่มีสิทธิ์แก้ไขบุคคลภายนอก หน้านี้สำหรับผู้บันทึกรายการ</Banner>
      ) : person.anonymized ? (
        <Banner tone="warning">บุคคลนี้ถูกลบข้อมูลส่วนตัวแล้ว จึงแก้ไขไม่ได้</Banner>
      ) : (
        <PartyForm person={person} />
      )}
    </>
  );
}

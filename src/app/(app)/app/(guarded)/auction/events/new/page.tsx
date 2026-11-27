import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { EventForm } from "../../EventForm";

export default async function NewEventPage() {
  const actor = await requirePageActor();
  return (
    <>
      <BackLink href="/app/auction" />
      <h1>เพิ่มรอบประมูล</h1>
      {can(actor, "record.create") ? (
        <EventForm />
      ) : (
        <Banner tone="error">คุณไม่มีสิทธิ์เพิ่มรอบประมูล หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      )}
    </>
  );
}

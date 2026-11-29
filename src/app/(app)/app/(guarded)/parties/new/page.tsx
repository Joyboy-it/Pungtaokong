import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../guard";
import { BackLink } from "../../BackLink";
import { PartyForm } from "../PartyForm";

/** กลับได้เฉพาะหน้าภายในรายรับ */
const SAFE_RETURN = /^\/app\/(auction|parties)\/[a-z0-9/_-]*(\?[a-z0-9=&_-]*)?$/i;

export default async function NewPartyPage({ searchParams }: { searchParams: Promise<{ return?: string | string[] }> }) {
  const actor = await requirePageActor();
  const raw = (await searchParams).return;
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  const returnTo = candidate && SAFE_RETURN.test(candidate) ? candidate : undefined;

  return (
    <>
      <BackLink href={returnTo ?? "/app/parties"} />
      <h1>เพิ่มบุคคลภายนอก</h1>
      {can(actor, "record.create") ? (
        <PartyForm returnTo={returnTo} />
      ) : (
        <Banner tone="error">คุณไม่มีสิทธิ์เพิ่มบุคคลภายนอก หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      )}
    </>
  );
}

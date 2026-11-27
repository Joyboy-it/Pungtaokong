import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { BidderForm } from "../../BidderForm";

/** เพิ่มผู้ประมูลกลางทางจากหน้าอื่นได้ ส่งกลับได้เฉพาะหน้าภายในรายรับ (กันลิงก์พาไปเว็บอื่น) */
const SAFE_RETURN = /^\/app\/auction\/[a-z0-9/_-]*(\?[a-z0-9=&_-]*)?$/i;

export default async function NewBidderPage({ searchParams }: { searchParams: Promise<{ return?: string | string[] }> }) {
  const actor = await requirePageActor();
  const raw = (await searchParams).return;
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  const returnTo = candidate && SAFE_RETURN.test(candidate) ? candidate : undefined;

  return (
    <>
      <BackLink href={returnTo ?? "/app/auction/bidders"} />
      <h1>เพิ่มผู้ประมูล</h1>
      {can(actor, "record.create") ? (
        <BidderForm returnTo={returnTo} />
      ) : (
        <Banner tone="error">คุณไม่มีสิทธิ์เพิ่มผู้ประมูล หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      )}
    </>
  );
}

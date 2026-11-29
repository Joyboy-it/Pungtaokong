import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { ProductForm } from "../ProductForm";

export default async function NewProductPage() {
  const actor = await requirePageActor();
  return (
    <>
      <BackLink href="/app/auction/products" />
      <h1>เพิ่มสินค้า</h1>
      {can(actor, "record.create") ? (
        <ProductForm />
      ) : (
        <Banner tone="error">คุณไม่มีสิทธิ์เพิ่มสินค้า หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      )}
    </>
  );
}

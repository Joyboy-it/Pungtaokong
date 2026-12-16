import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { ProductForm } from "../ProductForm";

export default async function NewProductPage() {
  const actor = await requirePageActor();
  const maker = can(actor, "record.create");
  const locations = maker ? await withTransaction((tx) => auction.products.locations(tx, actor)) : [];
  return (
    <>
      <BackLink href="/app/auction/products" />
      <h1>เพิ่มสินค้า</h1>
      {maker ? (
        <ProductForm locations={locations} />
      ) : (
        <Banner tone="error">คุณไม่มีสิทธิ์เพิ่มสินค้า หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      )}
    </>
  );
}

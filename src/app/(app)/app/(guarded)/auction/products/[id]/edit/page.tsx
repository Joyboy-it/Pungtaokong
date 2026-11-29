import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { ProductForm } from "../../ProductForm";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const product = await orNotFound(() => withTransaction((tx) => auction.products.get(tx, actor, id)));

  return (
    <>
      <BackLink href={`/app/auction/products/${id}`} />
      <h1>แก้ไขสินค้า</h1>
      {can(actor, "record.create") ? (
        <ProductForm product={product} />
      ) : (
        <Banner tone="error">คุณไม่มีสิทธิ์แก้ไขสินค้า หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      )}
    </>
  );
}

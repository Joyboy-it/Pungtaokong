import { Pencil } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Card } from "@/ui/Card";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { money } from "../../../format";
import { orNotFound, requireId } from "../../access";
import styles from "../../auction.module.css";
import { ProductDelete } from "../ProductDelete";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const product = await orNotFound(() => withTransaction((tx) => auction.products.get(tx, actor, id)));
  const maker = can(actor, "record.create");

  return (
    <>
      <BackLink href="/app/auction/products" />
      <h1>{product.name}</h1>
      <p>{product.code}</p>
      <Card>
        <dl className={styles.summary}>
          <div className={styles.summaryRow}>
            <dt>สถานที่</dt>
            <dd>{product.location ?? "ไม่ระบุ"}</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ราคาขาย</dt>
            <dd>{money(product.salePrice)} บาท</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>ต้นทุน</dt>
            <dd>{money(product.cost)} บาท</dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>จำนวนในทะเบียน</dt>
            <dd>
              {product.stockQty} {product.unit}
            </dd>
          </div>
          <div className={styles.summaryRow}>
            <dt>สถานะ</dt>
            <dd>{product.status === "active" ? "ใช้งาน" : "หยุดใช้งาน"}</dd>
          </div>
          {product.note ? (
            <div className={styles.summaryRow}>
              <dt>หมายเหตุ</dt>
              <dd>{product.note}</dd>
            </div>
          ) : null}
        </dl>
      </Card>
      {maker ? (
        <div className={styles.actions}>
          <LinkButton href={`/app/auction/products/${id}/edit`} icon={Pencil}>
            แก้ไขสินค้า
          </LinkButton>
          <ProductDelete id={id} name={product.name} />
        </div>
      ) : null}
    </>
  );
}

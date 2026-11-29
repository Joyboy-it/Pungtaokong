import { ArrowLeft, ArrowRight, PackagePlus, Search } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { LinkButton } from "@/ui/LinkButton";
import { ListRow } from "@/ui/ListRow";
import { TextField } from "@/ui/TextField";
import { requirePageActor } from "../../../guard";
import { BackLink } from "../../BackLink";
import { money } from "../../format";
import { canSeeIncome } from "../access";
import styles from "../auction.module.css";

const PAGE_SIZE = 10;
type Query = { q?: string | string[]; page?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <BackLink href="/app/auction" />
        <h1>สินค้า</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูสินค้า หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const q = first(query.q).trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  const { rows, total } = await withTransaction((tx) => auction.products.list(tx, actor, { page, ...(q ? { q } : {}) }));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hrefFor = (target: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (target > 1) params.set("page", String(target));
    const text = params.toString();
    return text ? `/app/auction/products?${text}` : "/app/auction/products";
  };

  return (
    <>
      <BackLink href="/app/auction" />
      <h1>สินค้า</h1>
      <p>ทะเบียนสินค้าสำหรับใส่ในยอดขาย จำนวนในทะเบียนไม่ลดเมื่อขาย</p>
      <div className={styles.toolbar}>
        <form method="get" action="/app/auction/products" role="search" className={styles.search}>
          <TextField name="q" label="ค้นหาสินค้า" helper="พิมพ์รหัส ชื่อ หรือสถานที่" defaultValue={q} autoComplete="off" />
          <Button type="submit" icon={Search}>
            ค้นหา
          </Button>
        </form>
        {can(actor, "record.create") ? (
          <LinkButton href="/app/auction/products/new" icon={PackagePlus}>
            เพิ่มสินค้า
          </LinkButton>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className={styles.empty}>{q ? "ไม่พบสินค้าที่ตรงกับคำค้น ลองค้นด้วยคำอื่น" : "ยังไม่มีสินค้า"}</p>
      ) : (
        <div className={styles.list}>
          {rows.map((row) => (
            <ListRow
              key={row.id}
              href={`/app/auction/products/${row.id}`}
              title={row.name}
              subtitle={row.code}
              amount={money(row.salePrice)}
              flags={[row.status === "active" ? "ใช้งาน" : "หยุดใช้งาน", ...(row.location ? [row.location] : []), `คงเหลือ ${row.stockQty} ${row.unit}`]}
            />
          ))}
        </div>
      )}
      {total > PAGE_SIZE ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? (
            <LinkButton variant="secondary" icon={ArrowLeft} href={hrefFor(page - 1)}>
              ก่อนหน้า
            </LinkButton>
          ) : null}
          <p className={styles.pageInfo}>{`หน้า ${page} จาก ${pages}`}</p>
          {page < pages ? (
            <LinkButton variant="secondary" icon={ArrowRight} href={hrefFor(page + 1)}>
              ถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

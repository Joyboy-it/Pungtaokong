import { ArrowLeft, ArrowRight, BadgeCheck, CircleOff, List, Package } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import type { ProductRow, ProductStatus } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { StatusTabs } from "@/ui/StatusTabs";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { canSeeIncome } from "../access";
import styles from "../auction.module.css";
import { ProductAddRow } from "./ProductAddRow";
import { ProductEditButton } from "./ProductEditButton";
import { productPhotoUrl } from "./photo-url";
import list from "./products-table.module.css";

const PAGE_SIZE = 10;
const TABS: { status: ProductStatus | ""; label: string; icon: LucideIcon }[] = [
  { status: "", label: "ทั้งหมด", icon: List },
  { status: "active", label: "ใช้งาน", icon: BadgeCheck },
  { status: "inactive", label: "หยุดใช้งาน", icon: CircleOff },
];
type Query = { q?: string | string[]; page?: string | string[]; status?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

function tabStatus(value: string): ProductStatus | undefined {
  return value === "active" || value === "inactive" ? value : undefined;
}

function hrefFor(status: string, q: string, target = 1): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q) params.set("q", q);
  if (target > 1) params.set("page", String(target));
  const text = params.toString();
  return text ? `/app/auction/products?${text}` : "/app/auction/products";
}

function ProductMark({ status }: { status: ProductStatus }) {
  const active = status === "active";
  const Icon = active ? BadgeCheck : CircleOff;
  return (
    <span className={`${list.mark} ${active ? list.on : list.off}`}>
      <Icon size={18} strokeWidth={2} aria-hidden="true" />
      {active ? "ใช้งาน" : "หยุดใช้งาน"}
    </span>
  );
}

/** รูปย่อของสินค้า ไม่มีรูปให้ใช้ไอคอนกล่อง */
function Thumb({ row }: { row: ProductRow }) {
  const url = productPhotoUrl(row.id, row.photoVersion);
  return (
    <span className={list.thumb}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- รูปมาจากเส้นทางที่ตรวจสิทธิ์เอง ไม่ผ่านตัวปรับขนาดภาพของ Next
        <img src={url} alt={`รูปของ ${row.name}`} loading="lazy" decoding="async" />
      ) : (
        <>
          <Package size={28} strokeWidth={1.75} aria-hidden="true" data-no-photo />
          <span className={styles.visuallyHidden}>ไม่มีรูป</span>
        </>
      )}
    </span>
  );
}

const editable = (row: ProductRow) => ({
  id: row.id,
  code: row.code,
  name: row.name,
  location: row.location,
  status: row.status,
  note: row.note,
  photoVersion: row.photoVersion,
});

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <PageHead backHref="/app/auction" title="สินค้า" description="ทะเบียนสินค้าสำหรับใส่ในยอดขาย" />
        <Banner tone="error">คุณไม่มีสิทธิ์ดูสินค้า หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const q = first(query.q).trim().slice(0, 100);
  const status = tabStatus(first(query.status));
  const page = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  const maker = can(actor, "record.create");
  const {
    list: { rows, total, counts },
    locations,
  } = await withTransaction(async (tx) => ({
    list: await auction.products.list(tx, actor, { page, ...(q ? { q } : {}), ...(status ? { status } : {}) }),
    locations: maker ? await auction.products.locations(tx, actor) : [],
  }));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtering = Boolean(q || status);

  return (
    <>
      <PageHead
        backHref="/app/auction"
        title="สินค้า"
        description="ทะเบียนสินค้าสำหรับใส่ในยอดขาย"
      />
      <StatusTabs
        label="กรองตามสถานะ"
        attached
        tabs={TABS.map((tab) => ({
          label: tab.label,
          icon: tab.icon,
          href: hrefFor(tab.status, q),
          count: tab.status ? counts[tab.status] : counts.all,
          active: (status ?? "") === tab.status,
        }))}
        search={{
          action: "/app/auction/products",
          label: "ค้นหารหัส ชื่อ หรือสำหรับ",
          q,
          ...(status ? { hidden: { status } } : {}),
        }}
      />
      {maker || rows.length > 0 ? (
        <div className={[list.sheet, maker ? list.withForm : null].filter(Boolean).join(" ")}>
          <div className={list.scroll}>
            <table className={list.table}>
              <caption className={styles.visuallyHidden}>รายการสินค้า เรียงตามรหัส</caption>
              <thead>
                <tr className={list.titles}>
                  <th scope="col">รหัสสินค้า</th>
                  <th scope="col">ชื่อสินค้า</th>
                  <th scope="col">สำหรับ</th>
                  <th scope="col">สถานะ</th>
                  <th scope="col">รูป</th>
                  {maker ? <th scope="col">จัดการ</th> : null}
                </tr>
                {maker ? <ProductAddRow locations={locations} /> : null}
              </thead>
              {rows.length > 0 ? (
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className={list.code}>{row.code}</td>
                      <td className={list.name}>{row.name}</td>
                      <td>{row.location ?? "ไม่ระบุ"}</td>
                      <td>
                        <ProductMark status={row.status} />
                      </td>
                      <td>
                        <Thumb row={row} />
                      </td>
                      {maker ? (
                        <td>
                          <ProductEditButton product={editable(row)} locations={locations} />
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              ) : null}
            </table>
          </div>
        </div>
      ) : null}
      {rows.length === 0 && (!maker || filtering) ? (
        <p className={styles.empty}>{filtering ? "ไม่พบสินค้าที่ตรงกับคำค้นหรือสถานะนี้" : "ยังไม่มีสินค้า"}</p>
      ) : null}
      {rows.length > 0 ? (
        <div className={list.cards} data-view="cards">
          {rows.map((row) => (
            <article key={row.id} className={list.card} data-card>
              <Thumb row={row} />
              <div className={list.cardText}>
                <h2 className={list.cardName}>{row.name}</h2>
                <p className={list.code}>{row.code}</p>
                <p className={list.cardFor}>{`สำหรับ ${row.location ?? "ไม่ระบุ"}`}</p>
                <ProductMark status={row.status} />
              </div>
              {maker ? <ProductEditButton product={editable(row)} locations={locations} /> : null}
            </article>
          ))}
        </div>
      ) : null}
      {total > PAGE_SIZE ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? (
            <LinkButton variant="secondary" icon={ArrowLeft} href={hrefFor(status ?? "", q, page - 1)}>
              ก่อนหน้า
            </LinkButton>
          ) : null}
          <p className={styles.pageInfo}>{`หน้า ${page} จาก ${pages}`}</p>
          {page < pages ? (
            <LinkButton variant="secondary" icon={ArrowRight} href={hrefFor(status ?? "", q, page + 1)}>
              ถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

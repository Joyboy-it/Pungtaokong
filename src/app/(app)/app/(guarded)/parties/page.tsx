import { ArrowLeft, ArrowRight, UserPlus } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { party } from "@/modules/parties";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { ListRow } from "@/ui/ListRow";
import { requirePageActor } from "../../guard";
import { BackLink } from "../BackLink";
import { canSeeIncome } from "../auction/access";
import { BIDDER_KIND_LABEL } from "../auction/labels";
import { BidderSearch } from "../auction/BidderSearch";
import styles from "../auction/auction.module.css";

const PAGE_SIZE = 10;
type Query = { q?: string | string[]; page?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export default async function PartiesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <BackLink href="/app" />
        <h1>บุคคลภายนอก</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูบุคคลภายนอก หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const q = first(query.q).trim().slice(0, 100);
  const pageNo = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  const { rows, total } = await withTransaction((tx) => party.list(tx, actor, { page: pageNo, ...(q ? { q } : {}) }));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hrefFor = (target: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (target > 1) params.set("page", String(target));
    const text = params.toString();
    return text ? `/app/parties?${text}` : "/app/parties";
  };

  return (
    <>
      <BackLink href="/app" />
      <h1>บุคคลภายนอก</h1>
      <div className={styles.toolbar}>
        <BidderSearch q={q} />
        {can(actor, "record.create") ? (
          <LinkButton href="/app/parties/new" icon={UserPlus}>
            เพิ่มบุคคลภายนอก
          </LinkButton>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className={styles.empty}>{q ? "ไม่พบบุคคลภายนอกที่ตรงกับคำค้น ลองค้นด้วยคำอื่น" : "ยังไม่มีบุคคลภายนอก"}</p>
      ) : (
        <div className={styles.list}>
          {rows.map((row) => (
            <ListRow
              key={row.id}
              href={`/app/parties/${row.id}`}
              title={row.name}
              subtitle={row.code}
              flags={[
                BIDDER_KIND_LABEL[row.kind],
                ...(row.phone ? [row.phone] : []),
                ...(row.bidder ? ["ผู้ประมูล"] : []),
                ...(row.donor ? ["ผู้บริจาค"] : []),
              ]}
            />
          ))}
        </div>
      )}
      {total > PAGE_SIZE ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {pageNo > 1 ? (
            <LinkButton variant="secondary" icon={ArrowLeft} href={hrefFor(pageNo - 1)}>
              ก่อนหน้า
            </LinkButton>
          ) : null}
          <p className={styles.pageInfo}>{`หน้า ${pageNo} จาก ${pages}`}</p>
          {pageNo < pages ? (
            <LinkButton variant="secondary" icon={ArrowRight} href={hrefFor(pageNo + 1)}>
              ถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

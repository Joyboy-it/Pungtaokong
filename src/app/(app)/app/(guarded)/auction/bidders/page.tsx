import { ArrowLeft, ArrowRight, UserPlus } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { ListRow } from "@/ui/ListRow";
import { requirePageActor } from "../../../guard";
import { BackLink } from "../../BackLink";
import { canSeeIncome } from "../access";
import { BIDDER_KIND_LABEL } from "../labels";
import { BidderSearch } from "../BidderSearch";
import styles from "../auction.module.css";

const PAGE_SIZE = 10;
type Query = { q?: string | string[]; page?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export default async function BiddersPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <BackLink href="/app/auction" />
        <h1>ผู้ประมูล</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูผู้ประมูล หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const query = await searchParams;
  const q = first(query.q).trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number(first(query.page))) || 1);
  const { rows, total } = await withTransaction((tx) => auction.bidders.list(tx, actor, { page, ...(q ? { q } : {}) }));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hrefFor = (target: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (target > 1) params.set("page", String(target));
    const text = params.toString();
    return text ? `/app/auction/bidders?${text}` : "/app/auction/bidders";
  };

  return (
    <>
      <BackLink href="/app/auction" />
      <h1>ผู้ประมูล</h1>
      <div className={styles.toolbar}>
        <BidderSearch q={q} />
        {can(actor, "record.create") ? (
          <LinkButton href="/app/auction/bidders/new" icon={UserPlus}>
            เพิ่มผู้ประมูล
          </LinkButton>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className={styles.empty}>{q ? "ไม่พบผู้ประมูลที่ตรงกับคำค้น ลองค้นด้วยคำอื่น" : "ยังไม่มีผู้ประมูล"}</p>
      ) : (
        <div className={styles.list}>
          {rows.map((row) => (
            <ListRow
              key={row.id}
              href={`/app/auction/bidders/${row.id}`}
              title={row.name}
              subtitle={row.code}
              flags={[BIDDER_KIND_LABEL[row.kind], ...(row.phone ? [row.phone] : [])]}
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

import { ArrowLeft, ArrowRight, CalendarPlus, ChartColumn, Gift, History, Landmark, Package, Users, WalletCards } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { ListRow } from "@/ui/ListRow";
import { requirePageActor } from "../../guard";
import { money, thaiDay } from "../format";
import { canSeeIncome } from "./access";
import styles from "./auction.module.css";

const PAGE_SIZE = 10;

export default async function AuctionHomePage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <h1>รายรับ</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายรับจากการประมูล หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const raw = (await searchParams).page;
  const page = Math.max(1, Math.floor(Number(Array.isArray(raw) ? raw[0] : raw)) || 1);
  const data = await withTransaction(async (tx) => {
    const [events, receivables, cheques] = await Promise.all([
      auction.events.list(tx, actor, { page }),
      auction.receivables.list(tx, actor),
      auction.cheques.listPending(tx, actor),
    ]);
    return { events, receivables, cheques };
  });
  const { events, receivables, cheques } = data;
  const overdue = receivables.rows.filter((row) => row.bucket !== "not_due").length;
  const pages = Math.max(1, Math.ceil(events.total / PAGE_SIZE));

  return (
    <>
      <h1>ประมูล</h1>
      <p>รอบประมูล ยอดขาย รับชำระ และติดตามลูกหนี้ บริจาคอยู่แยกเป็นการ์ดของตัวเอง</p>

      <nav aria-label="ทางลัดของรายรับ" className={styles.entries}>
        <Link href="/app/auction/receivables" className={styles.entry}>
          <span className={styles.entryHead}>
            <WalletCards size={28} strokeWidth={2} aria-hidden="true" />
            ลูกหนี้ค้างชำระ
          </span>
          <span className={styles.entryFigure}>{money(receivables.total)} บาท</span>
          <span className={styles.entryNote}>{overdue > 0 ? `เกินกำหนดแล้ว ${overdue} รายการ` : "ยังไม่มีรายการเกินกำหนด"}</span>
        </Link>
        <Link href="/app/auction/cheques" className={styles.entry}>
          <span className={styles.entryHead}>
            <Landmark size={28} strokeWidth={2} aria-hidden="true" />
            เช็คที่รอเรียกเก็บ
          </span>
          <span className={styles.entryFigure}>{cheques.length} ใบ</span>
          <span className={styles.entryNote}>บันทึกเมื่อเช็คเข้าบัญชีธนาคารแล้ว</span>
        </Link>
        <Link href="/app/parties" className={styles.entry}>
          <span className={styles.entryHead}>
            <Users size={28} strokeWidth={2} aria-hidden="true" />
            บุคคลภายนอก
          </span>
          <span className={styles.entryNote}>ค้นหาและดูยอดค้างรายบุคคล</span>
        </Link>
        <Link href="/app/auction/products" className={styles.entry}>
          <span className={styles.entryHead}>
            <Package size={28} strokeWidth={2} aria-hidden="true" />
            สินค้า
          </span>
          <span className={styles.entryNote}>รหัส ราคา ต้นทุน และจำนวนในทะเบียน</span>
        </Link>
        <Link href="/app/auction/donations" className={styles.entry}>
          <span className={styles.entryHead}>
            <Gift size={28} strokeWidth={2} aria-hidden="true" />
            บริจาค
          </span>
          <span className={styles.entryNote}>รับเงินบริจาค รวมผู้ไม่ระบุชื่อ</span>
        </Link>
      </nav>

      <h2>รอบประมูล</h2>
      <div className={styles.toolbar}>
        {can(actor, "record.create") ? (
          <LinkButton href="/app/auction/events/new" icon={CalendarPlus}>
            เพิ่มรอบประมูล
          </LinkButton>
        ) : null}
        {can(actor, "record.create") ? (
          <LinkButton href="/app/auction/sales/opening/new" icon={History} variant="secondary">
            เพิ่มยอดขายยกมา
          </LinkButton>
        ) : null}
        {can(actor, "report.view") ? (
          <LinkButton href="/app/auction/reports" icon={ChartColumn} variant="secondary">
            รายงานการขาย
          </LinkButton>
        ) : null}
      </div>

      {events.rows.length === 0 ? (
        <p className={styles.empty}>ยังไม่มีรอบประมูล</p>
      ) : (
        <div className={styles.list}>
          <div className={styles.tableHead} aria-hidden="true">
            <span>วันที่ประมูล</span>
            <span>รอบประมูล</span>
            <span />
            <span>เลขที่</span>
            <span />
          </div>
          {events.rows.map((row) => (
            <ListRow
              key={row.id}
              href={`/app/auction/events/${row.id}`}
              title={row.name}
              subtitle={thaiDay(row.heldOn)}
              flags={[row.docNumber]}
            />
          ))}
        </div>
      )}

      {events.total > PAGE_SIZE ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? (
            <LinkButton variant="secondary" icon={ArrowLeft} href={page - 1 > 1 ? `/app/auction?page=${page - 1}` : "/app/auction"}>
              ก่อนหน้า
            </LinkButton>
          ) : null}
          <p className={styles.pageInfo}>{`หน้า ${page} จาก ${pages}`}</p>
          {page < pages ? (
            <LinkButton variant="secondary" icon={ArrowRight} href={`/app/auction?page=${page + 1}`}>
              ถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

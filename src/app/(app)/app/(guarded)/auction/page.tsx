import { ArrowLeft, ArrowRight, ChartColumn, HandCoins, History, Package, WalletCards } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { ListRow } from "@/ui/ListRow";
import { StatusBadge } from "@/ui/StatusBadge";
import { requirePageActor } from "../../guard";
import { money, thaiDay } from "../format";
import home from "../home.module.css";
import { PageHead } from "../PageHead";
import { canSeeIncome } from "./access";
import styles from "./auction.module.css";

const PAGE_SIZE = 10;
const DESCRIPTION = "ยอดขาย การรับชำระ และลูกหนี้ประมูล";

type Tone = "blue" | "green" | "amber" | "violet" | "rose";

type Shortcut = {
  href: string;
  title: string;
  text: string;
  icon: LucideIcon;
  tone: Tone;
};

export default async function AuctionHomePage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const actor = await requirePageActor();
  if (!canSeeIncome(actor)) {
    return (
      <>
        <PageHead backHref="/app" title="ประมูล" description={DESCRIPTION} />
        <Banner tone="error">คุณไม่มีสิทธิ์ดูรายรับจากการประมูล หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const raw = (await searchParams).page;
  const page = Math.max(1, Math.floor(Number(Array.isArray(raw) ? raw[0] : raw)) || 1);
  const data = await withTransaction(async (tx) => {
    const [sales, receivables] = await Promise.all([
      auction.sales.list(tx, actor, { page }),
      auction.receivables.list(tx, actor),
    ]);
    return { sales, receivables };
  });
  const { sales, receivables } = data;
  const overdue = receivables.rows.filter((row) => row.bucket !== "not_due").length;
  const pages = Math.max(1, Math.ceil(sales.total / PAGE_SIZE));
  const record = can(actor, "record.create");

  const shortcuts: Shortcut[] = [
    {
      href: "/app/auction/receivables",
      title: "ลูกหนี้ค้างชำระ",
      text: overdue > 0 ? `ค้าง ${money(receivables.total)} บาท · เกินกำหนด ${overdue} รายการ` : `ค้าง ${money(receivables.total)} บาท · ยังไม่มีรายการเกินกำหนด`,
      icon: WalletCards,
      tone: "amber",
    },
    {
      href: "/app/auction/products",
      title: "สินค้า",
      text: "รหัส ราคา และจำนวนในทะเบียน",
      icon: Package,
      tone: "blue",
    },
    ...(can(actor, "report.view")
      ? [
          {
            href: "/app/auction/reports",
            title: "รายงานการขาย",
            text: "ยอดขายตามช่วงเวลาและสินค้าขายดี",
            icon: ChartColumn,
            tone: "violet" as const,
          },
        ]
      : []),
    ...(record
      ? [
          {
            href: "/app/auction/sales/opening/new",
            title: "ยอดขายยกมา",
            text: "บันทึกยอดค้างที่มีอยู่ก่อนใช้ระบบ",
            icon: History,
            tone: "rose" as const,
          },
        ]
      : []),
  ];

  return (
    <>
      <PageHead
        backHref="/app"
        title="ประมูล"
        description={DESCRIPTION}
        action={
          record ? (
            <LinkButton href="/app/auction/sales/new" icon={HandCoins}>
              ขายประมูล
            </LinkButton>
          ) : null
        }
      />

      <div className={home.page}>
        <nav aria-label="งานประมูล" className={home.menu}>
          {shortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.href} href={item.href} className={home.card}>
                <span className={home.moduleIcon} data-tone={item.tone}>
                  <Icon size={32} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className={home.moduleText}>
                  <strong>{item.title}</strong>
                  <small>{item.text}</small>
                </span>
              </Link>
            );
          })}
        </nav>

        <section aria-labelledby="auction-sales">
          <h2 id="auction-sales">ยอดขายล่าสุด</h2>
          {sales.rows.length === 0 ? (
            <p className={styles.empty}>ยังไม่มียอดขาย กด &quot;ขายประมูล&quot; เพื่อบันทึกยอดขายแรก</p>
          ) : (
            <div className={styles.list}>
              {sales.rows.map((row) => (
                <ListRow
                  key={row.id}
                  href={row.status === "draft" && row.makerId === actor.id ? `/app/auction/sales/${row.id}/edit` : `/app/auction/sales/${row.id}`}
                  title={row.bidderName}
                  subtitle={`${row.heldOn ? thaiDay(row.heldOn) : "ยอดขายยกมา"} · ครบกำหนด ${thaiDay(row.dueOn)}`}
                  amount={row.total === "0.00" ? undefined : money(row.total)}
                  badge={<StatusBadge status={row.status} round={row.round} postedWord="บันทึกแล้ว" />}
                />
              ))}
            </div>
          )}
          {sales.total > PAGE_SIZE ? (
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
        </section>
      </div>
    </>
  );
}

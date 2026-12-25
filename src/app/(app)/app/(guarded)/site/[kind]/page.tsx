import {
  Archive,
  BookOpen,
  Calendar,
  CalendarClock,
  CalendarX,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileEdit,
  FileText,
  Handshake,
  Images,
  Newspaper,
  Plus,
  Quote,
  ShoppingBag,
  User,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can, displayNames } from "@/modules/identity";
import { KIND_SPECS, isContentKind, itemStateLabel, siteContent, statusLabel, windowState } from "@/modules/site-content";
import type { ContentKind, ContentStatus } from "@/modules/site-content";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { CleanupBooksButton } from "../_components/CleanupBooksButton";
import { NoAccess } from "../_components/NoAccess";
import { SitePageHeader } from "../_components/SitePageHeader";
import type { HeaderTone } from "../_components/SitePageHeader";
import styles from "../site.module.css";

type Query = { status?: string | string[]; page?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

const STATUS_ICONS: Record<ContentStatus, LucideIcon> = {
  draft: FileEdit,
  published: CheckCircle2,
  archived: Archive,
};

const KIND_HEADER: Record<ContentKind, { icon: LucideIcon; tone: HeaderTone }> = {
  projects: { icon: FileText, tone: "emerald" },
  news: { icon: Newspaper, tone: "blue" },
  albums: { icon: Images, tone: "indigo" },
  products: { icon: ShoppingBag, tone: "brand" },
  testimonials: { icon: Quote, tone: "amber" },
  sponsors: { icon: Handshake, tone: "violet" },
  books: { icon: BookOpen, tone: "rose" },
};

/** บรรทัดช่วงเวลาแสดง เช่น "แสดงถึง 31 ธ.ค. 2569" ว่างเมื่อไม่ได้กำหนดช่วง */
function windowLine(showFrom: Date | null, showUntil: Date | null): string | null {
  if (showFrom && showUntil) return `แสดงตั้งแต่ ${formatThaiDate(showFrom)} ถึง ${formatThaiDate(showUntil)}`;
  if (showUntil) return `แสดงถึง ${formatThaiDate(showUntil)}`;
  if (showFrom) return `แสดงตั้งแต่ ${formatThaiDate(showFrom)}`;
  return null;
}

const STATUSES: ContentStatus[] = ["draft", "published", "archived"];

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  return { title: isContentKind(kind) ? KIND_SPECS[kind].label : "เนื้อหาเว็บไซต์" };
}

export default async function ContentListPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams?: Promise<Query>;
}) {
  const { kind } = await params;
  if (!isContentKind(kind)) notFound();
  const actor = await requirePageActor();
  const spec = KIND_SPECS[kind];
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess backHref="/app/site" title={spec.label} />;

  const query = (await searchParams) ?? {};
  const requested = STATUSES.find((status) => status === first(query.status));
  const page = Math.max(1, Number.parseInt(first(query.page), 10) || 1);

  const { list, names } = await withTransaction(async (tx) => {
    let list = await siteContent.listItems(tx, actor, kind, { status: requested ?? "draft", page });
    // ไม่ได้เลือกแท็บ: ถ้าไม่มีฉบับร่างค้างอยู่ ให้เปิดแท็บที่แสดงอยู่
    if (!requested && list.counts.draft === 0) list = await siteContent.listItems(tx, actor, kind, { status: "published", page });
    return { list, names: await displayNames(tx, list.items.map((item) => item.authorId)) };
  });
  const active: ContentStatus = requested ?? (list.counts.draft === 0 ? "published" : "draft");
  const lastPage = Math.max(1, Math.ceil(list.total / list.pageSize));
  const now = new Date();
  const href = (status: ContentStatus, pageNumber = 1) =>
    `/app/site/${kind}?status=${status}${pageNumber > 1 ? `&page=${pageNumber}` : ""}`;
  const headerMeta = KIND_HEADER[kind];
  const KindIcon = headerMeta.icon;
  const canManage = can(actor, "content.manage");

  return (
    <>
      <SitePageHeader
        backHref="/app/site"
        backLabel="ภาพรวมเว็บไซต์"
        title={spec.label}
        description={spec.description}
        icon={KindIcon}
        tone={headerMeta.tone}
        actions={
          canManage ? (
            <LinkButton href={`/app/site/${kind}/new`} icon={Plus}>
              {spec.createLabel}
            </LinkButton>
          ) : undefined
        }
      />

      <div className={styles.listControls}>
        <nav className={styles.segmentedNav} aria-label={`เลือกสถานะของ${spec.label}`}>
          {STATUSES.map((status) => {
            const TabIcon = STATUS_ICONS[status];
            const isCurrent = active === status;
            return (
              <Link
                key={status}
                href={href(status)}
                className={styles.segmentedTab}
                aria-current={isCurrent ? "page" : undefined}
              >
                <TabIcon size={16} strokeWidth={2} aria-hidden="true" />
                <span>{statusLabel(status)}</span>
                <span className={styles.segmentedCount}>{list.counts[status]}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {kind === "books" && canManage ? <CleanupBooksButton /> : null}

      {list.items.length === 0 ? (
        <div className={styles.emptyState}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <KindIcon size={24} strokeWidth={1.8} />
          </span>
          <p className={styles.empty}>ยังไม่มี{spec.singular}ในสถานะ “{statusLabel(active)}”</p>
        </div>
      ) : (
        <ul className={styles.list}>
          {list.items.map((item) => {
            const Icon = STATUS_ICONS[item.status];
            // ช่วงเวลาแสดงเป็นของฉบับที่แสดงอยู่ รายการที่แสดงอยู่แต่อยู่นอกช่วงต้องบอกให้ชัดว่าเว็บไม่ได้แสดงอยู่จริง
            const showing = item.status === "published" ? windowState(now, item.showFrom, item.showUntil) : "active";
            const windowText = windowLine(item.showFrom, item.showUntil);
            return (
              <li key={item.id} className={styles.row} data-status={item.status}>
                <Link href={`/app/site/${kind}/${item.id}`} className={styles.rowLink}>
                  <strong className={styles.rowTitle}>{item.title || spec.singular}</strong>
                  <div className={styles.metaRow}>
                    <span className={styles.meta}>
                      <User size={14} strokeWidth={2} aria-hidden="true" />
                      แก้ไขล่าสุดโดย {names.get(item.authorId) ?? "ไม่ทราบชื่อ"} เมื่อ {formatThaiDate(item.updatedAt)}
                    </span>
                    {windowText ? (
                      <span className={styles.meta}>
                        <Calendar size={14} strokeWidth={2} aria-hidden="true" />
                        {windowText}
                      </span>
                    ) : null}
                  </div>
                </Link>
                <div className={styles.rowRight}>
                  <span className={styles.badges}>
                    <span className={styles.badge} data-status={item.status}>
                      <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
                      {itemStateLabel(item.status, item.hasDraft)}
                    </span>
                    {showing === "expired" ? (
                      <span className={styles.badge} data-status="rejected">
                        <CalendarX size={15} strokeWidth={2.2} aria-hidden="true" />
                        หมดเวลาแสดง
                      </span>
                    ) : null}
                    {showing === "upcoming" ? (
                      <span className={styles.badge} data-status="draft">
                        <CalendarClock size={15} strokeWidth={2.2} aria-hidden="true" />
                        รอถึงวันเริ่มแสดง
                      </span>
                    ) : null}
                  </span>
                  <ChevronRight size={18} strokeWidth={2} className={styles.rowChevron} aria-hidden="true" />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {lastPage > 1 ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? (
            <LinkButton href={href(active, page - 1)} variant="secondary" icon={ChevronLeft}>
              หน้าก่อนหน้า
            </LinkButton>
          ) : null}
          <span className={styles.pagePill}>
            หน้า {page} จาก {lastPage}
          </span>
          {page < lastPage ? (
            <LinkButton href={href(active, page + 1)} variant="secondary" icon={ChevronRight}>
              หน้าถัดไป
            </LinkButton>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

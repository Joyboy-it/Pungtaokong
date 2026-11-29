import { Archive, Ban, CheckCircle2, ChevronLeft, ChevronRight, FileEdit, Plus } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can, displayNames } from "@/modules/identity";
import { KIND_SPECS, isContentKind, siteContent, statusLabel } from "@/modules/site-content";
import type { ContentKind, ContentStatus } from "@/modules/site-content";
import { LinkButton } from "@/ui/LinkButton";
import { StatusTabs } from "@/ui/StatusTabs";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { NoAccess } from "../_components/NoAccess";
import styles from "../site.module.css";

type Query = { status?: string | string[]; page?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

const STATUS_ICONS: Record<ContentStatus, LucideIcon> = {
  draft: FileEdit,
  published: CheckCircle2,
  archived: Archive,
  rejected: Ban,
};

const statusesOf = (kind: ContentKind): ContentStatus[] =>
  KIND_SPECS[kind].reviewQueue ? ["draft", "published", "rejected", "archived"] : ["draft", "published", "archived"];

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
  const requested = statusesOf(kind).find((status) => status === first(query.status));
  const page = Math.max(1, Number.parseInt(first(query.page), 10) || 1);

  const { list, names } = await withTransaction(async (tx) => {
    let list = await siteContent.listItems(tx, actor, kind, { status: requested ?? "draft", page });
    // ไม่ได้เลือกแท็บ: ถ้าไม่มีฉบับร่าง/รอตรวจค้างอยู่ ให้เปิดแท็บที่แสดงอยู่
    if (!requested && list.counts.draft === 0) list = await siteContent.listItems(tx, actor, kind, { status: "published", page });
    return { list, names: await displayNames(tx, list.items.map((item) => item.authorId)) };
  });
  const active: ContentStatus = requested ?? (list.counts.draft === 0 ? "published" : "draft");
  const lastPage = Math.max(1, Math.ceil(list.total / list.pageSize));
  const href = (status: ContentStatus, pageNumber = 1) =>
    `/app/site/${kind}?status=${status}${pageNumber > 1 ? `&page=${pageNumber}` : ""}`;

  return (
    <>
      <PageHead backHref="/app/site" title={spec.label} description={spec.description} />
      <StatusTabs
        label={`เลือกสถานะของ${spec.label}`}
        tabs={statusesOf(kind).map((status) => ({
          label: statusLabel(kind, status),
          icon: STATUS_ICONS[status],
          href: href(status),
          count: list.counts[status],
          active: active === status,
        }))}
        toolbar={can(actor, "content.manage") ? <LinkButton href={`/app/site/${kind}/new`} icon={Plus}>{spec.createLabel}</LinkButton> : undefined}
      />
      {list.items.length === 0 ? (
        <p className={styles.empty}>ยังไม่มี{spec.singular}ในสถานะ “{statusLabel(kind, active)}”</p>
      ) : (
        <ul className={styles.list}>
          {list.items.map((item) => {
            const Icon = STATUS_ICONS[item.status];
            return (
              <li key={item.id} className={styles.row}>
                <Link href={`/app/site/${kind}/${item.id}`} className={styles.rowLink}>
                  <strong>{item.title || spec.singular}</strong>
                  <span className={styles.meta}>
                    แก้ไขล่าสุดโดย {names.get(item.authorId) ?? "ไม่ทราบชื่อ"} เมื่อ {formatThaiDate(item.updatedAt)}
                  </span>
                </Link>
                <span className={styles.badge} data-status={item.status}>
                  <Icon size={18} strokeWidth={2} aria-hidden="true" />
                  {statusLabel(kind, item.status)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {lastPage > 1 ? (
        <nav className={styles.pager} aria-label="เลือกหน้ารายการ">
          {page > 1 ? <LinkButton href={href(active, page - 1)} variant="secondary" icon={ChevronLeft}>หน้าก่อนหน้า</LinkButton> : null}
          <span>
            หน้า {page} จาก {lastPage}
          </span>
          {page < lastPage ? <LinkButton href={href(active, page + 1)} variant="secondary" icon={ChevronRight}>หน้าถัดไป</LinkButton> : null}
        </nav>
      ) : null}
    </>
  );
}

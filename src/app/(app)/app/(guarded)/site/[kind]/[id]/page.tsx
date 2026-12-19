import { Archive, CheckCircle2, FileEdit } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can, displayNames } from "@/modules/identity";
import { KIND_SPECS, SiteContentError, isContentKind, itemStateLabel, siteContent } from "@/modules/site-content";
import type { AdminDetail } from "@/modules/site-content";
import { requirePageActor } from "../../../../guard";
import { ItemEditor } from "../../_components/ItemEditor";
import { NoAccess } from "../../_components/NoAccess";
import { ReviewPanel } from "../../_components/ReviewPanel";
import { SitePageHeader } from "../../_components/SitePageHeader";
import styles from "../../site.module.css";

export const metadata = { title: "แก้ไขเนื้อหาเว็บไซต์" };

const STATUS_ICON = {
  draft: FileEdit,
  published: CheckCircle2,
  archived: Archive,
} as const;

export default async function EditContentPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!isContentKind(kind) || !z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();
  const spec = KIND_SPECS[kind];
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) return <NoAccess backHref={`/app/site/${kind}`} title={spec.label} />;

  let loaded: { detail: AdminDetail; names: Map<string, string> };
  try {
    loaded = await withTransaction(async (tx) => {
      const detail = await siteContent.getItem(tx, actor, kind, id);
      const ids = [detail.lastEditorId, ...(detail.publishedBy ? [detail.publishedBy] : [])];
      return { detail, names: await displayNames(tx, ids) };
    });
  } catch (error) {
    if (error instanceof SiteContentError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const { detail, names } = loaded;
  const titleField = spec.fields[0].name;
  const title = detail.values[titleField] || spec.singular;
  const StatusIcon = STATUS_ICON[detail.status];
  const lastEditorName = names.get(detail.lastEditorId) ?? "ไม่ทราบชื่อ";
  const publisherName = detail.publishedBy ? (names.get(detail.publishedBy) ?? "ไม่ทราบชื่อ") : null;

  return (
    <>
      <SitePageHeader
        backHref={`/app/site/${kind}`}
        backLabel={`กลับรายการ${spec.label}`}
        title={title}
        icon={StatusIcon}
        tone={detail.status === "published" ? "emerald" : detail.status === "draft" ? "amber" : "indigo"}
        meta={
          <span className={styles.badge} data-status={detail.status}>
            <StatusIcon size={15} strokeWidth={2.2} aria-hidden="true" />
            {itemStateLabel(detail.status, detail.hasDraft)}
          </span>
        }
      />

      <div className={styles.editorWorkspace}>
        <div className={styles.editorMainCard}>
          <ItemEditor
            kind={kind}
            id={id}
            fields={spec.fields}
            initial={detail.values}
            disabled={!can(actor, "content.manage")}
            status={detail.status}
            hasDraft={detail.hasDraft}
          />
        </div>

        <aside className={styles.editorSide} aria-label="สถานะและการเผยแพร่">
          {can(actor, "content.publish") ? (
            <ReviewPanel
              kind={kind}
              id={id}
              status={detail.status}
              hasDraft={detail.hasDraft}
              isLastEditor={detail.lastEditorId === actor.id}
              title={detail.hasDraft ? detail.liveTitle || title : title}
            />
          ) : null}

          <section className={styles.metaCard} aria-label="ประวัติรายการ">
            <h2 className={styles.metaCardTitle}>ข้อมูลการแก้ไข</h2>
            <ul className={styles.metaList}>
              <li className={styles.metaItem}>
                <span className={styles.metaItemLabel}>สถานะปัจจุบัน</span>
                <span className={styles.metaItemValue}>{itemStateLabel(detail.status, detail.hasDraft)}</span>
              </li>
              <li className={styles.metaItem}>
                <span className={styles.metaItemLabel}>แก้ไขล่าสุดโดย</span>
                <span className={styles.metaItemValue}>
                  {lastEditorName} · {formatThaiDate(detail.updatedAt)}
                </span>
              </li>
              {detail.status === "published" && publisherName ? (
                <li className={styles.metaItem}>
                  <span className={styles.metaItemLabel}>เผยแพร่โดย</span>
                  <span className={styles.metaItemValue}>
                    {publisherName}
                    {detail.publishedAt ? ` · ${formatThaiDate(detail.publishedAt)}` : ""}
                  </span>
                </li>
              ) : null}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}

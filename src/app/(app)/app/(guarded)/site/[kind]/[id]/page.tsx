import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can, displayNames } from "@/modules/identity";
import { KIND_SPECS, SiteContentError, isContentKind, itemStateLabel, siteContent } from "@/modules/site-content";
import type { AdminDetail } from "@/modules/site-content";
import { requirePageActor } from "../../../../guard";
import { PageHead } from "../../../PageHead";
import { ItemEditor } from "../../_components/ItemEditor";
import { NoAccess } from "../../_components/NoAccess";
import { ReviewPanel } from "../../_components/ReviewPanel";
import styles from "../../site.module.css";

export const metadata = { title: "แก้ไขเนื้อหาเว็บไซต์" };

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

  return (
    <>
      <PageHead
        backHref={`/app/site/${kind}`}
        title={title}
        description={`สถานะ: ${itemStateLabel(detail.status, detail.hasDraft)} · แก้ไขล่าสุดโดย ${names.get(detail.lastEditorId) ?? "ไม่ทราบชื่อ"} เมื่อ ${formatThaiDate(detail.updatedAt)}`}
      />
      {detail.status === "published" && detail.publishedBy ? (
        <p className={styles.note}>
          เผยแพร่โดย {names.get(detail.publishedBy) ?? "ไม่ทราบชื่อ"}
          {detail.publishedAt ? ` เมื่อ ${formatThaiDate(detail.publishedAt)}` : ""}
        </p>
      ) : null}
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
      <ItemEditor
        kind={kind}
        id={id}
        fields={spec.fields}
        initial={detail.values}
        disabled={!can(actor, "content.manage")}
        status={detail.status}
        hasDraft={detail.hasDraft}
      />
    </>
  );
}

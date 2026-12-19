import { PlusCircle } from "lucide-react";
import { notFound } from "next/navigation";
import { can } from "@/modules/identity";
import { KIND_SPECS, isContentKind } from "@/modules/site-content";
import { requirePageActor } from "../../../../guard";
import { ItemEditor } from "../../_components/ItemEditor";
import { NoAccess } from "../../_components/NoAccess";
import { SitePageHeader } from "../../_components/SitePageHeader";
import styles from "../../site.module.css";

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  return { title: isContentKind(kind) ? KIND_SPECS[kind].createLabel : "เนื้อหาเว็บไซต์" };
}

export default async function NewContentPage({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isContentKind(kind)) notFound();
  const actor = await requirePageActor();
  const spec = KIND_SPECS[kind];
  if (!can(actor, "content.manage")) return <NoAccess backHref={`/app/site/${kind}`} title={spec.createLabel} />;

  return (
    <>
      <SitePageHeader
        backHref={`/app/site/${kind}`}
        backLabel={`กลับรายการ${spec.label}`}
        title={spec.createLabel}
        description="บันทึกแล้วเป็นฉบับร่าง ยังไม่แสดงบนเว็บจนกว่าผู้เผยแพร่จะเผยแพร่"
        icon={PlusCircle}
        tone="emerald"
      />
      <div className={styles.editorMainCard}>
        <ItemEditor kind={kind} fields={spec.fields} initial={{}} disabled={false} />
      </div>
    </>
  );
}

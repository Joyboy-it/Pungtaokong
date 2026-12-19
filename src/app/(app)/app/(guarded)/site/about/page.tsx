import { Landmark } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { formatThaiDate } from "@/lib/time";
import { can, displayNames } from "@/modules/identity";
import { siteContent } from "@/modules/site-content";
import { requirePageActor } from "../../../guard";
import { NoAccess } from "../_components/NoAccess";
import { SitePageHeader } from "../_components/SitePageHeader";
import { AboutEditor } from "./_components/AboutEditor";

export const metadata = { title: "จัดการหน้าเกี่ยวกับเรา" };

export default async function SiteAboutAdminPage() {
  const actor = await requirePageActor();
  if (!can(actor, "content.manage") && !can(actor, "content.publish")) {
    return <NoAccess backHref="/app/site" title="จัดการหน้าเกี่ยวกับเรา" />;
  }

  const { state, names } = await withTransaction(async (tx) => {
    const state = await siteContent.getAboutSettingState(tx, actor);
    const names = await displayNames(tx, state.authorId ? [state.authorId] : []);
    return { state, names };
  });

  const lastEditorText = state.authorId
    ? `แก้ไขล่าสุดโดย ${names.get(state.authorId) ?? "ไม่ทราบชื่อ"}${state.updatedAt ? ` เมื่อ ${formatThaiDate(state.updatedAt)}` : ""}`
    : null;

  return (
    <>
      <SitePageHeader
        backHref="/app/site"
        backLabel="ภาพรวมเว็บไซต์"
        title="จัดการหน้าเกี่ยวกับเรา"
        description="จัดการประวัติ ไทม์ไลน์ วิสัยทัศน์ คณะกรรมการ ทำเนียบ และเอกสารใบอนุญาตของมูลนิธิ"
        icon={Landmark}
        tone="brand"
      />
      <AboutEditor
        initial={state.values}
        hasDraft={state.hasDraft}
        hasPublished={state.hasPublished}
        canManage={can(actor, "content.manage")}
        canPublish={can(actor, "content.publish")}
        isLastEditor={state.authorId === actor.id}
        lastEditorText={lastEditorText}
      />
    </>
  );
}

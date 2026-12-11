import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { can, listUsers } from "@/modules/identity";
import { requirePageActor } from "../../../../guard";
import { PageHead } from "../../../PageHead";
import { NoPermission } from "../NoPermission";
import { RoleEditor } from "./RoleEditor";

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePageActor();
  if (!can(actor, "users.manage")) return <NoPermission />;

  const { id } = await params;
  const users = await withTransaction((tx) => listUsers(tx, actor));
  const user = users.find((u) => u.id === id);
  if (!user) notFound();

  return (
    <>
      <PageHead
        backHref="/app/settings/users"
        title={user.name}
        description="ตั้งชื่อสำหรับเข้าสู่ระบบ บทบาท รหัสผ่าน และการผูก LINE"
      />
      <RoleEditor user={{ id: user.id, name: user.name, email: user.email, username: user.username, roles: user.roles, lineLinked: user.lineLinked, lineDisplayName: user.lineDisplayName }} />
    </>
  );
}

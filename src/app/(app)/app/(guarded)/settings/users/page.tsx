import { UserPlus } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { can, listUsers } from "@/modules/identity";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { NoPermission } from "./NoPermission";
import { UsersDirectory } from "./UsersDirectory";

export default async function UsersPage() {
  const actor = await requirePageActor();
  if (!can(actor, "users.manage")) return <NoPermission />;

  const users = await withTransaction((tx) => listUsers(tx, actor));

  return (
    <>
      <PageHead
        backHref="/app/settings"
        title="ผู้ใช้และสิทธิ์"
        description="ตั้งชื่อสั้นสำหรับเข้าสู่ระบบ แล้วกำหนดบทบาทของแต่ละคน"
        action={
          <LinkButton href="/app/settings/users/new" icon={UserPlus}>
            เพิ่มผู้ใช้
          </LinkButton>
        }
      />
      <UsersDirectory
        users={users.map((user) => ({
          id: user.id,
          name: user.name,
          email: user.email,
          username: user.username,
          lineLinked: user.lineLinked,
          lineDisplayName: user.lineDisplayName,
          roles: user.roles,
        }))}
      />
    </>
  );
}

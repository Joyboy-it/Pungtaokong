import { ChevronRight, UserPlus } from "lucide-react";
import Link from "next/link";
import { withTransaction } from "@/lib/db";
import { can, listUsers } from "@/modules/identity";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { NoPermission } from "./NoPermission";
import { roleLabel } from "./labels";
import styles from "./users.module.css";

function initial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? [...trimmed][0] : "?";
}

export default async function UsersPage() {
  const actor = await requirePageActor();
  if (!can(actor, "users.manage")) return <NoPermission />;

  const users = await withTransaction((tx) => listUsers(tx, actor));
  const withoutRole = users.filter((user) => user.roles.length === 0).length;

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
      <p className={styles.count}>
        เจ้าหน้าที่ {users.length} คน
        {withoutRole > 0 ? ` · ยังไม่มีบทบาท ${withoutRole} คน` : ""}
      </p>
      {users.length === 0 ? (
        <p className={styles.empty}>ยังไม่มีผู้ใช้ กดเพิ่มผู้ใช้เพื่อเริ่มต้น</p>
      ) : (
        <ul className={styles.directory}>
          {users.map((user) => (
            <li key={user.id}>
              <Link href={`/app/settings/users/${user.id}`} className={styles.person}>
                <span className={styles.avatar} aria-hidden="true">
                  {initial(user.name)}
                </span>
                <span className={styles.identity}>
                  <strong>{user.name}</strong>
                  <span className={styles.handle}>{user.username ?? "ยังไม่ได้ตั้งชื่อผู้ใช้"}</span>
                  <span className={styles.email}>{user.email}</span>
                </span>
                <span className={styles.roles}>
                  {user.roles.length === 0 ? (
                    <span className={styles.badge}>ยังไม่มีบทบาท</span>
                  ) : (
                    user.roles.map((r) => (
                      <span key={r.role} className={styles.badge}>
                        {roleLabel(r.role)}
                        {r.approverTier !== null ? ` ระดับ ${r.approverTier}` : ""}
                      </span>
                    ))
                  )}
                </span>
                <ChevronRight className={styles.chevron} size={28} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

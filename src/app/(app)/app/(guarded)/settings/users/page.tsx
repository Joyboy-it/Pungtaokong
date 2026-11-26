import { ChevronRight, ShieldCheck, ShieldOff, UserPlus } from "lucide-react";
import Link from "next/link";
import { headers } from "next/headers";
import { withTransaction } from "@/lib/db";
import { can, listUsers } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { LinkButton } from "@/ui/LinkButton";
import { NoPermission } from "./NoPermission";
import { roleLabel } from "./labels";
import styles from "./users.module.css";

export default async function UsersPage() {
  const actor = await requireActor(await headers());
  if (!can(actor, "users.manage")) return <NoPermission />;

  const users = await withTransaction((tx) => listUsers(tx, actor));

  return (
    <>
      <h1>ผู้ใช้และสิทธิ์</h1>
      <div className={styles.toolbar}>
        <LinkButton href="/app/settings/users/new" icon={UserPlus}>
          เพิ่มผู้ใช้
        </LinkButton>
      </div>
      <ul className={styles.list}>
        {users.map((user) => (
          <li key={user.id}>
            <Link href={`/app/settings/users/${user.id}`} className={styles.row}>
              <span className={styles.main}>
                <strong>{user.name}</strong>
                <span className={styles.email}>{user.email}</span>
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
                <span className={styles.totp}>
                  {user.twoFactorEnabled ? (
                    <ShieldCheck size={24} aria-hidden="true" />
                  ) : (
                    <ShieldOff size={24} aria-hidden="true" />
                  )}
                  {user.twoFactorEnabled ? "เปิดการยืนยันตัวตนสองชั้นแล้ว" : "ยังไม่เปิดการยืนยันตัวตนสองชั้น"}
                </span>
              </span>
              <ChevronRight size={28} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

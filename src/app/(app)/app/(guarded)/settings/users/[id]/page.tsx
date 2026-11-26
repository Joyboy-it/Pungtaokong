import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { can, listUsers } from "@/modules/identity";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
import { NoPermission } from "../NoPermission";
import styles from "../users.module.css";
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
      <div className={styles.toolbar}>
        <LinkButton href="/app/settings/users" variant="secondary" icon={ArrowLeft}>
          ย้อนกลับ
        </LinkButton>
      </div>
      <RoleEditor user={{ id: user.id, name: user.name, email: user.email, roles: user.roles }} />
    </>
  );
}

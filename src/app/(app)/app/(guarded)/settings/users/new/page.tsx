import { ArrowLeft } from "lucide-react";
import { can } from "@/modules/identity";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
import { NoPermission } from "../NoPermission";
import styles from "../users.module.css";
import { NewUserForm } from "./NewUserForm";

export default async function NewUserPage() {
  const actor = await requirePageActor();
  if (!can(actor, "users.manage")) return <NoPermission />;
  return (
    <>
      <div className={styles.toolbar}>
        <LinkButton href="/app/settings/users" variant="secondary" icon={ArrowLeft}>
          ย้อนกลับ
        </LinkButton>
      </div>
      <NewUserForm />
    </>
  );
}

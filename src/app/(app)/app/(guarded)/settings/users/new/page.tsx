import { can } from "@/modules/identity";
import { Card } from "@/ui/Card";
import { requirePageActor } from "../../../../guard";
import { PageHead } from "../../../PageHead";
import { NoPermission } from "../NoPermission";
import { NewUserForm } from "./NewUserForm";

export default async function NewUserPage() {
  const actor = await requirePageActor();
  if (!can(actor, "users.manage")) return <NoPermission />;
  return (
    <>
      <PageHead
        backHref="/app/settings/users"
        title="เพิ่มผู้ใช้"
        description="ตั้งชื่อสั้นสำหรับเข้าสู่ระบบ แล้วไปกำหนดบทบาทในขั้นถัดไป"
      />
      <Card>
        <NewUserForm />
      </Card>
    </>
  );
}

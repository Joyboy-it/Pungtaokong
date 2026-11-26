import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../guard";
import { loadWizardOptions } from "../wizard-data";
import { ExpenseWizard } from "../[id]/edit/ExpenseWizard";

export default async function NewExpensePage() {
  const actor = await requirePageActor();
  if (!can(actor, "record.create")) {
    return (
      <>
        <h1>บันทึกรายจ่ายใหม่</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกรายจ่าย หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }
  const options = await withTransaction((tx) => loadWizardOptions(tx, actor));
  return <ExpenseWizard categories={options.categories} purposes={options.purposes} />;
}

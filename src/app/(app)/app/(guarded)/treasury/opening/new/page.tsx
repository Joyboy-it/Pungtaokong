import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { OpeningWizard } from "../OpeningWizard";

export default async function NewOpeningPage() {
  const actor = await requirePageActor();
  if (!can(actor, "record.create")) {
    return (
      <>
        <BackLink href="/app/treasury" />
        <h1>บันทึกยอดยกมา</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกยอดยกมา หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }
  const { accounts, purposes } = await withTransaction(async (tx) => ({
    accounts: await treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
    purposes: await treasury.listPurposes(tx, actor, { activeOnly: true }),
  }));
  return (
    <>
      <BackLink href="/app/treasury" />
      <OpeningWizard
        accounts={accounts.map(({ id, name }) => ({ id, name }))}
        purposes={purposes.map(({ id, name }) => ({ id, name }))}
      />
    </>
  );
}

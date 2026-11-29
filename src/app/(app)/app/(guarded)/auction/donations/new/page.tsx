import { withTransaction } from "@/lib/db";
import { donation } from "@/modules/donations";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { PageHead } from "../../../PageHead";
import { DonationForm } from "../DonationForm";

export default async function NewDonationPage() {
  const actor = await requirePageActor();
  if (!can(actor, "record.create")) {
    return (
      <>
        <PageHead backHref="/app/auction/donations" title="บันทึกบริจาค" description="กรอกข้อมูลแล้วส่งให้ผู้ตรวจก่อนลงบัญชี" />
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกบริจาค หน้านี้สำหรับผู้บันทึกรายการ</Banner>
      </>
    );
  }
  const data = await withTransaction(async (tx) => {
    const [donors, accounts] = await Promise.all([
      donation.donors.list(tx, actor, { page: 1 }),
      treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
    ]);
    return { donors: donors.rows, accounts };
  });

  return (
    <>
      <PageHead backHref="/app/auction/donations" title="บันทึกบริจาค" description="กรอกข้อมูลแล้วส่งให้ผู้ตรวจก่อนลงบัญชี" />
      <DonationForm
        donors={data.donors.map(({ id, name }) => ({ id, name }))}
        accounts={data.accounts.map(({ id, name, type }) => ({ id, name, type }))}
      />
    </>
  );
}

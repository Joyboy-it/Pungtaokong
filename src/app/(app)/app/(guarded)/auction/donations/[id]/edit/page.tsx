import { withTransaction } from "@/lib/db";
import { donation } from "@/modules/donations";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { PageHead } from "../../../../PageHead";
import { orNotFound, requireId } from "../../../access";
import { DonationForm } from "../../DonationForm";

export default async function EditDonationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const row = await donation.get(tx, actor, id);
      const [donors, accounts] = await Promise.all([
        donation.donors.list(tx, actor, { page: 1 }),
        treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
      ]);
      return { row, donors: donors.rows, accounts };
    }),
  );
  const draft = data.row.status === "draft" && !data.row.postedAt;
  const ownDraft = draft && can(actor, "record.create") && data.row.makerId === actor.id;
  const adminDraft = draft && can(actor, "treasury.manage") && !ownDraft;
  if (!ownDraft && !adminDraft) {
    return (
      <>
        <PageHead backHref={`/app/auction/donations/${id}`} title="แก้ไขบริจาค" description="แก้ได้เฉพาะรายการที่ยังเป็นร่าง" />
        <Banner tone="warning">
          {data.row.status === "posted" || data.row.postedAt
            ? "รายการที่ลงบัญชีแล้วแก้ทับไม่ได้ หากคีย์ผิดให้ยกเลิกรายการแล้วบันทึกใหม่"
            : "รายการที่ส่งตรวจสอบแล้วแก้ไม่ได้ ให้ผู้ตรวจกดส่งกลับแก้ไขก่อน จากนั้นผู้บันทึกหรือผู้ดูแลการเงินจึงแก้ได้"}
        </Banner>
      </>
    );
  }

  return (
    <>
      <PageHead
        backHref="/app/auction/donations"
        title="แก้ไขบริจาค"
        description={ownDraft ? "แก้ร่างแล้วส่งตรวจสอบใหม่" : "แก้ร่างที่คีย์ผิด แล้วยังไม่ส่งตรวจสอบ"}
      />
      <DonationForm
        draft={data.row}
        saveOnly={adminDraft}
        donors={data.donors.map(({ id: donorId, name }) => ({ id: donorId, name }))}
        accounts={data.accounts.map(({ id: accountId, name, type }) => ({ id: accountId, name, type }))}
      />
    </>
  );
}

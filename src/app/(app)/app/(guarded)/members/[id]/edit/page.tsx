import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { members } from "@/modules/members";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { PageHead } from "../../../PageHead";
import { requireId } from "../../../auction/access";
import { orNotFound } from "../../access";
import { SaleForm } from "../../SaleForm";

export default async function EditMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const row = await members.sales.get(tx, actor, id);
      const [codes, accounts] = await Promise.all([
        members.codes.available(tx, actor),
        treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
      ]);
      return { row, codes, accounts };
    }),
  );
  const draft = data.row.status === "draft" && !data.row.postedAt;
  const ownDraft = draft && can(actor, "record.create") && data.row.makerId === actor.id;
  const adminDraft = draft && can(actor, "treasury.manage") && !ownDraft;
  if (!ownDraft && !adminDraft) {
    return (
      <>
        <PageHead backHref={`/app/members/${id}`} title="แก้ไขสมาชิกและการจำหน่ายรหัส" description="แก้ได้เฉพาะรายการที่ยังเป็นร่าง" />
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
        backHref={`/app/members/${id}`}
        title="แก้ไขสมาชิกและการจำหน่ายรหัส"
        description={ownDraft ? "แก้ร่างแล้วส่งตรวจสอบใหม่" : "แก้รหัสหรือยอดเงินที่คีย์ผิด แล้วยังไม่ส่งตรวจสอบ"}
      />
      <SaleForm
        draft={data.row}
        saveOnly={adminDraft}
        codeChoices={data.codes}
        accounts={data.accounts.map(({ id: accountId, name, type }) => ({ id: accountId, name, type }))}
      />
    </>
  );
}

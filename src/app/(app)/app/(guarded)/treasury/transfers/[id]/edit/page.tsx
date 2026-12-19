import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { PageHead } from "../../../../PageHead";
import { TransferForm } from "../../TransferForm";

export default async function EditTransferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();

  const data = await withTransaction(async (tx) => {
    const detail = await treasury.transfers.get(tx, actor, id);
    if (!detail) return null;
    const [accounts, proofs] = await Promise.all([
      treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
      treasury.transfers.listProofs(tx, actor, id),
    ]);
    return { detail, accounts, proofs };
  });
  if (!data) notFound();

  const { detail, accounts, proofs } = data;
  if (detail.status !== "draft" || detail.makerId !== actor.id || !can(actor, "record.create")) {
    return (
      <>
        <PageHead backHref={`/app/treasury/transfers/${id}`} title="แก้ไขร่างโอนเงินระหว่างบัญชี" />
        <Banner tone="error">แก้ไขได้เฉพาะร่างรายการโอนเงินที่คุณเป็นผู้บันทึกเท่านั้น</Banner>
      </>
    );
  }

  return (
    <>
      <PageHead
        backHref={`/app/treasury/transfers/${id}`}
        title="แก้ไขร่างโอนเงินระหว่างบัญชี"
        description="ปรับรายละเอียดหรือแนบสลิปเพิ่มเติมก่อนส่งให้ผู้ตรวจสอบยืนยัน"
      />
      <TransferForm
        accounts={accounts.map(({ id: accId, name, type, bankName, accountNumber, balance }) => ({
          id: accId,
          name,
          type,
          bankName,
          accountNumber,
          balance,
        }))}
        draft={{
          id: detail.id,
          fromAccountId: detail.fromAccountId,
          toAccountId: detail.toAccountId,
          amount: detail.amount,
          transferredOn: detail.transferredOn,
          note: detail.note,
        }}
        proofs={proofs.map((p) => ({ id: p.id, fileName: p.fileName, kind: p.kind, size: p.size }))}
      />
    </>
  );
}

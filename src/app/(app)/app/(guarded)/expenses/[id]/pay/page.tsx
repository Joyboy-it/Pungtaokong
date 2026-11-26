import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ExpenseError, expenses } from "@/modules/expenses";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
import { PayWizard } from "./PayWizard";

export default async function PayExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();
  if (!can(actor, "record.post")) notFound();

  let data;
  try {
    data = await withTransaction(async (tx) => ({
      detail: await expenses.get(tx, actor, id),
      accounts: await treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
    }));
  } catch (error) {
    if (error instanceof ExpenseError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const { detail, accounts } = data;

  if (detail.status !== "approved") {
    return (
      <>
        <h1>จ่ายเงิน</h1>
        <Banner tone="warning">รายการนี้ยังไม่อยู่ในสถานะที่จ่ายเงินได้ จ่ายเงินได้เฉพาะรายจ่ายที่อนุมัติแล้วและยังไม่ได้จ่าย</Banner>
        <LinkButton href={`/app/expenses/${id}`} icon={ArrowLeft} variant="secondary">
          กลับไปดูรายการ
        </LinkButton>
      </>
    );
  }

  return (
    <>
      <PayWizard
        expenseId={id}
        payee={detail.payee ?? "ยังไม่ระบุผู้รับเงิน"}
        total={detail.total}
        expenseDate={detail.expenseDate}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, balance: a.balance }))}
        proofs={detail.files
          .filter((f) => f.kind === "payment_proof" && f.removedAt === null)
          .map((f) => ({ id: f.id, fileName: f.fileName, kind: f.kind, size: f.size }))}
      />
    </>
  );
}

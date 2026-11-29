import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ExpenseError, expenses } from "@/modules/expenses";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { loadWizardOptions } from "../../wizard-data";
import { ExpenseWizard } from "./ExpenseWizard";

export default async function EditExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();
  if (!can(actor, "record.create")) notFound();

  let data;
  try {
    data = await withTransaction(async (tx) => ({
      detail: await expenses.get(tx, actor, id),
      options: await loadWizardOptions(tx),
    }));
  } catch (error) {
    if (error instanceof ExpenseError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const { detail, options } = data;

  if (detail.makerId !== actor.id || detail.status !== "draft") {
    return (
      <>
        <BackLink href={`/app/expenses/${id}`} />
        <h1>แก้ไขร่างรายจ่าย</h1>
        <Banner tone="warning">แก้ไขได้เฉพาะร่างของคุณที่ยังไม่ได้ส่งตรวจสอบ รายการนี้แก้ไขไม่ได้แล้ว</Banner>
      </>
    );
  }

  return (
    <ExpenseWizard
      backHref={`/app/expenses/${id}`}
      categories={options.categories}
      draft={{
        id: detail.id,
        payee: detail.payee,
        vendorRef: detail.vendorRef,
        expenseDate: detail.expenseDate,
        backdatedReason: detail.backdatedReason,
        noEvidenceReason: detail.noEvidenceReason,
        lines: detail.lines.map((l) => ({
          categoryId: l.categoryId,
          description: l.description,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
        files: detail.files.map((f) => ({ id: f.id, fileName: f.fileName, kind: f.kind, size: f.size })),
      }}
    />
  );
}

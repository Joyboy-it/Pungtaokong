import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ExpenseError, expenses } from "@/modules/expenses";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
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
      options: await loadWizardOptions(tx, actor),
    }));
  } catch (error) {
    if (error instanceof ExpenseError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const { detail, options } = data;

  if (detail.makerId !== actor.id || detail.status !== "draft") {
    return (
      <>
        <h1>แก้ไขร่างรายจ่าย</h1>
        <Banner tone="warning">แก้ไขได้เฉพาะร่างของคุณที่ยังไม่ได้ส่งตรวจสอบ รายการนี้แก้ไขไม่ได้แล้ว</Banner>
        <LinkButton href={`/app/expenses/${id}`} icon={ArrowLeft} variant="secondary">
          กลับไปดูรายการ
        </LinkButton>
      </>
    );
  }

  return (
    <ExpenseWizard
      categories={options.categories}
      purposes={options.purposes}
      draft={{
        id: detail.id,
        payee: detail.payee,
        vendorRef: detail.vendorRef,
        expenseDate: detail.expenseDate,
        backdatedReason: detail.backdatedReason,
        purposeId: detail.purposeId,
        noEvidenceReason: detail.noEvidenceReason,
        lines: detail.lines.map((l) => ({ categoryId: l.categoryId, description: l.description, amount: l.amount })),
        files: detail.files.map((f) => ({ id: f.id, fileName: f.fileName, kind: f.kind, size: f.size })),
      }}
    />
  );
}

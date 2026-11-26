import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ExpenseError, expenses } from "@/modules/expenses";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../guard";
import { money } from "../../../format";
import { expenseView } from "../specs";
import { ReverseForm } from "./ReverseForm";

export default async function ReverseExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();

  let detail;
  try {
    detail = await withTransaction((tx) => expenses.get(tx, actor, id));
  } catch (error) {
    if (error instanceof ExpenseError && error.code === "NOT_FOUND") notFound();
    throw error;
  }

  if (!expenseView(actor, detail).canReverse) {
    return (
      <>
        <h1>ยกเลิกรายการจ่ายเงิน</h1>
        <Banner tone="warning">ยกเลิกรายการนี้ไม่ได้ เพราะรายการยังไม่ได้จ่ายเงิน มีคำขอยกเลิกอยู่แล้ว หรือคุณไม่มีสิทธิ์ขอยกเลิก</Banner>
        <LinkButton href={`/app/expenses/${id}`} icon={ArrowLeft} variant="secondary">
          กลับไปดูรายการ
        </LinkButton>
      </>
    );
  }

  return <ReverseForm expenseId={id} payee={detail.payee ?? "ยังไม่ระบุผู้รับเงิน"} total={money(detail.total)} />;
}

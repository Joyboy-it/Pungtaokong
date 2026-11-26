import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { LinkButton } from "@/ui/LinkButton";
import { requirePageActor } from "../../../../../guard";
import { OpeningWizard } from "../../OpeningWizard";

export default async function EditOpeningPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const actor = await requirePageActor();
  if (!can(actor, "record.create")) notFound();

  const data = await withTransaction(async (tx) => ({
    detail: await treasury.openingBalances.get(tx, actor, id),
    accounts: await treasury.listFinancialAccounts(tx, actor),
    purposes: await treasury.listPurposes(tx, actor, { activeOnly: true }),
  }));
  const { detail } = data;
  if (!detail) notFound();

  if (detail.makerId !== actor.id || detail.status !== "draft") {
    return (
      <>
        <h1>แก้ไขร่างยอดยกมา</h1>
        <Banner tone="warning">แก้ไขได้เฉพาะร่างของคุณที่ยังไม่ได้ส่งตรวจสอบ รายการนี้แก้ไขไม่ได้แล้ว</Banner>
        <LinkButton href={`/app/treasury/opening/${id}`} icon={ArrowLeft} variant="secondary">
          กลับไปดูรายการ
        </LinkButton>
      </>
    );
  }

  return (
    <OpeningWizard
      accounts={data.accounts.filter((a) => a.active || a.id === detail.financialAccountId).map(({ id: accountId, name }) => ({ id: accountId, name }))}
      purposes={data.purposes.map(({ id: purposeId, name }) => ({ id: purposeId, name }))}
      draft={{ id: detail.id, financialAccountId: detail.financialAccountId, asOf: detail.asOf, lines: detail.lines }}
    />
  );
}

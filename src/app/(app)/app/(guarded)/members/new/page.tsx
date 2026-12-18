import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { MemberError, members } from "@/modules/members";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { SaleForm } from "../SaleForm";

type Query = { member?: string | string[]; code?: string | string[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewMemberPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  const head = <PageHead backHref="/app/members" title="ลงทะเบียนและจำหน่ายรหัส" description="กรอกข้อมูลสมาชิกและยอดเงินในฟอร์มเดียว แล้วส่งให้ผู้ตรวจก่อนลงบัญชี" />;
  if (!can(actor, "record.create")) {
    return (
      <>
        {head}
        <Banner tone="error">คุณไม่มีสิทธิ์ลงทะเบียนสมาชิก หน้านี้สำหรับผู้บันทึกรายการ</Banner>
      </>
    );
  }
  const query = await searchParams;
  const memberParam = Array.isArray(query.member) ? query.member[0] : query.member;
  const codeParam = Array.isArray(query.code) ? query.code[0] : query.code;
  const stripped = codeParam && /^[0-9]{1,8}$/.test(codeParam) ? codeParam.replace(/^0+/, "") : "";
  const presetCode = /^[1-9][0-9]{0,7}$/.test(stripped) ? stripped : null;
  const data = await withTransaction(async (tx) => {
    const [accounts, preset] = await Promise.all([
      treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
      // ขายรหัสใหม่ให้สมาชิกเดิม ใช้ได้เมื่อสมาชิกนั้นยังไม่มีรหัส
      memberParam && UUID.test(memberParam)
        ? members.get(tx, actor, memberParam).catch((error: unknown) => {
            if (error instanceof MemberError && error.code === "NOT_FOUND") return null;
            throw error;
          })
        : Promise.resolve(null),
    ]);
    return { accounts, preset: preset && preset.code === null ? preset : null };
  });

  return (
    <>
      {head}
      <SaleForm
        {...(data.preset
          ? { presetMember: { id: data.preset.id, name: data.preset.name, phone: data.preset.phone, note: data.preset.note, photoVersion: data.preset.photoVersion } }
          : {})}
        {...(presetCode ? { presetCode } : {})}
        accounts={data.accounts.map(({ id, name, type }) => ({ id, name, type }))}
      />
    </>
  );
}

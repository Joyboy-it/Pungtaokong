import Decimal from "decimal.js";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { orNotFound } from "../../access";
import { WriteOffForm } from "../WriteOffForm";

export default async function NewWriteOffPage({ searchParams }: { searchParams: Promise<{ sale?: string | string[] }> }) {
  const actor = await requirePageActor();
  const raw = (await searchParams).sale;
  const saleId = z.string().uuid().safeParse(Array.isArray(raw) ? raw[0] : raw);

  if (!saleId.success) {
    return (
      <>
        <BackLink href="/app/auction/receivables" />
        <h1>ตัดหนี้สูญ</h1>
        <Banner tone="warning">เลือกยอดขายที่ต้องการตัดหนี้ก่อน เปิดยอดขายจากหน้าลูกหนี้ แล้วกด ตัดหนี้สูญ</Banner>
      </>
    );
  }
  const backHref = `/app/auction/sales/${saleId.data}`;
  if (!can(actor, "record.create")) {
    return (
      <>
        <BackLink href={backHref} />
        <h1>ตัดหนี้สูญ</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกการตัดหนี้สูญ หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const sale = await orNotFound(() => withTransaction((tx) => auction.sales.get(tx, actor, saleId.data)));
  if (sale.status !== "posted" || sale.reversed || new Decimal(sale.outstanding).lte(0)) {
    return (
      <>
        <BackLink href={backHref} />
        <h1>ตัดหนี้สูญ</h1>
        <Banner tone="warning">ตัดหนี้สูญได้เฉพาะยอดขายที่บันทึกบัญชีแล้ว ยังไม่ถูกยกเลิก และยังมียอดค้างชำระ</Banner>
      </>
    );
  }

  return (
    <>
      <BackLink href={backHref} />
      <WriteOffForm sale={{ id: sale.id, bidderName: sale.bidderName, outstanding: sale.outstanding }} />
    </>
  );
}

import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { AuctionError, auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { PageHead } from "../../../../PageHead";
import { OpeningSaleForm } from "./OpeningSaleForm";
import styles from "./opening-sale.module.css";

const uuid = z.string().uuid();
const DESCRIPTION = "บันทึกยอดค้างของผู้ประมูลที่มีอยู่ก่อนเริ่มใช้ระบบ";

export default async function NewOpeningSalePage({ searchParams }: { searchParams: Promise<{ bidder?: string | string[] }> }) {
  const actor = await requirePageActor();
  const raw = (await searchParams).bidder;
  const bidderParam = uuid.safeParse(Array.isArray(raw) ? raw[0] : raw);

  if (!can(actor, "record.create")) {
    return (
      <div className={styles.page}>
        <PageHead backHref="/app/auction" title="เพิ่มยอดขายยกมา" description={DESCRIPTION} />
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกยอดขายยกมา หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </div>
    );
  }

  const data = await withTransaction(async (tx) => {
    const recent = await auction.bidders.list(tx, actor, { page: 1 });
    let picked = null;
    if (bidderParam.success) {
      try {
        picked = await auction.bidders.get(tx, actor, bidderParam.data);
      } catch (error) {
        if (!(error instanceof AuctionError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN"))) throw error;
      }
    }
    return { recent: recent.rows.filter((row) => !row.anonymized), picked: picked && !picked.anonymized ? picked : null };
  });
  const choice = ({ id, code, name, phone }: { id: string; code: string; name: string; phone: string | null }) => ({ id, code, name, phone });

  return (
    <div className={styles.page}>
      <PageHead backHref="/app/auction" title="เพิ่มยอดขายยกมา" description={DESCRIPTION} />
      <OpeningSaleForm bidders={data.recent.map(choice)} initialBidder={data.picked ? choice(data.picked) : undefined} />
    </div>
  );
}

import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { AuctionError, auction } from "@/modules/auction";
import { treasury } from "@/modules/treasury";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { productPhotoUrl } from "../../products/photo-url";
import { SaleCounter } from "../SaleCounter";

type Query = { bidder?: string | string[] };
const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
const uuid = z.string().uuid();

export default async function NewSalePage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  const query = await searchParams;
  const bidderParam = uuid.safeParse(first(query.bidder));

  if (!can(actor, "record.create")) {
    return (
      <>
        <BackLink href="/app/auction" />
        <h1>เพิ่มยอดขาย</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกยอดขาย หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const data = await withTransaction(async (tx) => {
    const [recentBidders, activeProducts, accounts, frequentIds] = await Promise.all([
      auction.bidders.list(tx, actor, { page: 1 }),
      auction.products.listActive(tx, actor),
      treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
      auction.products.popularIds(tx, actor),
    ]);
    const pickedBidder = bidderParam.success ? await loadOrNull(() => auction.bidders.get(tx, actor, bidderParam.data)) : null;
    return {
      recentBidders: recentBidders.rows,
      products: activeProducts,
      frequentIds,
      cashAccounts: accounts.filter((account) => account.type === "cash").map(({ id: accountId, name }) => ({ id: accountId, name })),
      pickedBidder,
    };
  });

  const toChoice = ({ id, code, name, phone }: { id: string; code: string; name: string; phone: string | null }) => ({ id, code, name, phone });
  const usable = data.recentBidders.filter((row) => !row.anonymized);
  const picked = data.pickedBidder && !data.pickedBidder.anonymized ? toChoice(data.pickedBidder) : undefined;

  return (
    <SaleCounter
      backHref="/app/auction"
      bidders={usable.map(toChoice)}
      products={data.products.map(({ id: productId, code, name, location, salePrice, unit, stockQty, photoVersion }) => ({
        id: productId,
        code,
        name,
        location,
        salePrice,
        unit,
        stockQty,
        photoUrl: productPhotoUrl(productId, photoVersion),
      }))}
      cashAccounts={data.cashAccounts}
      frequentIds={data.frequentIds}
      initialBidder={picked}
    />
  );
}

/** ลิงก์ที่พาไปผู้ประมูลที่ไม่มี (หรือเปิดไม่ได้) ให้เริ่มฟอร์มเปล่า ไม่ใช่ 404 */
async function loadOrNull<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AuctionError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) return null;
    throw error;
  }
}

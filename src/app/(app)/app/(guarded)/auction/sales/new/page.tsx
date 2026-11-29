import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { AuctionError, auction } from "@/modules/auction";
import { treasury } from "@/modules/treasury";
import { can } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../guard";
import { BackLink } from "../../../BackLink";
import { SaleWizard } from "../[id]/edit/SaleWizard";

type Query = { event?: string | string[]; bidder?: string | string[] };
const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);
const uuid = z.string().uuid();

export default async function NewSalePage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requirePageActor();
  const query = await searchParams;
  const eventParam = uuid.safeParse(first(query.event));
  const bidderParam = uuid.safeParse(first(query.bidder));
  const back = eventParam.success ? `/app/auction/events/${eventParam.data}` : "/app/auction";

  if (!can(actor, "record.create")) {
    return (
      <>
        <BackLink href={back} />
        <h1>เพิ่มยอดขาย</h1>
        <Banner tone="error">คุณไม่มีสิทธิ์บันทึกยอดขาย หน้านี้สำหรับผู้บันทึกรายการ หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const data = await withTransaction(async (tx) => {
    const [recentEvents, recentBidders, productPage, accounts] = await Promise.all([
      auction.events.list(tx, actor, { page: 1 }),
      auction.bidders.list(tx, actor, { page: 1 }),
      auction.products.list(tx, actor, { status: "active", page: 1 }),
      treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
    ]);
    const pickedEvent = eventParam.success ? await loadOrNull(() => auction.events.get(tx, actor, eventParam.data)) : null;
    const pickedBidder = bidderParam.success ? await loadOrNull(() => auction.bidders.get(tx, actor, bidderParam.data)) : null;
    return {
      recentEvents: recentEvents.rows,
      recentBidders: recentBidders.rows,
      products: productPage.rows,
      cashAccounts: accounts.filter((account) => account.type === "cash").map(({ id: accountId, name }) => ({ id: accountId, name })),
      pickedEvent,
      pickedBidder,
    };
  });

  const events = [...(data.pickedEvent ? [data.pickedEvent] : []), ...data.recentEvents.filter((row) => row.id !== data.pickedEvent?.id)];
  const toChoice = ({ id, code, name, phone }: { id: string; code: string; name: string; phone: string | null }) => ({ id, code, name, phone });
  const usable = data.recentBidders.filter((row) => !row.anonymized);
  const picked = data.pickedBidder && !data.pickedBidder.anonymized ? toChoice(data.pickedBidder) : undefined;

  return (
    <>
      <BackLink href={back} />
      <SaleWizard
        events={events.map(({ id, name, heldOn }) => ({ id, name, heldOn }))}
        bidders={usable.map(toChoice)}
        products={data.products.map(({ id: productId, code, name, location, salePrice, unit, stockQty }) => ({ id: productId, code, name, location, salePrice, unit, stockQty }))}
        cashAccounts={data.cashAccounts}
        initialEventId={data.pickedEvent?.id}
        initialBidder={picked}
      />
    </>
  );
}

/** ลิงก์ที่พาไปรอบหรือผู้ประมูลที่ไม่มี (หรือเปิดไม่ได้) ให้เริ่มฟอร์มเปล่า ไม่ใช่ 404 */
async function loadOrNull<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AuctionError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) return null;
    throw error;
  }
}

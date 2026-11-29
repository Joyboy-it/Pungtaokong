import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { SaleWizard } from "./SaleWizard";

export default async function EditSalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const sale = await auction.sales.get(tx, actor, id);
      const event = sale.eventId ? await auction.events.get(tx, actor, sale.eventId) : null;
      const bidder = await auction.bidders.get(tx, actor, sale.bidderId);
      const [productPage, accounts] = await Promise.all([
        auction.products.list(tx, actor, { status: "active", page: 1 }),
        treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
      ]);
      return { sale, event, bidder, products: productPage.rows, accounts };
    }),
  );
  const { sale, event, bidder, products, accounts } = data;
  const known = new Map(products.map((product) => [product.id, product]));
  for (const item of sale.items) {
    if (item.productId && !known.has(item.productId)) {
      known.set(item.productId, {
        id: item.productId,
        code: item.productId.slice(0, 8),
        name: item.description,
        location: item.location,
        salePrice: item.price,
        cost: item.cost,
        stockQty: 0,
        unit: item.unit ?? "ชุด",
        status: "active",
        note: item.note,
      });
    }
  }

  if (!can(actor, "record.create") || sale.makerId !== actor.id || sale.status !== "draft" || sale.kind !== "sale" || !event) {
    return (
      <>
        <BackLink href={`/app/auction/sales/${id}`} />
        <h1>แก้ไขร่างยอดขาย</h1>
        <Banner tone="warning">แก้ไขได้เฉพาะร่างของคุณที่ยังไม่ได้ส่งตรวจสอบ รายการนี้แก้ไขไม่ได้แล้ว</Banner>
      </>
    );
  }

  return (
    <>
      <BackLink href={`/app/auction/sales/${id}`} />
      <SaleWizard
        events={[{ id: event.id, name: event.name, heldOn: event.heldOn }]}
        bidders={[]}
        products={[...known.values()].map(({ id: productId, code, name, location, salePrice, unit, stockQty }) => ({ id: productId, code, name, location, salePrice, unit, stockQty }))}
        cashAccounts={accounts.filter((account) => account.type === "cash").map(({ id: accountId, name }) => ({ id: accountId, name }))}
        draft={{
          id: sale.id,
          event: { id: event.id, name: event.name, heldOn: event.heldOn },
          bidder: { id: bidder.id, code: bidder.code, name: bidder.name, phone: bidder.phone },
          items: sale.items.map(({ productId, description, price, quantity, note }) => ({ productId, description, price, quantity, note })),
          dueOn: sale.dueOn,
          note: sale.note,
          settlement: sale.settlement ?? "installment",
          cashAccountId: sale.cashAccountId,
        }}
      />
    </>
  );
}

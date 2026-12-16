import { withTransaction } from "@/lib/db";
import { auction } from "@/modules/auction";
import { can } from "@/modules/identity";
import { treasury } from "@/modules/treasury";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../../../guard";
import { BackLink } from "../../../../BackLink";
import { orNotFound, requireId } from "../../../access";
import { productPhotoUrl } from "../../../products/photo-url";
import { SaleCounter } from "../../SaleCounter";

export default async function EditSalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  requireId(id);
  const actor = await requirePageActor();
  const data = await orNotFound(() =>
    withTransaction(async (tx) => {
      const sale = await auction.sales.get(tx, actor, id);
      const bidder = await auction.bidders.get(tx, actor, sale.bidderId);
      const [products, accounts, frequentIds] = await Promise.all([
        auction.products.listActive(tx, actor),
        treasury.listFinancialAccounts(tx, actor, { activeOnly: true }),
        auction.products.popularIds(tx, actor),
      ]);
      return { sale, bidder, products, accounts, frequentIds };
    }),
  );
  const { sale, bidder, products, accounts, frequentIds } = data;

  if (!can(actor, "record.create") || sale.makerId !== actor.id || sale.status !== "draft" || sale.kind !== "sale" || !sale.heldOn) {
    return (
      <>
        <BackLink href={`/app/auction/sales/${id}`} />
        <h1>แก้ไขร่างยอดขาย</h1>
        <Banner tone="warning">แก้ไขได้เฉพาะร่างของคุณที่ยังไม่ได้ส่งตรวจสอบ รายการนี้แก้ไขไม่ได้แล้ว</Banner>
      </>
    );
  }

  return (
    <SaleCounter
      backHref={`/app/auction/sales/${id}`}
      bidders={[]}
      products={products.map(({ id: productId, code, name, location, salePrice, unit, stockQty, photoVersion }) => ({
        id: productId,
        code,
        name,
        location,
        salePrice,
        unit,
        stockQty,
        photoUrl: productPhotoUrl(productId, photoVersion),
      }))}
      cashAccounts={accounts.filter((account) => account.type === "cash").map(({ id: accountId, name }) => ({ id: accountId, name }))}
      frequentIds={frequentIds}
      draft={{
        id: sale.id,
        heldOn: sale.heldOn,
        bidder: { id: bidder.id, code: bidder.code, name: bidder.name, phone: bidder.phone },
        items: sale.items.map(({ productId, description, location, price, quantity, note }) => ({ productId, description, location, price, quantity, note })),
        dueOn: sale.dueOn,
        note: sale.note,
        settlement: sale.settlement ?? "installment",
        cashAccountId: sale.cashAccountId,
      }}
    />
  );
}

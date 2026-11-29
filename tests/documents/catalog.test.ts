import { afterAll, describe, expect, it } from "vitest";
import { documents } from "@/modules/documents";
import { donation } from "@/modules/donations";
import { disconnect, withRollback } from "../helpers/db";
import { draftExpense, maker, pdf, tempDocumentStorage, world } from "../helpers/expenses";

tempDocumentStorage();

afterAll(async () => {
  await disconnect();
});

describe("documents.catalog", () => {
  it("shows the maker their donation slip under เงินบริจาค and hides it from someone else", () =>
    withRollback(async (tx) => {
      await world(tx);
      const by = maker();
      const { id } = await donation.createDraft(tx, by);
      await donation.saveDraft(tx, by, id, { amount: "100.00", method: "cash" });
      const { documentId } = await donation.attachProof(tx, by, id, { name: "สลิป.pdf", bytes: pdf() });

      const rows = await documents.catalog(tx, by);
      expect(rows).toEqual([
        expect.objectContaining({
          id: documentId,
          section: "income",
          category: "เงินบริจาค",
          fileName: "สลิป.pdf",
          href: `/app/auction/donations/${id}/proof/${documentId}`,
        }),
      ]);
      expect(rows[0]).not.toHaveProperty("storageKey");
      expect(await documents.catalog(tx, maker())).toEqual([]);
    }));

  it("hides a removed file and lists one expense file under every category name", () =>
    withRollback(async (tx) => {
      const w = await world(tx);
      const by = maker();
      const [first, second] = await Promise.all([
        tx.category.findUniqueOrThrow({ where: { id: w.categoryId }, select: { name: true } }),
        tx.category.findUniqueOrThrow({ where: { id: w.secondCategoryId }, select: { name: true } }),
      ]);
      const id = await draftExpense(tx, by, w, {
        lines: [
          { categoryId: w.categoryId, description: "ของ ก", amount: "10.00" },
          { categoryId: w.secondCategoryId, description: "ของ ข", amount: "20.00" },
        ],
      });
      const files = await documents.list(tx, "expense", id);
      expect(files).toHaveLength(1);

      const rows = await documents.catalog(tx, by);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.section).toBe("expense");
      expect(rows[0]?.category.split(", ")).toEqual([first.name, second.name].sort((a, b) => a.localeCompare(b, "th")));
      expect(rows[0]?.href).toBe(`/app/expenses/${id}/files/${files[0]?.id}`);

      await documents.remove(tx, by, files[0]?.id ?? "", "แนบผิดไฟล์");
      expect(await documents.catalog(tx, by)).toEqual([]);
    }));
});

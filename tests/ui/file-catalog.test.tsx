import { describe, expect, it } from "vitest";
import type { FileCatalogItem } from "@/modules/documents";
import { groupCatalog } from "@/app/(app)/app/(guarded)/files/group";

const item = (patch: Partial<FileCatalogItem> & Pick<FileCatalogItem, "section" | "category" | "fileName">): FileCatalogItem => ({
  id: patch.fileName,
  uploadedAt: patch.uploadedAt ?? new Date("2026-11-01T00:00:00Z"),
  href: patch.href ?? `/files/${patch.fileName}`,
  ...patch,
});

describe("groupCatalog", () => {
  it("puts income before expenses, sorts categories in Thai, and drops an empty section", () => {
    const sections = groupCatalog([
      item({ section: "expense", category: "ค่าน้ำ", fileName: "น้ำ.pdf" }),
      item({ section: "income", category: "รับชำระประมูล", fileName: "สลิป.pdf" }),
      item({ section: "income", category: "เงินทั่วไป", fileName: "ทั่วไป.pdf" }),
    ]);
    expect(sections.map((section) => section.section)).toEqual(["income", "expense"]);
    expect(sections[0]?.groups.map((group) => group.category)).toEqual(["เงินทั่วไป", "รับชำระประมูล"]);
    expect(sections[1]?.groups).toHaveLength(1);
  });

  it("renders nothing to group when there are no files", () => {
    expect(groupCatalog([])).toEqual([]);
  });
});

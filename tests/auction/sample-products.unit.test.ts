import { describe, expect, it } from "vitest";
import { sampleProducts } from "../../scripts/seed-auction-products/data";

describe("sample auction products", () => {
  const rows = sampleProducts();

  it("lists P001 through P033 once each", () => {
    expect(rows.map((row) => row.code)).toEqual(Array.from({ length: 33 }, (_, index) => `P${String(index + 1).padStart(3, "0")}`));
  });

  it("drops wrapping parentheses and treats ว่าง as no location", () => {
    const byCode = new Map(rows.map((row) => [row.code, row]));
    expect(byCode.get("P002")?.location).toBe("เทวดาฟ้าดิน");
    expect(byCode.get("P010")?.location).toBe("อั่งฮู้ซื่อกง");
    expect(byCode.get("P023")?.location).toBe("อั่งฮู้ซือกง");
    expect(byCode.get("P026")?.location).toBe("เล่าปี่เถากง");
    expect(byCode.get("P032")).toMatchObject({ name: "โคมไฟหน้า ศาล", location: "หน้าศาล" });
    for (const code of ["P017", "P018", "P019", "P020", "P021", "P022"]) {
      expect(byCode.get(code)?.location, code).toBeUndefined();
    }
    for (const row of rows) expect(row.location ?? "").not.toMatch(/[()]/);
  });

  it("keeps the sheet prices, costs, quantities, unit and active status", () => {
    expect(rows[0]).toMatchObject({ name: "ล๊อตเตอร์รี่", salePrice: "0", cost: "80", stockQty: 400, unit: "ชุด", status: "active" });
    expect(rows.find((row) => row.code === "P023")).toMatchObject({ cost: "100", stockQty: 10 });
    expect(rows.find((row) => row.code === "P028")).toMatchObject({ cost: "0", stockQty: 0, status: "active" });
    for (const row of rows) {
      expect(row.unit).toBe("ชุด");
      expect(row.status).toBe("active");
      expect(row.salePrice).toMatch(/^\d+(\.\d{1,2})?$/);
      expect(row.cost).toMatch(/^\d+(\.\d{1,2})?$/);
    }
  });
});

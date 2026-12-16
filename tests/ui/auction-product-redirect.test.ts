import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import EditProductPage from "@/app/(app)/app/(guarded)/auction/products/[id]/edit/page";
import ProductPage from "@/app/(app)/app/(guarded)/auction/products/[id]/page";

describe("old product pages", () => {
  it("send the detail page back to the table", () => {
    expect(() => ProductPage()).toThrow("REDIRECT /app/auction/products");
  });

  it("send the edit page back to the table", () => {
    expect(() => EditProductPage()).toThrow("REDIRECT /app/auction/products");
  });
});

// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/app/(public)/(site)/site-data", async () => (await import("../helpers/site-fixtures")).siteDataMock());

import ProductsPage from "@/app/(public)/(site)/products/page";
import ProductDetailPage from "@/app/(public)/(site)/products/[slug]/page";
import { resolveConfig } from "@/app/(public)/(site)/config";
import * as data from "@/app/(public)/(site)/site-data";
import { PRODUCTS, page } from "../helpers/site-fixtures";

afterEach(cleanup);

describe("public products pages", () => {
  it("lists products with filter links for all, new products and categories", async () => {
    render(await ProductsPage());
    const filterNav = screen.getByRole("navigation", { name: "กรองรายการสินค้า" });
    expect(within(filterNav).getByRole("link", { name: "ทั้งหมด" }).getAttribute("aria-current")).toBe("page");
    expect(within(filterNav).getByRole("link", { name: "สินค้าใหม่" }).getAttribute("href")).toBe("/products?filter=new");
    expect(within(filterNav).getByRole("link", { name: "ของที่ระลึก" }).getAttribute("href")).toBe(
      `/products?category=${encodeURIComponent("ของที่ระลึก")}`,
    );
    expect(screen.getByRole("link", { name: /แก้วเก็บอุณหภูมิ/ }).getAttribute("href")).toBe("/products/pr1");
    expect(screen.getByRole("link", { name: /ถุงผ้าแคนวาส/ }).getAttribute("href")).toBe("/products/pr2");
  });

  it("filters to new products and preserves the filter query in pagination", async () => {
    vi.mocked(data.getProductsPage).mockResolvedValueOnce({ ...page([PRODUCTS[0]]), total: 24, page: 1, pageSize: 12 });
    render(await ProductsPage({ searchParams: Promise.resolve({ filter: "new" }) }));
    expect(screen.getByRole("heading", { name: "สินค้าใหม่", level: 1 })).toBeTruthy();
    expect(screen.getByRole("link", { name: "หน้าถัดไป" }).getAttribute("href")).toBe("/products?filter=new&page=2");
  });

  it("shows a prefilled LINE OA order button on an in-stock product when LINE OA is configured", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ contact: { address: "", phone: "02-123-4567", email: "", hours: "", lineOa: "@pungtaokong", mapUrl: null } }),
    );
    render(await ProductDetailPage({ params: Promise.resolve({ slug: "pr1" }) }));
    const orderLink = screen.getByRole("link", { name: "สั่งซื้อผ่าน LINE" });
    expect(orderLink.getAttribute("href")).toContain("https://line.me/R/oaMessage/%40pungtaokong/?");
    expect(decodeURIComponent(orderLink.getAttribute("href") ?? "")).toContain("แก้วเก็บอุณหภูมิ");
    expect(decodeURIComponent(orderLink.getAttribute("href") ?? "")).toContain("SJ-001");
    expect(orderLink.getAttribute("target")).toBe("_blank");
    expect(orderLink.getAttribute("rel")).toContain("noopener");
    expect(document.body.textContent).toContain("พร้อมจำหน่าย");
    expect(document.body.textContent).toContain("350.00 บาท");
    expect(document.body.textContent).toContain("02-123-4567");
  });

  it("shows an inquiry LINE button for an out-of-stock product", async () => {
    vi.mocked(data.getConfig).mockResolvedValueOnce(
      resolveConfig({ contact: { address: "", phone: "", email: "", hours: "", lineOa: "@pungtaokong", mapUrl: null } }),
    );
    render(await ProductDetailPage({ params: Promise.resolve({ slug: "pr2" }) }));
    const inquiryLink = screen.getByRole("link", { name: "สอบถามสินค้าผ่าน LINE" });
    expect(decodeURIComponent(inquiryLink.getAttribute("href") ?? "")).toContain("สอบถามสินค้า: ถุงผ้าแคนวาส");
    expect(document.body.textContent).toContain("สินค้าหมดชั่วคราว");
  });

  it("falls back to the contact page when LINE OA is not configured", async () => {
    render(await ProductDetailPage({ params: Promise.resolve({ slug: "pr1" }) }));
    expect(screen.getByRole("link", { name: "ติดต่อสอบถามและสั่งซื้อ" }).getAttribute("href")).toBe("/contact");
    expect(screen.queryByRole("link", { name: /ผ่าน LINE/ })).toBeNull();
  });

  it("returns 404 when the product slug is not found", async () => {
    await expect(ProductDetailPage({ params: Promise.resolve({ slug: "missing" }) })).rejects.toThrow("NOT_FOUND");
  });
});

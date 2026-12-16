// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  list: vi.fn(),
  locations: vi.fn(),
  requirePageActor: vi.fn(),
  updateProductAction: vi.fn(),
  createProductAction: vi.fn(),
  removeProductAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push, replace: vi.fn() }),
  usePathname: () => "/app/auction/products",
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  withTransaction: async (fn: (tx: unknown) => unknown) => fn({}),
}));
vi.mock("@/app/(app)/app/guard", () => ({ requirePageActor: mocks.requirePageActor }));
vi.mock("@/modules/auction", () => ({
  AuctionError: class extends Error {},
  auction: { products: { list: mocks.list, locations: mocks.locations } },
}));
vi.mock("@/app/(app)/app/(guarded)/auction/actions", () => ({
  updateProductAction: mocks.updateProductAction,
  createProductAction: mocks.createProductAction,
  removeProductAction: mocks.removeProductAction,
}));

import ProductsPage from "@/app/(app)/app/(guarded)/auction/products/page";
import { ProductEditButton } from "@/app/(app)/app/(guarded)/auction/products/ProductEditButton";

const MAKER = { id: "u1", roles: ["maker"] };
const CHECKER = { id: "u2", roles: ["checker"] };
const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";

const row = (patch: Record<string, unknown>) => ({
  id: ID1,
  code: "P001",
  name: "พระบูชา",
  location: "เจ้าที่",
  salePrice: "0.00",
  cost: "0.00",
  stockQty: 0,
  unit: "ชุด",
  status: "active",
  note: "ของขวัญ",
  photoVersion: null,
  ...patch,
});

const ROWS = [
  row({ photoVersion: "ver1" }),
  row({ id: ID2, code: "P002", name: "แจกัน", location: null, status: "inactive", note: null }),
];

async function renderPage() {
  render(await ProductsPage({ searchParams: Promise.resolve({}) }));
}

const table = () => screen.getByRole("table");
const cards = (container: HTMLElement) => container.querySelector<HTMLElement>("[data-view='cards']") as HTMLElement;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePageActor.mockResolvedValue(MAKER);
  mocks.list.mockResolvedValue({ rows: ROWS, total: 2, counts: { all: 2, active: 1, inactive: 1 } });
  mocks.locations.mockResolvedValue(["เจ้าที่"]);
  mocks.updateProductAction.mockResolvedValue({ ok: true });
  mocks.removeProductAction.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("products table", () => {
  it("has a column each for code, name, for, status, photo and the edit button", async () => {
    await renderPage();
    const heads = within(table()).getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(heads).toEqual(["รหัสสินค้า", "ชื่อสินค้า", "สำหรับ", "สถานะ", "รูป", "จัดการ"]);
  });

  it("puts each value in its own cell and shows the name as plain text", async () => {
    await renderPage();
    const first = within(table()).getByText("P001").closest("tr") as HTMLElement;
    const cells = within(first).getAllByRole("cell");
    expect(cells[0]?.textContent).toBe("P001");
    expect(cells[1]?.textContent).toBe("พระบูชา");
    expect(cells[2]?.textContent).toBe("เจ้าที่");
    expect(cells[3]?.textContent).toContain("ใช้งาน");
    const second = within(table()).getByText("P002").closest("tr") as HTMLElement;
    expect(within(second).getAllByRole("cell")[2]?.textContent).toBe("ไม่ระบุ");
    expect(within(second).getAllByRole("cell")[3]?.textContent).toContain("หยุดใช้งาน");
    expect(within(table()).queryByRole("link", { name: "พระบูชา" })).toBeNull();
  });

  it("does not link to any product page and keeps the note out of the table", async () => {
    await renderPage();
    const hrefs = screen.queryAllByRole("link").map((link) => link.getAttribute("href") ?? "");
    expect(hrefs.some((href) => href.includes(ID1) || href.includes(ID2))).toBe(false);
    expect(table().textContent).not.toContain("ของขวัญ");
  });

  it("shows the thumbnail when a product has a photo and a box icon when it has none", async () => {
    await renderPage();
    const first = within(table()).getByText("P001").closest("tr") as HTMLElement;
    const photo = first.querySelector("img");
    expect(photo?.getAttribute("src")).toBe(`/app/auction/products/${ID1}/photo?v=ver1`);
    expect(photo?.getAttribute("alt")).toBe("รูปของ พระบูชา");
    const second = within(table()).getByText("P002").closest("tr") as HTMLElement;
    expect(second.querySelector("img")).toBeNull();
    expect(second.querySelector("svg[data-no-photo]")).not.toBeNull();
  });

  it("gives every row an edit button named after its product", async () => {
    await renderPage();
    expect(within(table()).getByRole("button", { name: "แก้ไข พระบูชา" })).toBeTruthy();
    expect(within(table()).getByRole("button", { name: "แก้ไข แจกัน" })).toBeTruthy();
  });

  it("repeats code, name, for, status, photo and the edit button on the phone cards", async () => {
    render(await ProductsPage({ searchParams: Promise.resolve({}) }));
    const list = cards(document.body);
    expect(list).not.toBeNull();
    const card = within(list).getByText("พระบูชา").closest("[data-card]") as HTMLElement;
    expect(card.textContent).toContain("P001");
    expect(card.textContent).toContain("เจ้าที่");
    expect(card.textContent).toContain("ใช้งาน");
    expect(card.querySelector("img")?.getAttribute("src")).toBe(`/app/auction/products/${ID1}/photo?v=ver1`);
    expect(within(card).getByRole("button", { name: "แก้ไข พระบูชา" })).toBeTruthy();
    expect(card.querySelector("a")).toBeNull();
  });

  it("hides the edit buttons and the add row from a role that cannot record", async () => {
    mocks.requirePageActor.mockResolvedValue(CHECKER);
    await renderPage();
    expect(screen.queryByRole("button", { name: /^แก้ไข/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "เพิ่มสินค้า" })).toBeNull();
    expect(within(table()).getByText("P001")).toBeTruthy();
  });

  it("keeps the add row to name and for only", async () => {
    await renderPage();
    expect(screen.getByRole("textbox", { name: "ชื่อสินค้า" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "สำหรับ" })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: /ราคา|หน่วย|ต้นทุน/ })).toBeNull();
  });
});

const PRODUCT = { id: ID1, code: "P001", name: "พระบูชา", location: "เจ้าที่", status: "active" as const, note: "ของขวัญ", photoVersion: null as string | null };

function renderButton(product = PRODUCT) {
  return render(<ProductEditButton product={product} locations={["เจ้าที่", "เทวดาฟ้าดิน"]} />);
}
const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "แก้ไข พระบูชา" }));
  return screen.getByRole("dialog", { name: "แก้ไขสินค้า P001" });
};
const png = () => new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2])], "pic.png", { type: "image/png" });

describe("product edit dialog", () => {
  it("opens on the same page with code, name, for, status and note filled in", async () => {
    const user = userEvent.setup();
    renderButton();
    expect(screen.queryByRole("dialog")).toBeNull();
    const dialog = await openDialog(user);
    expect((within(dialog).getByLabelText("รหัสสินค้า") as HTMLInputElement).value).toBe("P001");
    expect((within(dialog).getByLabelText("ชื่อสินค้า") as HTMLInputElement).value).toBe("พระบูชา");
    expect((within(dialog).getByLabelText("สำหรับ") as HTMLInputElement).value).toBe("เจ้าที่");
    expect((within(dialog).getByLabelText("หมายเหตุ") as HTMLInputElement).value).toBe("ของขวัญ");
    expect((within(dialog).getByRole("radio", { name: /^ใช้งาน/ }) as HTMLInputElement).checked).toBe(true);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("saves the changes, closes the dialog and refreshes the table without changing page", async () => {
    const user = userEvent.setup();
    renderButton();
    const dialog = await openDialog(user);
    const name = within(dialog).getByLabelText("ชื่อสินค้า");
    await user.clear(name);
    await user.type(name, "พระบูชาองค์ใหญ่");
    await user.click(within(dialog).getByRole("radio", { name: /^หยุดใช้งาน/ }));
    await user.click(within(dialog).getByRole("button", { name: "บันทึกสินค้า" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.updateProductAction).toHaveBeenCalledWith({
      id: ID1,
      code: "P001",
      name: "พระบูชาองค์ใหญ่",
      location: "เจ้าที่",
      note: "ของขวัญ",
      status: "inactive",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("asks for a name and a code before saving", async () => {
    const user = userEvent.setup();
    renderButton();
    const dialog = await openDialog(user);
    await user.clear(within(dialog).getByLabelText("ชื่อสินค้า"));
    await user.clear(within(dialog).getByLabelText("รหัสสินค้า"));
    await user.click(within(dialog).getByRole("button", { name: "บันทึกสินค้า" }));
    expect(within(dialog).getAllByText("กรุณากรอกชื่อสินค้า").length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText("กรุณากรอกรหัสสินค้า").length).toBeGreaterThan(0);
    expect(mocks.updateProductAction).not.toHaveBeenCalled();
  });

  it("keeps the dialog open and shows the reason when saving fails", async () => {
    const user = userEvent.setup();
    mocks.updateProductAction.mockResolvedValue({ ok: false, message: "รหัสสินค้านี้ถูกใช้แล้ว" });
    renderButton();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "บันทึกสินค้า" }));
    expect(await within(dialog).findByText("รหัสสินค้านี้ถูกใช้แล้ว")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("closes without saving on cancel or Escape and returns focus to the edit button", async () => {
    const user = userEvent.setup();
    renderButton();
    let dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "ยกเลิก" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "แก้ไข พระบูชา" }));
    dialog = await openDialog(user);
    await user.keyboard("{Escape}");
    expect(dialog.isConnected).toBe(false);
    expect(mocks.updateProductAction).not.toHaveBeenCalled();
  });

  it("uploads the chosen photo at once, shows it and refreshes the table", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => Response.json({ ok: true, photoVersion: "ver9" }));
    vi.stubGlobal("fetch", fetchMock);
    renderButton();
    const dialog = await openDialog(user);
    expect(dialog.querySelector("img")).toBeNull();
    await user.upload(within(dialog).getByLabelText("เลือกรูปสินค้า"), png());
    await waitFor(() => expect(dialog.querySelector("img")?.getAttribute("src")).toBe(`/app/auction/products/${ID1}/photo?v=ver9`));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/app/auction/products/${ID1}/photo`);
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
    expect(mocks.refresh).toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("shows the server's reason when the upload fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: false, message: "ไฟล์ใหญ่เกิน 10 MB" }, { status: 413 })));
    renderButton();
    const dialog = await openDialog(user);
    await user.upload(within(dialog).getByLabelText("เลือกรูปสินค้า"), png());
    expect(await within(dialog).findByText("ไฟล์ใหญ่เกิน 10 MB")).toBeTruthy();
    expect(dialog.querySelector("img")).toBeNull();
  });

  it("refuses a file that is not JPEG or PNG, or is over 10 MB, without sending it", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderButton();
    const dialog = await openDialog(user);
    const input = within(dialog).getByLabelText("เลือกรูปสินค้า");
    await user.upload(input, new File(["GIF89a"], "a.gif", { type: "image/gif" }));
    expect(within(dialog).getByText("รับเฉพาะรูป JPEG หรือ PNG")).toBeTruthy();
    const big = new File([new Uint8Array(1)], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 10 * 1024 * 1024 + 1 });
    await user.upload(input, big);
    expect(within(dialog).getByText("รูปใหญ่เกิน 10 MB กรุณาเลือกรูปที่เล็กกว่านี้")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("removes an existing photo and goes back to the box icon", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    renderButton({ ...PRODUCT, photoVersion: "ver1" });
    const dialog = await openDialog(user);
    expect(dialog.querySelector("img")?.getAttribute("src")).toBe(`/app/auction/products/${ID1}/photo?v=ver1`);
    await user.click(within(dialog).getByRole("button", { name: "ลบรูป" }));
    await waitFor(() => expect(dialog.querySelector("img")).toBeNull());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/app/auction/products/${ID1}/photo`);
    expect(init.method).toBe("DELETE");
    expect(within(dialog).queryByRole("button", { name: "ลบรูป" })).toBeNull();
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("deletes an unused product after confirmation and returns to the refreshed table", async () => {
    const user = userEvent.setup();
    renderButton();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "ลบสินค้า" }));
    await user.click(screen.getByRole("button", { name: "ยืนยันลบสินค้า" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.removeProductAction).toHaveBeenCalledWith({ id: ID1 });
    expect(mocks.refresh).toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

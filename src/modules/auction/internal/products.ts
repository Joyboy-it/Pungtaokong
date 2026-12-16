import type { Tx } from "@/lib/db";
import { MoneyError, parseMoney, toDb } from "@/lib/money";
import { record } from "@/modules/audit";
import { images } from "@/modules/documents";
import type { Actor } from "@/modules/identity";
import { assertCanSee, assertMaker, clean, pageOf } from "./access";
import { AuctionError } from "./errors";
import { PAGE_SIZE } from "./types";
import type { ProductInput, ProductRow, ProductStatus } from "./types";

const STATUSES: readonly ProductStatus[] = ["active", "inactive"];

function money(value: string, field: string, allowZero: boolean): string {
  let amount;
  try {
    amount = parseMoney(value);
  } catch (error) {
    if (error instanceof MoneyError) throw new AuctionError("AMOUNT_INVALID", "Invalid amount", [field]);
    throw error;
  }
  if (amount.lt(0) || (!allowZero && amount.lte(0))) throw new AuctionError("AMOUNT_INVALID", "The amount must not be negative", [field]);
  return toDb(amount);
}

function stockOf(value: number | undefined): number {
  const qty = value ?? 0;
  if (!Number.isInteger(qty) || qty < 0) throw new AuctionError("AMOUNT_INVALID", "Stock must be a whole number that is not negative", ["stockQty"]);
  return qty;
}

function required(value: string | undefined, field: string): string {
  const text = clean(value);
  if (text === null) throw new AuctionError("INCOMPLETE", `Missing ${field}`, [field]);
  return text;
}

function statusOf(value: ProductStatus | undefined): ProductStatus {
  const status = value ?? "active";
  if (!STATUSES.includes(status)) throw new AuctionError("INVALID", "Unknown product status", ["status"]);
  return status;
}

function toRow(row: {
  id: string;
  code: string;
  name: string;
  location: string | null;
  salePrice: { toFixed(digits: number): string };
  cost: { toFixed(digits: number): string };
  stockQty: number;
  unit: string;
  status: string;
  note: string | null;
  photoKey: string | null;
}): ProductRow {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    location: row.location,
    salePrice: row.salePrice.toFixed(2),
    cost: row.cost.toFixed(2),
    stockQty: row.stockQty,
    unit: row.unit,
    status: row.status as ProductStatus,
    note: row.note,
    photoVersion: versionOf(row.photoKey),
  };
}

/** ส่วนท้ายของ key (UUID สุ่มของไฟล์) เปลี่ยนทุกครั้งที่อัปโหลดใหม่ จึงใช้เป็นเลขรุ่นของรูปได้ */
function versionOf(key: string | null): string | null {
  return key ? (key.split("/").pop() ?? null) : null;
}

async function taken(error: unknown): Promise<never> {
  if (typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002") {
    throw new AuctionError("PRODUCT_CODE_TAKEN", "This product code is already used", ["code"]);
  }
  throw error;
}

/** รหัสถัดไปของทะเบียน ล็อกระหว่างทำรายการเพื่อไม่ให้ออกเลขซ้ำ */
async function nextCode(tx: Tx): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('auction.product_code'))`;
  const rows = await tx.$queryRaw<{ code: string }[]>`
    SELECT code FROM auction_products
    WHERE code ~ '^P[0-9]+$'
    ORDER BY length(code) DESC, code DESC
    LIMIT 1
  `;
  const current = rows[0] ? Number(rows[0].code.slice(1)) : 0;
  const next = Number.isSafeInteger(current) ? current + 1 : 1;
  return `P${String(next).padStart(3, "0")}`;
}

export async function create(tx: Tx, by: Actor, i: ProductInput): Promise<{ id: string; code: string }> {
  assertMaker(by, "create a product");
  const data = {
    code: clean(i.code) ?? (await nextCode(tx)),
    name: required(i.name, "name"),
    location: clean(i.location),
    salePrice: money(i.salePrice, "salePrice", true),
    cost: money(i.cost ?? "0", "cost", true),
    stockQty: stockOf(i.stockQty),
    unit: clean(i.unit) ?? "ชุด",
    status: statusOf(i.status),
    note: clean(i.note),
    createdBy: by.id,
  };
  await tx.$executeRaw`SAVEPOINT auction_product_write`;
  try {
    const row = await tx.auctionProduct.create({ data, select: { id: true } });
    await tx.$executeRaw`RELEASE SAVEPOINT auction_product_write`;
    await record(tx, { actorId: by.id, entityType: "auction_product", entityId: row.id, action: "create", after: { code: data.code, name: data.name, salePrice: data.salePrice, cost: data.cost, stockQty: data.stockQty, status: data.status } });
    return { id: row.id, code: data.code };
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT auction_product_write`;
    return taken(error);
  }
}

export async function update(tx: Tx, by: Actor, id: string, patch: Partial<ProductInput>): Promise<void> {
  assertMaker(by, "change a product");
  const row = await tx.auctionProduct.findUnique({ where: { id } });
  if (!row) throw new AuctionError("NOT_FOUND", `Product ${id} not found`);

  const data: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const set = (key: string, beforeValue: unknown, afterValue: unknown) => {
    data[key] = afterValue;
    before[key] = beforeValue;
    after[key] = afterValue;
  };
  if (patch.code !== undefined) set("code", row.code, required(patch.code, "code"));
  if (patch.name !== undefined) set("name", row.name, required(patch.name, "name"));
  if (patch.location !== undefined) set("location", row.location, clean(patch.location));
  if (patch.salePrice !== undefined) set("salePrice", row.salePrice.toFixed(2), money(patch.salePrice, "salePrice", true));
  if (patch.cost !== undefined) set("cost", row.cost.toFixed(2), money(patch.cost, "cost", true));
  if (patch.stockQty !== undefined) set("stockQty", row.stockQty, stockOf(patch.stockQty));
  if (patch.unit !== undefined) set("unit", row.unit, required(patch.unit, "unit"));
  if (patch.status !== undefined) set("status", row.status, statusOf(patch.status));
  if (patch.note !== undefined) set("note", row.note, clean(patch.note));
  if (Object.keys(data).length === 0) return;

  await tx.$executeRaw`SAVEPOINT auction_product_write`;
  try {
    await tx.auctionProduct.update({ where: { id }, data });
    await tx.$executeRaw`RELEASE SAVEPOINT auction_product_write`;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT auction_product_write`;
    return taken(error);
  }
  await record(tx, { actorId: by.id, entityType: "auction_product", entityId: id, action: "update", before, after });
}

/** ตั้งหรือเปลี่ยนรูปของสินค้า (หนึ่งรูปต่อสินค้า) ไฟล์เก่ายังอยู่ในที่เก็บไฟล์แต่ไม่มีแถวอ้างถึงแล้ว */
export async function setPhoto(tx: Tx, by: Actor, id: string, file: { bytes: Uint8Array }): Promise<{ version: string }> {
  assertMaker(by, "change a product photo");
  const row = await tx.auctionProduct.findUnique({ where: { id }, select: { photoKey: true, photoMime: true } });
  if (!row) throw new AuctionError("NOT_FOUND", `Product ${id} not found`);
  const stored = await images.store(file.bytes);
  await tx.auctionProduct.update({ where: { id }, data: { photoKey: stored.key, photoMime: stored.mime } });
  await record(tx, {
    actorId: by.id,
    entityType: "auction_product",
    entityId: id,
    action: "photo_set",
    before: { photo: row.photoKey ? { mime: row.photoMime } : null },
    after: { photo: { mime: stored.mime, size: file.bytes.byteLength } },
  });
  return { version: versionOf(stored.key) as string };
}

export async function removePhoto(tx: Tx, by: Actor, id: string): Promise<void> {
  assertMaker(by, "remove a product photo");
  const row = await tx.auctionProduct.findUnique({ where: { id }, select: { photoKey: true, photoMime: true } });
  if (!row) throw new AuctionError("NOT_FOUND", `Product ${id} not found`);
  if (!row.photoKey) return;
  await tx.auctionProduct.update({ where: { id }, data: { photoKey: null, photoMime: null } });
  await record(tx, {
    actorId: by.id,
    entityType: "auction_product",
    entityId: id,
    action: "photo_remove",
    before: { photo: { mime: row.photoMime } },
    after: { photo: null },
  });
}

/** อ่านรูปสินค้าที่หน้าจอใช้ (สำเนาย่อ) สิทธิ์เดียวกับการดูทะเบียนสินค้า ไม่ลง audit เพราะรูปเดียวกันถูกโหลดซ้ำตามทุกหน้าที่แสดงสินค้า */
export async function openPhoto(tx: Tx, actor: Actor, id: string): Promise<{ mime: string; bytes: Uint8Array }> {
  assertCanSee(actor, "Product");
  const row = await tx.auctionProduct.findUnique({ where: { id }, select: { photoKey: true, photoMime: true } });
  if (!row?.photoKey || !row.photoMime) throw new AuctionError("NOT_FOUND", `Product ${id} has no photo`);
  return images.readDisplay(row.photoKey);
}

export async function get(tx: Tx, actor: Actor, id: string): Promise<ProductRow> {
  assertCanSee(actor, "Product");
  const row = await tx.auctionProduct.findUnique({ where: { id } });
  if (!row) throw new AuctionError("NOT_FOUND", `Product ${id} not found`);
  return toRow(row);
}

export async function list(
  tx: Tx,
  actor: Actor,
  f: { q?: string; status?: ProductStatus; page?: number } = {},
): Promise<{ rows: ProductRow[]; total: number; counts: { all: number; active: number; inactive: number } }> {
  assertCanSee(actor, "Product");
  const q = clean(f.q);
  const search = q
    ? {
        OR: [
          { code: { contains: q, mode: "insensitive" as const } },
          { name: { contains: q, mode: "insensitive" as const } },
          { location: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};
  const where = { ...search, ...(f.status ? { status: f.status } : {}) };
  const page = pageOf(f.page);
  const [total, rows, all, active, inactive] = await Promise.all([
    tx.auctionProduct.count({ where }),
    tx.auctionProduct.findMany({
      where,
      orderBy: [{ code: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    tx.auctionProduct.count({ where: search }),
    tx.auctionProduct.count({ where: { ...search, status: "active" } }),
    tx.auctionProduct.count({ where: { ...search, status: "inactive" } }),
  ]);
  return { rows: rows.map(toRow), total, counts: { all, active, inactive } };
}

/** สินค้าที่ใช้งานอยู่ทั้งหมดเรียงตามรหัส ไม่แบ่งหน้า ใช้เป็นปุ่มเลือกสินค้าในหน้าขาย */
export async function listActive(tx: Tx, actor: Actor): Promise<ProductRow[]> {
  assertCanSee(actor, "Product");
  const rows = await tx.auctionProduct.findMany({ where: { status: "active" }, orderBy: [{ code: "asc" }] });
  return rows.map(toRow);
}

/** ค่า "สำหรับ" ที่เคยใช้ในทะเบียน (ไม่ซ้ำ เรียงตามตัวอักษร) ใช้เป็นตัวช่วยเลือกในฟอร์มสินค้าเพื่อไม่ให้สะกดต่างกัน */
export async function locations(tx: Tx, actor: Actor): Promise<string[]> {
  assertCanSee(actor, "Product");
  const rows = await tx.auctionProduct.findMany({
    where: { location: { not: null } },
    distinct: ["location"],
    select: { location: true },
    orderBy: [{ location: "asc" }],
  });
  return rows.flatMap((row) => (row.location ? [row.location] : []));
}

/** รหัสสินค้าที่ใช้งานอยู่ซึ่งถูกใส่ในบรรทัดยอดขายบ่อยที่สุด (มากไปน้อย) นับทุกบรรทัดรวมยอดที่ยกเลิกแล้ว เพราะวัดความถี่ที่เลือก ไม่ใช่ยอดเงิน */
export async function popularIds(tx: Tx, actor: Actor, limit = 8): Promise<string[]> {
  assertCanSee(actor, "Product");
  const rows = await tx.auctionSaleItem.groupBy({
    by: ["productId"],
    where: { productId: { not: null }, product: { status: "active" } },
    _count: { _all: true },
    orderBy: [{ _count: { productId: "desc" } }, { productId: "asc" }],
    take: limit,
  });
  return rows.flatMap((row) => (row.productId ? [row.productId] : []));
}

/** ลบได้เฉพาะสินค้าที่ยังไม่ถูกใช้ในยอดขาย ของที่ใช้อยู่ปิดใช้งานแทน */
export async function remove(tx: Tx, by: Actor, id: string): Promise<void> {
  assertMaker(by, "delete a product");
  const row = await tx.auctionProduct.findUnique({ where: { id } });
  if (!row) throw new AuctionError("NOT_FOUND", `Product ${id} not found`);
  const used = await tx.auctionSaleItem.count({ where: { productId: id } });
  if (used > 0) throw new AuctionError("PRODUCT_IN_USE", "This product is used on a sale and cannot be deleted");
  await tx.auctionProduct.delete({ where: { id } });
  await record(tx, {
    actorId: by.id,
    entityType: "auction_product",
    entityId: id,
    action: "delete",
    before: { code: row.code, name: row.name },
  });
}

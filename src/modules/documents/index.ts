import { catalog } from "./internal/catalog";
import * as imageStore from "./internal/images";
import { attach, list, open, remove } from "./internal/store";

export const documents = { attach, list, remove, open, catalog };

/** รูปเดี่ยวที่เจ้าของเก็บ key เอง (เช่น รูปสินค้า) ไม่ผ่านตารางเอกสาร */
export const images = { store: imageStore.store, read: imageStore.read, readDisplay: imageStore.readDisplay };

export { MAX_DOCUMENT_BYTES } from "./internal/store";
export { DocumentError } from "./internal/errors";
export type { DocumentErrorCode } from "./internal/errors";
export type { DocumentKind, DocumentRow } from "./internal/store";
export type { FileCatalogItem } from "./internal/catalog";

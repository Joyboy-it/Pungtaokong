import { catalog } from "./internal/catalog";
import { attach, list, open, remove } from "./internal/store";

export const documents = { attach, list, remove, open, catalog };

export { MAX_DOCUMENT_BYTES } from "./internal/store";
export { DocumentError } from "./internal/errors";
export type { DocumentErrorCode } from "./internal/errors";
export type { DocumentKind, DocumentRow } from "./internal/store";
export type { FileCatalogItem } from "./internal/catalog";

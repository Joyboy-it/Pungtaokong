import { createCategory, deactivateCategory, listCategories } from "./internal/categories";
import { replaceApprovalLimits, requirementFor } from "./internal/limits";

export const settings = {
  createCategory,
  deactivateCategory,
  listCategories,
  replaceApprovalLimits,
  requirementFor,
};

export { SettingsError } from "./internal/errors";
export type { SettingsErrorCode } from "./internal/errors";
export type { Category, CategoryKind } from "./internal/categories";
export type { LimitRow, Requirement } from "./internal/limits";

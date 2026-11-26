import { createCategory, deactivateCategory, listCategories } from "./internal/categories";
import { currentApprovalLimits, replaceApprovalLimits, requirementFor } from "./internal/limits";

export const settings = {
  createCategory,
  deactivateCategory,
  listCategories,
  currentApprovalLimits,
  replaceApprovalLimits,
  requirementFor,
};

export { SettingsError } from "./internal/errors";
export type { SettingsErrorCode } from "./internal/errors";
export type { Category, CategoryKind } from "./internal/categories";
export type { CurrentLimits, LimitRow, Requirement } from "./internal/limits";

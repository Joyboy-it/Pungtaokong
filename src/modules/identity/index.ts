// ส่วนที่ไม่ผูกกับ Better Auth (ใช้ในโมดูลอื่นและเทสแบบ pure ได้)
// ส่วนที่ต้องใช้ session ดู `./server`
export { can, requiresTwoFactor } from "./internal/permissions";
export type { Actor, Permission, Role } from "./internal/permissions";
export { assignRoles, resolveActor } from "./internal/roles";
export type { RoleAssignment } from "./internal/roles";
export { bootstrapAdmin, createUser, listUsers, resetPassword } from "./internal/users";
export type { NewUser, UserSummary } from "./internal/users";
export { displayNames } from "./internal/names";
export { getTextSize, setTextSize, TEXT_SIZES } from "./internal/preferences";
export type { TextSize } from "./internal/preferences";
export { IdentityError } from "./internal/errors";
export type { IdentityErrorCode } from "./internal/errors";

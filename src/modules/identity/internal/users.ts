import { hashPassword } from "better-auth/crypto";
import type { Tx } from "@/lib/db";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { record } from "@/modules/audit";
import { IdentityError } from "./errors";
import { can } from "./permissions";
import type { Actor, Role } from "./permissions";

/** ล็อกร่วมของงานที่นับจำนวนผู้ดูแลระบบ (bootstrap และการถอดสิทธิ์) ไม่ให้ชนกันเมื่อทำพร้อมกัน */
export async function lockAdminRoles(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('identity.system_admin_roles'))`;
}

export type NewUser = { name: string; email: string; password: string };

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  roles: { role: Role; approverTier: number | null }[];
  twoFactorEnabled: boolean;
  createdAt: Date;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requireStrongPassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new IdentityError("WEAK_PASSWORD", `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
}

function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) {
    throw new IdentityError("INVALID_EMAIL", "Email address is not valid");
  }
  return normalized;
}

async function insertUser(tx: Tx, input: NewUser): Promise<string> {
  const email = normalizeEmail(input.email);
  requireStrongPassword(input.password);
  const name = input.name.trim();

  if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
    throw new IdentityError("EMAIL_TAKEN", "This email address is already in use");
  }

  const user = await tx.user.create({ data: { name, email, emailVerified: true }, select: { id: true } });
  await tx.authAccount.create({
    data: {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: await hashPassword(input.password),
    },
  });
  return user.id;
}

/** ผู้ดูแลระบบสร้างบัญชี (ไม่ให้สมัครเอง) ยังไม่มีบทบาทจนกว่าจะกำหนดด้วย assignRoles */
export async function createUser(tx: Tx, by: Actor, input: NewUser): Promise<{ userId: string }> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may create users");
  }
  const userId = await insertUser(tx, input);
  await record(tx, {
    actorId: by.id,
    entityType: "user",
    entityId: userId,
    action: "create",
    after: { name: input.name.trim(), email: normalizeEmail(input.email) },
  });
  return { userId };
}

/** สร้างผู้ดูแลระบบคนแรก ใช้ได้เฉพาะเมื่อยังไม่มีผู้ดูแลระบบในฐาน (เรียกจาก scripts/create-admin.ts) */
export async function bootstrapAdmin(tx: Tx, input: NewUser): Promise<{ userId: string }> {
  await lockAdminRoles(tx);
  if ((await tx.userRole.count({ where: { role: "system_admin" } })) > 0) {
    throw new IdentityError("ALREADY_BOOTSTRAPPED", "A system administrator already exists");
  }
  const userId = await insertUser(tx, input);
  await tx.userRole.create({ data: { userId, role: "system_admin" } });
  await record(tx, {
    entityType: "user",
    entityId: userId,
    action: "bootstrap_admin",
    after: { name: input.name.trim(), email: normalizeEmail(input.email) },
  });
  return { userId };
}

export async function listUsers(tx: Tx, by: Actor): Promise<UserSummary[]> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may list users");
  }
  const users = await tx.user.findMany({
    orderBy: [{ name: "asc" }, { email: "asc" }],
    include: { roles: { orderBy: { role: "asc" } } },
  });
  return users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    roles: user.roles.map((r) => ({ role: r.role as Role, approverTier: r.approverTier })),
    twoFactorEnabled: user.twoFactorEnabled === true,
    createdAt: user.createdAt,
  }));
}

/** ผู้ดูแลระบบตั้งรหัสผ่านใหม่ให้ผู้ใช้ เซสชันเดิมของผู้ใช้ถูกยกเลิกทั้งหมด */
export async function resetPassword(
  tx: Tx,
  by: Actor,
  userId: string,
  newPassword: string,
  reason: string,
): Promise<void> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may reset passwords");
  }
  if (reason.trim().length === 0) {
    throw new IdentityError("REASON_REQUIRED", "A reason is required to reset a password");
  }
  requireStrongPassword(newPassword);
  if (!(await tx.user.findUnique({ where: { id: userId }, select: { id: true } }))) {
    throw new IdentityError("USER_NOT_FOUND", `User ${userId} not found`);
  }

  const password = await hashPassword(newPassword);
  const credential = await tx.authAccount.findFirst({ where: { userId, providerId: "credential" } });
  if (credential) {
    await tx.authAccount.update({ where: { id: credential.id }, data: { password } });
  } else {
    await tx.authAccount.create({ data: { userId, accountId: userId, providerId: "credential", password } });
  }
  await tx.session.deleteMany({ where: { userId } });

  await record(tx, { actorId: by.id, entityType: "user", entityId: userId, action: "reset_password", reason });
}

import { hashPassword } from "better-auth/crypto";
import type { Tx } from "@/lib/db";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { record } from "@/modules/audit";
import { IdentityError } from "./errors";
import { can } from "./permissions";
import type { Actor, Role } from "./permissions";
import { normalizeUsername } from "./username";

/** ล็อกร่วมของงานที่นับจำนวนผู้ดูแลระบบ (bootstrap และการถอดสิทธิ์) ไม่ให้ชนกันเมื่อทำพร้อมกัน */
export async function lockAdminRoles(tx: Tx): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('identity.system_admin_roles'))`;
}

export type NewUser = { name: string; email: string; password: string; username?: string };

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  roles: { role: Role; approverTier: number | null }[];
  lineLinked: boolean;
  lineDisplayName: string | null;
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

function requireUsername(raw: string): string {
  const username = normalizeUsername(raw);
  if (!username) {
    throw new IdentityError("INVALID_USERNAME", "Username must be 3-30 lowercase letters, digits, or underscores");
  }
  return username;
}

/** ชื่อจากส่วนหน้าอีเมล เมื่อผู้เรียกไม่ได้ส่งชื่อผู้ใช้มา (สคริปต์และเทสเดิม) */
function usernameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "").replace(/[^a-z0-9_]/g, "");
  if (local.length >= 3) return local.slice(0, 30);
  const padded = `${local}user`.slice(0, 30);
  return padded.length >= 3 ? padded : "user";
}

async function claimUsername(tx: Tx, email: string, requested: string | undefined): Promise<string> {
  if (requested !== undefined) {
    const username = requireUsername(requested);
    if (await tx.user.findUnique({ where: { username }, select: { id: true } })) {
      throw new IdentityError("USERNAME_TAKEN", "This username is already in use");
    }
    return username;
  }
  const base = usernameFromEmail(email);
  for (let n = 1; n < 100; n += 1) {
    const suffix = n === 1 ? "" : `_${n}`;
    const username = `${base.slice(0, 30 - suffix.length)}${suffix}`;
    if (!(await tx.user.findUnique({ where: { username }, select: { id: true } }))) return username;
  }
  throw new IdentityError("USERNAME_TAKEN", "This username is already in use");
}

async function insertUser(tx: Tx, input: NewUser): Promise<{ userId: string; email: string; username: string }> {
  requireStrongPassword(input.password);
  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  const username = await claimUsername(tx, email, input.username);

  if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
    throw new IdentityError("EMAIL_TAKEN", "This email address is already in use");
  }

  const user = await tx.user.create({ data: { name, email, username, emailVerified: true }, select: { id: true } });
  await tx.authAccount.create({
    data: {
      userId: user.id,
      accountId: user.id,
      providerId: "credential",
      password: await hashPassword(input.password),
    },
  });
  return { userId: user.id, email, username };
}

/** ผู้ดูแลระบบสร้างบัญชี (ไม่ให้สมัครเอง) ยังไม่มีบทบาทจนกว่าจะกำหนดด้วย assignRoles */
export async function createUser(tx: Tx, by: Actor, input: NewUser): Promise<{ userId: string }> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may create users");
  }
  const created = await insertUser(tx, input);
  await record(tx, {
    actorId: by.id,
    entityType: "user",
    entityId: created.userId,
    action: "create",
    after: { name: input.name.trim(), email: created.email, username: created.username },
  });
  return { userId: created.userId };
}

/** สร้างผู้ดูแลระบบคนแรก ใช้ได้เฉพาะเมื่อยังไม่มีผู้ดูแลระบบในฐาน (เรียกจาก scripts/create-admin.ts) */
export async function bootstrapAdmin(tx: Tx, input: NewUser): Promise<{ userId: string }> {
  await lockAdminRoles(tx);
  if ((await tx.userRole.count({ where: { role: "system_admin" } })) > 0) {
    throw new IdentityError("ALREADY_BOOTSTRAPPED", "A system administrator already exists");
  }
  const created = await insertUser(tx, input);
  await tx.userRole.create({ data: { userId: created.userId, role: "system_admin" } });
  await record(tx, {
    entityType: "user",
    entityId: created.userId,
    action: "bootstrap_admin",
    after: { name: input.name.trim(), email: created.email, username: created.username },
  });
  return { userId: created.userId };
}

export async function listUsers(tx: Tx, by: Actor): Promise<UserSummary[]> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may list users");
  }
  const users = await tx.user.findMany({
    orderBy: [{ name: "asc" }, { email: "asc" }],
    include: { roles: { orderBy: { role: "asc" } }, authAccounts: { where: { providerId: "line" }, select: { id: true } } },
  });
  return users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    username: user.username,
    roles: user.roles.map((r) => ({ role: r.role as Role, approverTier: r.approverTier })),
    lineLinked: user.authAccounts.length > 0,
    lineDisplayName: user.lineDisplayName,
    createdAt: user.createdAt,
  }));
}

/** ผู้ดูแลระบบตั้งชื่อที่ใช้เข้าสู่ระบบ รหัสผ่านและเซสชันเดิมไม่เปลี่ยน */
export async function setUsername(tx: Tx, by: Actor, userId: string, username: string, reason: string): Promise<void> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may change usernames");
  }
  if (reason.trim().length === 0) {
    throw new IdentityError("REASON_REQUIRED", "A reason is required to change a username");
  }
  const next = requireUsername(username);
  const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, username: true } });
  if (!user) throw new IdentityError("USER_NOT_FOUND", `User ${userId} not found`);
  if (user.username === next) return;

  const taken = await tx.user.findUnique({ where: { username: next }, select: { id: true } });
  if (taken) throw new IdentityError("USERNAME_TAKEN", "This username is already in use");

  await tx.user.update({ where: { id: userId }, data: { username: next } });
  await record(tx, {
    actorId: by.id,
    entityType: "user",
    entityId: userId,
    action: "set_username",
    before: { username: user.username },
    after: { username: next },
    reason,
  });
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

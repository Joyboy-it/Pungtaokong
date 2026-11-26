import type { Tx } from "@/lib/db";
import { record } from "@/modules/audit";
import { IdentityError } from "./errors";
import { can } from "./permissions";
import type { Actor, Role } from "./permissions";
import { lockAdminRoles } from "./users";

export type RoleAssignment = { role: Role; approverTier?: number };

type StoredRole = { role: Role; approverTier: number | null };

async function storedRoles(tx: Tx, userId: string): Promise<StoredRole[]> {
  const rows = await tx.userRole.findMany({ where: { userId }, orderBy: { role: "asc" } });
  return rows.map((row) => ({ role: row.role as Role, approverTier: row.approverTier }));
}

export async function resolveActor(tx: Tx, userId: string): Promise<Actor> {
  const stored = await storedRoles(tx, userId);
  const actor: Actor = { id: userId, roles: stored.map((r) => r.role) };
  const approver = stored.find((r) => r.role === "approver");
  if (approver?.approverTier != null) {
    actor.approverTier = approver.approverTier;
  }
  return actor;
}

/** กำหนดบทบาททั้งชุดของผู้ใช้ (แทนที่ชุดเดิม) และลง audit */
export async function assignRoles(
  tx: Tx,
  by: Actor,
  userId: string,
  roles: RoleAssignment[],
  reason: string,
): Promise<void> {
  if (!can(by, "users.manage")) {
    throw new IdentityError("FORBIDDEN", "Only a system administrator may assign roles");
  }
  if (reason.trim().length === 0) {
    throw new IdentityError("REASON_REQUIRED", "A reason is required to change roles");
  }
  if (new Set(roles.map((r) => r.role)).size !== roles.length) {
    throw new IdentityError("DUPLICATE_ROLE", "A role may be listed only once");
  }
  for (const assignment of roles) {
    if (assignment.role === "approver") {
      const tier = assignment.approverTier;
      if (tier === undefined || !Number.isInteger(tier) || tier < 1) {
        throw new IdentityError("TIER_REQUIRED", "An approver needs an integer approverTier of at least 1");
      }
    }
  }

  const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) {
    throw new IdentityError("USER_NOT_FOUND", `User ${userId} not found`);
  }

  const before = await storedRoles(tx, userId);

  if (by.id === userId) {
    const held = new Set(before.map((r) => r.role));
    const added = roles.filter((r) => r.role !== "system_admin" && !held.has(r.role));
    if (added.length > 0) {
      throw new IdentityError("SELF_GRANT", "A system administrator cannot grant themselves other roles");
    }
  }

  const losesAdmin = before.some((r) => r.role === "system_admin") && !roles.some((r) => r.role === "system_admin");
  if (losesAdmin) {
    await lockAdminRoles(tx);
    const others = await tx.userRole.count({ where: { role: "system_admin", userId: { not: userId } } });
    if (others === 0) {
      throw new IdentityError("LAST_ADMIN", "The last system administrator cannot lose that role");
    }
  }

  const after: StoredRole[] = roles
    .map((r) => ({ role: r.role, approverTier: r.role === "approver" ? (r.approverTier as number) : null }))
    .sort((a, b) => a.role.localeCompare(b.role));

  await tx.userRole.deleteMany({ where: { userId } });
  await tx.userRole.createMany({
    data: after.map((r) => ({ userId, role: r.role, approverTier: r.approverTier })),
  });

  await record(tx, {
    actorId: by.id,
    entityType: "user",
    entityId: userId,
    action: "assign_roles",
    before: { roles: before },
    after: { roles: after },
    reason,
  });
}

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { withTransaction } from "@/lib/db";
import { can, listUsers } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { NoPermission } from "../NoPermission";
import { RoleEditor } from "./RoleEditor";

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor(await headers());
  if (!can(actor, "users.manage")) return <NoPermission />;

  const { id } = await params;
  const users = await withTransaction((tx) => listUsers(tx, actor));
  const user = users.find((u) => u.id === id);
  if (!user) notFound();

  return <RoleEditor user={{ id: user.id, name: user.name, email: user.email, roles: user.roles }} />;
}

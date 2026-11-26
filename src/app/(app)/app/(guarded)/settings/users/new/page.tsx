import { headers } from "next/headers";
import { can } from "@/modules/identity";
import { requireActor } from "@/modules/identity/server";
import { NoPermission } from "../NoPermission";
import { NewUserForm } from "./NewUserForm";

export default async function NewUserPage() {
  const actor = await requireActor(await headers());
  if (!can(actor, "users.manage")) return <NoPermission />;
  return <NewUserForm />;
}

"use server";

import { headers } from "next/headers";
import { withTransaction } from "@/lib/db";
import { IdentityError, prepareLineLink } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";

type LinkCode = "WRONG_PASSWORD" | "LINE_ALREADY_LINKED" | "LINE_LINK_EXPIRED" | "UNAUTHENTICATED";

export async function prepareLineLinkAction(
  password: string,
): Promise<{ ok: true } | { ok: false; code: LinkCode }> {
  try {
    const session = await requireSession(await headers());
    await withTransaction((tx) => prepareLineLink(tx, session.actor.id, password));
    return { ok: true };
  } catch (error) {
    if (error instanceof IdentityError) {
      if (
        error.code === "WRONG_PASSWORD" ||
        error.code === "LINE_ALREADY_LINKED" ||
        error.code === "LINE_LINK_EXPIRED" ||
        error.code === "UNAUTHENTICATED"
      ) {
        return { ok: false, code: error.code };
      }
    }
    console.error("line link failed:", error instanceof Error ? error.name : "unknown error");
    return { ok: false, code: "LINE_LINK_EXPIRED" };
  }
}

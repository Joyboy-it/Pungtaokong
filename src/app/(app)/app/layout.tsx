import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { withTransaction } from "@/lib/db";
import { IdentityError, getTextSize } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";
import type { SessionInfo } from "@/modules/identity/server";
import { AppShell } from "./AppShell";
import { navItemsFor } from "./nav";

export const metadata: Metadata = {
  title: "ระบบบริหารการเงิน",
  robots: { index: false, follow: false },
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  let session: SessionInfo;
  try {
    session = await requireSession(await headers());
  } catch (error) {
    if (error instanceof IdentityError && error.code === "UNAUTHENTICATED") redirect("/login");
    throw error;
  }
  const textSize = await withTransaction((tx) => getTextSize(tx, session.actor.id));

  return (
    <AppShell name={session.name} items={navItemsFor(session.actor)} initialTextSize={textSize}>
      {children}
    </AppShell>
  );
}

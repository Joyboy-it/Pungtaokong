import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { FOUNDATION_NAME } from "@/app/(public)/content";
import { loadIdentity } from "@/app/(public)/(site)/identity";
import { withTransaction } from "@/lib/db";
import { IdentityError, getLanguage, getTextSize } from "@/modules/identity";
import { requireSession } from "@/modules/identity/server";
import type { SessionInfo } from "@/modules/identity/server";
import { AppShell } from "./AppShell";
import { navItemsFor } from "./nav";

/** อ่านชื่อและโลโก้ที่เผยแพร่แล้ว ถ้าอ่านไม่ได้ให้หลังบ้านยังเปิดได้ด้วยชื่อสำรองและไอคอนเดิม */
async function loadFoundation(): Promise<{ name: string; logoSrc: string }> {
  try {
    const identity = await loadIdentity();
    return { name: identity.name, logoSrc: identity.logoSrc };
  } catch (error) {
    console.error("foundation identity failed:", error instanceof Error ? error.name : "unknown error");
    return { name: FOUNDATION_NAME, logoSrc: "" };
  }
}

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
  const prefs = await withTransaction(async (tx) => ({
    textSize: await getTextSize(tx, session.actor.id),
    language: await getLanguage(tx, session.actor.id),
  }));
  const foundation = await loadFoundation();

  return (
    <AppShell
      name={session.name}
      image={session.image}
      items={navItemsFor(session.actor)}
      initialTextSize={prefs.textSize}
      initialLanguage={prefs.language}
      foundation={foundation}
    >
      {children}
    </AppShell>
  );
}

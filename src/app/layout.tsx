import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, resolveDisplayLanguage } from "@/i18n/resolve";
import "@/ui/tokens.css";
import "@/ui/base.css";

export const metadata: Metadata = {
  title: "Pungtaokong",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  const language = resolveDisplayLanguage({ cookie: jar.get(LANGUAGE_COOKIE)?.value });
  return (
    <html lang={language}>
      <body>{children}</body>
    </html>
  );
}

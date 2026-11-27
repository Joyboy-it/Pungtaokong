import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, resolveDisplayLanguage } from "@/i18n/resolve";
import { Card } from "@/ui/Card";
import { LoginForm } from "./LoginForm";
import styles from "../public.module.css";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบ",
  robots: { index: false, follow: false },
};

export default async function LoginPage() {
  const jar = await cookies();
  const language = resolveDisplayLanguage({ cookie: jar.get(LANGUAGE_COOKIE)?.value });
  return (
    <main className={`${styles.page} ${styles.narrow}`}>
      <Card>
        <LoginForm language={language} />
      </Card>
    </main>
  );
}

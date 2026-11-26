import type { Metadata } from "next";
import { LoginForm } from "./LoginForm";
import styles from "../public.module.css";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบ",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <main className={styles.page}>
      <LoginForm />
    </main>
  );
}

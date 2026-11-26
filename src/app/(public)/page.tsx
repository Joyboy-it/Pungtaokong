import { LogIn } from "lucide-react";
import { LinkButton } from "@/ui/LinkButton";
import { FOUNDATION_NAME, WELCOME_TEXT } from "./content";
import styles from "./public.module.css";

export default function HomePage() {
  return (
    <main className={styles.page}>
      <h1>{FOUNDATION_NAME}</h1>
      <p className={styles.lead}>{WELCOME_TEXT}</p>
      <LinkButton href="/login" icon={LogIn}>
        เข้าสู่ระบบ
      </LinkButton>
    </main>
  );
}

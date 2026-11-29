"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { translate } from "@/i18n";
import { useLanguage } from "@/i18n/context";
import { authClient } from "@/lib/auth-client";
import styles from "./UserMenu.module.css";

/** รายการ "ออกจากระบบ" สีแดงท้ายเมนูผู้ใช้ */
export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const language = useLanguage();

  async function signOut() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const revoked = await authClient.revokeSessions();
      if (revoked?.error) throw new Error("revoke-sessions rejected");
      const result = await authClient.signOut();
      if (result?.error) throw new Error("sign-out rejected");
      router.push("/login");
    } catch {
      // ไม่พาไปหน้าเข้าสู่ระบบ เพราะผู้ใช้อาจเข้าใจว่าออกแล้วทั้งที่ session ยังอยู่
      setFailed(true);
      setPending(false);
    }
  }

  return (
    <>
      {failed ? (
        <p role="alert" className={styles.error}>
          {translate(language, "shell.signOutFailed")}
        </p>
      ) : null}
      <button type="button" className={`${styles.item} ${styles.danger}`} disabled={pending} aria-busy={pending} onClick={signOut}>
        <LogOut size={20} strokeWidth={2} aria-hidden="true" />
        <span>{translate(language, "shell.signOut")}</span>
      </button>
    </>
  );
}

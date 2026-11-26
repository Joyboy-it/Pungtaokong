"use client";

import { Clock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/ui/Button";
import { DEFAULT_IDLE_LIMITS, idleState } from "./idle";
import type { IdleLimits, IdleState } from "./idle";
import styles from "./IdleGuard.module.css";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart"] as const;

function remainingText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes} นาที ${seconds} วินาที` : `${seconds} วินาที`;
}

/** ออกจากระบบเมื่อไม่มีการใช้งาน โดยเตือนก่อนและให้กด "ใช้งานต่อ" ได้ */
export function IdleGuard({ limits = DEFAULT_IDLE_LIMITS }: { limits?: IdleLimits }) {
  const router = useRouter();
  const routerRef = useRef(router);
  const lastActivity = useRef(0);
  const state = useRef<IdleState>("active");
  const signingOut = useRef(false);
  const [view, setView] = useState<IdleState>("active");
  const [remainingMs, setRemainingMs] = useState(limits.logoutAfterMs - limits.warnAfterMs);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  useEffect(() => {
    lastActivity.current = Date.now();
    // ระหว่างที่กล่องเตือนเปิดอยู่ การแตะที่อื่นไม่ถือว่ายืนยันว่ายังอยู่ ต้องกด "ใช้งานต่อ" เท่านั้น
    const onActivity = () => {
      if (state.current === "active") lastActivity.current = Date.now();
    };
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, onActivity, { passive: true });

    const timer = window.setInterval(() => {
      const now = Date.now();
      const next = idleState(lastActivity.current, now, limits);
      state.current = next;
      setView(next);
      setRemainingMs(limits.logoutAfterMs - (now - lastActivity.current));
      if (next === "logout" && !signingOut.current) {
        signingOut.current = true;
        void authClient
          .signOut()
          .catch(() => undefined)
          .finally(() => routerRef.current.push("/login"));
      }
    }, 1000);

    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity);
      window.clearInterval(timer);
    };
  }, [limits]);

  async function continueWorking() {
    try {
      await authClient.getSession({ query: { disableCookieCache: true } });
    } catch {
      // ถ้าต่ออายุไม่ได้ ผู้ใช้จะถูกพาไปหน้าเข้าสู่ระบบเมื่อทำรายการถัดไป
    }
    lastActivity.current = Date.now();
    state.current = "active";
    setView("active");
  }

  if (view === "active") return null;

  return (
    <div className={styles.backdrop}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="idle-title" aria-describedby="idle-text" className={styles.dialog}>
        <h2 id="idle-title">ใกล้หมดเวลาใช้งาน</h2>
        <p id="idle-text">
          ไม่มีการใช้งานมาสักพัก ระบบจะออกจากระบบอัตโนมัติใน {remainingText(remainingMs)} เพื่อความปลอดภัยของข้อมูล
        </p>
        <Button icon={Clock} onClick={continueWorking} autoFocus>
          ใช้งานต่อ
        </Button>
      </div>
    </div>
  );
}


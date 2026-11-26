"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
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
      {failed ? <Banner tone="error">ออกจากระบบไม่สำเร็จ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง</Banner> : null}
      <Button variant="secondary" icon={LogOut} pending={pending} onClick={signOut}>
        ออกจากระบบ
      </Button>
    </>
  );
}

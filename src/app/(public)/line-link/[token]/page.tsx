import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import { withTransaction } from "@/lib/db";
import { IdentityError, readLineLinkInvite } from "@/modules/identity";
import { lineInviteAuthorizeUrl } from "@/modules/identity/internal/line-invite-oauth";
import { getConfig } from "../../(site)/site-data";
import styles from "../line-link.module.css";

export const metadata: Metadata = {
  title: "ยืนยันด้วย LINE",
  robots: { index: false, follow: false },
};

function redirectUri(): string {
  const base = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}/line-link/callback`;
}

export default async function LineLinkInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { identity } = await getConfig();
  let verifier = "";
  try {
    const invite = await withTransaction((tx) => readLineLinkInvite(tx, token));
    verifier = invite.verifier;
  } catch (error) {
    const expired = error instanceof IdentityError && error.code === "LINE_LINK_EXPIRED";
    return (
      <main className={styles.stage}>
        <section className={styles.card}>
          <h1 className={styles.title}>{expired ? "ลิงก์นี้ใช้ไม่ได้" : "เปิดลิงก์ไม่สำเร็จ"}</h1>
          <p className={styles.body}>ลิงก์หมดอายุหรือถูกใช้แล้ว ให้ผู้ดูแลสร้างลิงก์ใหม่</p>
        </section>
      </main>
    );
  }

  const channelId = process.env.LINE_LOGIN_CHANNEL_ID?.trim() ?? "";
  const channelSecret = process.env.LINE_LOGIN_CHANNEL_SECRET?.trim() ?? "";
  const ready = channelId !== "" && channelSecret !== "";
  const href = ready
    ? lineInviteAuthorizeUrl({ channelId, redirectUri: redirectUri(), token, verifier })
    : "";

  return (
    <main className={styles.stage}>
      <section className={styles.card}>
        <h1 className={styles.title}>{identity.name}</h1>
        <p className={styles.body}>กดยืนยันด้วย LINE บนโทรศัพท์เครื่องนี้ เพื่อผูกบัญชีเข้าสู่ระบบ</p>
        {ready ? (
          <a className={styles.action} href={href}>
            <MessageCircle size={28} strokeWidth={2} aria-hidden="true" />
            ยืนยันด้วย LINE
          </a>
        ) : (
          <p className={styles.body}>ยังไม่เปิดใช้ LINE</p>
        )}
      </section>
    </main>
  );
}

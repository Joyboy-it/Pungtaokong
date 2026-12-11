import { withTransaction } from "@/lib/db";
import { IdentityError, completeLineLinkInvite, readLineLinkInvite } from "@/modules/identity";
import { verifyLineProfile } from "@/modules/identity/internal/line-provider";
import { exchangeLineCode } from "@/modules/identity/internal/line-invite-oauth";

function html(title: string, message: string): Response {
  const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const body = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${escape(title)}</title></head><body><main><h1>${escape(title)}</h1><p>${escape(message)}</p></main></body></html>`;
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function callbackUrl(): string {
  const base = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}/line-link/callback`;
}

/** รับกลับจาก LINE แล้วผูกบัญชีตามคำเชิญ ไม่สร้างเซสชัน */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error") || !code || !state) {
    return html("ลิงก์นี้ใช้ไม่ได้", "ให้ผู้ดูแลสร้างลิงก์ใหม่");
  }
  const channelId = process.env.LINE_LOGIN_CHANNEL_ID?.trim() ?? "";
  const channelSecret = process.env.LINE_LOGIN_CHANNEL_SECRET?.trim() ?? "";
  if (channelId === "" || channelSecret === "") {
    return html("ยังไม่เปิดใช้ LINE", "ระบบยังไม่ได้ตั้งค่า LINE");
  }
  try {
    const invite = await withTransaction((tx) => readLineLinkInvite(tx, state));
    const idToken = await exchangeLineCode({
      channelId,
      channelSecret,
      redirectUri: callbackUrl(),
      code,
      verifier: invite.verifier,
    });
    if (!idToken) return html("ยืนยัน LINE ไม่สำเร็จ", "ให้ผู้ดูแลสร้างลิงก์ใหม่");
    const profile = await verifyLineProfile(idToken, channelId);
    if (!profile) return html("ยืนยัน LINE ไม่สำเร็จ", "ให้ผู้ดูแลสร้างลิงก์ใหม่");
    await withTransaction((tx) => completeLineLinkInvite(tx, state, profile.sub, profile.picture, profile.displayName));
    return html("ผูก LINE แล้ว", "ปิดหน้านี้ได้");
  } catch (error) {
    if (error instanceof IdentityError && error.code === "LINE_TAKEN") {
      return html("ผูก LINE ไม่ได้", "บัญชีไลน์นี้ถูกใช้กับเจ้าหน้าที่คนอื่นแล้ว");
    }
    if (error instanceof IdentityError && error.code === "LINE_ALREADY_LINKED") {
      return html("ผูก LINE แล้ว", "บัญชีนี้ผูกไลน์ไว้แล้ว ปิดหน้านี้ได้");
    }
    return html("ลิงก์นี้ใช้ไม่ได้", "ลิงก์หมดอายุหรือถูกใช้แล้ว ให้ผู้ดูแลสร้างลิงก์ใหม่");
  }
}

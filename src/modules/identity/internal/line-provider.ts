import type { GenericOAuthConfig } from "better-auth/plugins/generic-oauth";
import { LINE_PROVIDER_ID } from "./line";

/** รหัส query ที่ Better Auth 1.7.28 ใส่เมื่อสมัครถูกปิด หรือบัญชียังไม่ถูกผูก (`callback.mjs` แปลงช่องว่างเป็นขีดล่าง) */
export const LINE_UNLINKED_ERROR_CODES = ["signup_disabled", "account_not_linked"] as const;

type LineEnv = { channelId: string; channelSecret: string; baseURL: string };

type TokenFields = {
  providerId?: string;
  accessToken?: string | null;
  refreshToken?: string | null;
  idToken?: string | null;
};

const LINE_AUTHORIZE_URL = "https://access.line.me/oauth2/v2.1/authorize";
const LINE_TOKEN_URL = "https://api.line.me/oauth2/v2.1/token";
const LINE_VERIFY_URL = "https://api.line.me/oauth2/v2.1/verify";

export type LineProfile = { sub: string; picture: string | null; displayName: string | null };

/** รับ URL รูปเฉพาะเมื่อเป็น https จากโฮสต์ของ LINE */
export function linePictureUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 2000) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname.endsWith("line-scdn.net")) return null;
  return url.toString();
}

/** รับชื่อที่ LINE แสดง เมื่อตัดช่องว่างแล้วยาว 1 ถึง 100 ตัว */
export function lineDisplayName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length === 0 || name.length > 100) return null;
  if (/[\u0000-\u001F\u007F]/.test(name)) return null;
  return name;
}

/** ตรวจ ID token กับ LINE แล้วคืนรหัสผู้ใช้กับรูปโปรไฟล์ที่ใช้ได้ */
export async function verifyLineProfile(
  idToken: string,
  clientId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<LineProfile | null> {
  let response: Response;
  try {
    response = await fetchImpl(LINE_VERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ id_token: idToken, client_id: clientId }),
    });
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  const { sub, aud, picture, name } = payload as { sub?: unknown; aud?: unknown; picture?: unknown; name?: unknown };
  if (aud !== clientId || typeof sub !== "string" || sub.length === 0) return null;
  return { sub, picture: linePictureUrl(picture), displayName: lineDisplayName(name) };
}

/** ตรวจ ID token กับ LINE แล้วคืน `sub` เมื่อผู้ฟังเป็น Channel ID นี้ ไม่เช่นนั้นคืน null */
export async function verifyLineIdToken(
  idToken: string,
  clientId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const profile = await verifyLineProfile(idToken, clientId, fetchImpl);
  return profile?.sub ?? null;
}

/** ค่าของ generic OAuth สำหรับ LINE Login หรือ null เมื่อยังไม่ได้ตั้งช่อง */
export function lineProviderConfig(env: LineEnv): GenericOAuthConfig | null {
  const channelId = env.channelId.trim();
  const channelSecret = env.channelSecret.trim();
  if (channelId === "" || channelSecret === "") return null;
  const baseURL = env.baseURL.replace(/\/$/, "");
  return {
    providerId: LINE_PROVIDER_ID,
    clientId: channelId,
    clientSecret: channelSecret,
    authorizationUrl: LINE_AUTHORIZE_URL,
    tokenUrl: LINE_TOKEN_URL,
    scopes: ["openid", "profile"],
    disableSignUp: true,
    overrideUserInfo: false,
    pkce: true,
    redirectURI: `${baseURL}/api/auth/callback/line`,
    getUserInfo: async (tokens) => {
      if (!tokens.idToken) return null;
      const sub = await verifyLineIdToken(tokens.idToken, channelId);
      if (!sub) return null;
      return { id: sub, sub, email: `${sub}@line.invalid`, emailVerified: false };
    },
    mapProfileToUser: () => ({}),
  };
}

/** ลบ token ของ LINE ก่อนเขียนแถว ผู้ให้บริการอื่นไม่ถูกแก้ */
export function stripLineTokens<T extends TokenFields>(account: T): T {
  if (account.providerId !== LINE_PROVIDER_ID) return account;
  return { ...account, accessToken: null, refreshToken: null, idToken: null };
}

/** การอัปเดตตอน callback ของ LINE อาจไม่มี providerId ในข้อมูลที่ส่งมา */
export function lineAccountWrite<T extends TokenFields>(account: T, path: string | undefined): T {
  const isLine = account.providerId === LINE_PROVIDER_ID || (account.providerId === undefined && path === "/callback/line");
  if (!isLine) return account;
  return stripLineTokens({ ...account, providerId: LINE_PROVIDER_ID });
}

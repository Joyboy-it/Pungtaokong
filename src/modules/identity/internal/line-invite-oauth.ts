import { createHash } from "node:crypto";

const LINE_AUTHORIZE_URL = "https://access.line.me/oauth2/v2.1/authorize";
const LINE_TOKEN_URL = "https://api.line.me/oauth2/v2.1/token";

/** S256 ตาม RFC 7636 */
export function lineCodeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

/** ที่อยู่หน้ายืนยันของ LINE สำหรับคำเชิญนี้ state คือ token ของคำเชิญ */
export function lineInviteAuthorizeUrl(input: {
  channelId: string;
  redirectUri: string;
  token: string;
  verifier: string;
}): string {
  const url = new URL(LINE_AUTHORIZE_URL);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", input.channelId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", input.token);
  url.searchParams.set("scope", "openid profile");
  url.searchParams.set("code_challenge", lineCodeChallenge(input.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

/** แลก authorization code เป็น ID token หรือ null เมื่อ LINE ปฏิเสธ */
export async function exchangeLineCode(
  input: {
    channelId: string;
    channelSecret: string;
    redirectUri: string;
    code: string;
    verifier: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  let response: Response;
  try {
    response = await fetchImpl(LINE_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: input.code,
        redirect_uri: input.redirectUri,
        client_id: input.channelId,
        client_secret: input.channelSecret,
        code_verifier: input.verifier,
      }),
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
  const idToken = (payload as { id_token?: unknown }).id_token;
  return typeof idToken === "string" && idToken.length > 0 ? idToken : null;
}

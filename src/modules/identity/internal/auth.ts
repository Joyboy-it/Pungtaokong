import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { genericOAuth } from "better-auth/plugins/generic-oauth";
import { username } from "better-auth/plugins/username";
import { prisma, withTransaction } from "@/lib/db";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import { authAuditPlugin } from "./auth-audit";
import { auditLineLink, consumeLineLinkGrant, LINE_PROVIDER_ID, saveLinePicture } from "./line";
import { lineAccountWrite, lineProviderConfig, stripLineTokens, verifyLineProfile } from "./line-provider";

const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const appName = "Pungtaokong";
const lineConfig = lineProviderConfig({
  channelId: process.env.LINE_LOGIN_CHANNEL_ID ?? "",
  channelSecret: process.env.LINE_LOGIN_CHANNEL_SECRET ?? "",
  baseURL,
});

type AccountRow = {
  providerId?: string;
  userId?: string;
  accountId?: string;
  accessToken?: string | null;
  refreshToken?: string | null;
  idToken?: string | null;
};

/** ทุกครั้งที่มี ID token ของ LINE ให้เขียนทับรูปโปรไฟล์ปัจจุบัน */
async function syncLinePicture(account: AccountRow): Promise<void> {
  const idToken = account.idToken;
  if (!idToken) return;
  const channelId = process.env.LINE_LOGIN_CHANNEL_ID?.trim() ?? "";
  if (channelId === "") return;
  const profile = await verifyLineProfile(idToken, channelId);
  if (!profile) return;
  await withTransaction(async (tx) => {
    const userId =
      account.userId ??
      (
        await tx.authAccount.findFirst({
          where: { providerId: LINE_PROVIDER_ID, accountId: profile.sub },
          select: { userId: true },
        })
      )?.userId;
    if (!userId) return;
    await saveLinePicture(tx, userId, profile.picture, profile.displayName);
  });
}

/** วิธีเข้าสู่ระบบ: ชื่อผู้ใช้หรืออีเมลกับรหัสผ่าน และ LINE Login เมื่อตั้งช่องไว้ */
export const auth = betterAuth({
  appName,
  baseURL,
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  // ไม่เปิดให้สมัครเอง: ผู้ใช้ทุกคนถูกสร้างโดยผู้ดูแลระบบ (มูลนิธิมีเจ้าหน้าที่ไม่กี่คน)
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD_LENGTH },
  account: {
    modelName: "authAccount",
    accountLinking: {
      // ไม่ผูกเองตอนเข้า LINE อีเมลที่ใช้จับคู่เป็นรหัส LINE ไม่ใช่อีเมลของบัญชี จึงอนุญาตเฉพาะการผูกที่ยืนยันรหัสผ่านแล้ว
      disableImplicitLinking: true,
      trustedProviders: [LINE_PROVIDER_ID],
      allowDifferentEmails: true,
    },
  },
  // เซสชันอยู่ได้สูงสุด 8 ชั่วโมง (ต่ออายุไม่เกินทุก 15 นาทีเมื่อมีการใช้งาน)
  session: { expiresIn: 8 * 60 * 60, updateAge: 15 * 60 },
  advanced: {
    database: { generateId: () => crypto.randomUUID() },
  },
  databaseHooks: {
    account: {
      create: {
        before: async (account: AccountRow) => {
          if (account.providerId !== LINE_PROVIDER_ID) return { data: account };
          if (!account.userId) throw new Error("LINE link requires a signed-in user");
          await syncLinePicture(account);
          await withTransaction((tx) => consumeLineLinkGrant(tx, account.userId as string));
          return { data: stripLineTokens(account) };
        },
        after: async (account: AccountRow) => {
          if (account.providerId !== LINE_PROVIDER_ID || !account.userId || !account.accountId) return;
          await withTransaction((tx) => auditLineLink(tx, account.userId as string, account.accountId as string));
        },
      },
      update: {
        before: async (account: AccountRow, context: { path?: string } | null) => {
          const path = context?.path;
          const isLine = account.providerId === LINE_PROVIDER_ID || (account.providerId === undefined && path === "/callback/line");
          if (isLine) await syncLinePicture(account);
          return { data: lineAccountWrite(account, path) };
        },
      },
    },
  },
  plugins: [
    username({ displayUsername: false, minUsernameLength: 3, maxUsernameLength: 30 }),
    authAuditPlugin,
    ...(lineConfig ? [genericOAuth({ config: [lineConfig] })] : []),
  ],
});

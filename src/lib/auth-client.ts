import { passkeyClient } from "@better-auth/passkey/client";
import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/** ใช้เฉพาะในคอมโพเนนต์ client (เบราว์เซอร์) ฝั่งเซิร์ฟเวอร์ใช้ `@/modules/identity/server` */
export const authClient = createAuthClient({ plugins: [passkeyClient(), twoFactorClient()] });

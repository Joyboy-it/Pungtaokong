import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/modules/identity/server";

export const { GET, POST } = toNextJsHandler(auth);

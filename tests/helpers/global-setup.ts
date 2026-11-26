import { execSync } from "node:child_process";
import { assertLocalTestDatabase, loadEnvFile } from "../../src/lib/env";

export default function setup(): void {
  loadEnvFile(".env.test");
  const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) return;
  assertLocalTestDatabase(url);
  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, TEST_DATABASE_URL: url, DATABASE_URL: url },
  });
}

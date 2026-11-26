import { readFileSync } from "node:fs";

/** โหลดไฟล์ env เข้า process.env โดยไม่พิมพ์ค่า และไม่เขียนทับค่าที่มีอยู่แล้ว */
export function loadEnvFile(path: string): void {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

export type DatabaseTarget = { host: string; database: string };

/** ตรวจว่า URL ชี้ฐานที่อนุญาตให้เทส โดยไม่คืนรหัสผ่าน */
export function assertLocalTestDatabase(raw: string | undefined): DatabaseTarget {
  if (!raw) {
    throw new Error("TEST_DATABASE_URL is missing. Create .env.test (see .env.example).");
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid URL");
  }
  const host = url.hostname;
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`Refusing to run tests against host "${host}". Only localhost is allowed.`);
  }
  if (database !== "pungtaokong" && !database.endsWith("_test")) {
    throw new Error(
      `Refusing database "${database}". Use pungtaokong on this machine, or a name ending in _test.`,
    );
  }
  return { host, database };
}

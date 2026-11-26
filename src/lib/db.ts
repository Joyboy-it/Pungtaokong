import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { assertLocalTestDatabase, loadEnvFile } from "@/lib/env";

loadEnvFile(".env.test");
loadEnvFile(".env");

const target = assertLocalTestDatabase(process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL);
const connectionString = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("TEST_DATABASE_URL is missing");
}
void target;

const adapter = new PrismaPg(connectionString);

export const prisma = new PrismaClient({ adapter });

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction((tx) => fn(tx));
}

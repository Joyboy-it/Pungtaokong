import { redirect } from "next/navigation";

type Query = { page?: string | string[]; go?: string | string[]; edit?: string | string[]; status?: string | string[] };

/** ที่อยู่เดิมของตารางเลข ส่งต่อไปหน้าสมาชิกซึ่งเป็นตารางเลขแล้ว */
export default async function LegacyMemberNumbersPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    const text = Array.isArray(value) ? value[0] : value;
    if (text) params.set(key, text);
  }
  const text = params.toString();
  redirect(text ? `/app/members?${text}` : "/app/members");
}

import { redirect } from "next/navigation";

const SAFE_RETURN = /^\/app\/(auction|parties)\/[a-z0-9/_-]*(\?[a-z0-9=&_-]*)?$/i;

export default async function NewBidderRedirect({ searchParams }: { searchParams: Promise<{ return?: string | string[] }> }) {
  const raw = (await searchParams).return;
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  const returnTo = candidate && SAFE_RETURN.test(candidate) ? candidate : undefined;
  redirect(returnTo ? `/app/parties/new?return=${encodeURIComponent(returnTo)}` : "/app/parties/new");
}

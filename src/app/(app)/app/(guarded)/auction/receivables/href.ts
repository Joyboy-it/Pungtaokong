import type { AgingBucket, FollowUpFilter } from "@/modules/auction";

export function receivablesHref(next: {
  bucket?: AgingBucket | "";
  bidder?: string;
  q?: string;
  followUp?: FollowUpFilter | "";
}): string {
  const params = new URLSearchParams();
  if (next.bucket) params.set("bucket", next.bucket);
  if (next.bidder) params.set("bidder", next.bidder);
  if (next.q) params.set("q", next.q);
  if (next.followUp) params.set("followUp", next.followUp);
  const text = params.toString();
  return text ? `/app/auction/receivables?${text}` : "/app/auction/receivables";
}

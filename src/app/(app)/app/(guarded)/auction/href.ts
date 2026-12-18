import type { SaleSort, SaleStatusFilter, SaleTypeFilter } from "@/modules/auction";

export function auctionHref(next: {
  q?: string;
  type?: SaleTypeFilter | "";
  status?: SaleStatusFilter | "";
  sort?: SaleSort;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.type) params.set("type", next.type);
  if (next.status) params.set("status", next.status);
  if (next.sort && next.sort !== "newest") params.set("sort", next.sort);
  if (next.page && next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `/app/auction?${text}` : "/app/auction";
}

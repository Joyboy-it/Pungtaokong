import type { PartyKind, PartyRoleFilter, PartySort } from "@/modules/parties";

export function partiesHref(next: {
  q?: string;
  kind?: PartyKind | "";
  role?: PartyRoleFilter | "";
  sort?: PartySort;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.kind) params.set("kind", next.kind);
  if (next.role) params.set("role", next.role);
  if (next.sort && next.sort !== "newest") params.set("sort", next.sort);
  if (next.page && next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `/app/parties?${text}` : "/app/parties";
}

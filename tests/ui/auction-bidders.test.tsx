// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import BiddersPage from "@/app/(app)/app/(guarded)/auction/bidders/page";
import BidderDetailPage from "@/app/(app)/app/(guarded)/auction/bidders/[id]/page";
import NewBidderPage from "@/app/(app)/app/(guarded)/auction/bidders/new/page";
import DonorsPage from "@/app/(app)/app/(guarded)/auction/donors/page";

describe("old person links", () => {
  it("opens the shared registry", async () => {
    expect(() => BiddersPage()).toThrow("REDIRECT /app/parties");
    await expect(BidderDetailPage({ params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }) })).rejects.toThrow(
      "REDIRECT /app/parties/11111111-1111-4111-8111-111111111111",
    );
    await expect(NewBidderPage({ searchParams: Promise.resolve({ return: "/app/auction/sales/new?event=abc" }) })).rejects.toThrow(
      "REDIRECT /app/parties/new?return=%2Fapp%2Fauction%2Fsales%2Fnew%3Fevent%3Dabc",
    );
    expect(() => DonorsPage()).toThrow("REDIRECT /app/parties");
  });
});

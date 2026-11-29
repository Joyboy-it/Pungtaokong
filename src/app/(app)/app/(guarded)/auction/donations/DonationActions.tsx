"use client";

import { ActionPanel } from "../../ActionPanel";
import { actDonationAction, requestDonationReversalAction } from "./actions";
import type { AuctionActionSpec } from "../specs";

export function DonationActions({ id, specs, summary }: { id: string; specs: AuctionActionSpec[]; summary: string }) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) =>
        action === "reverse"
          ? requestDonationReversalAction({ id, reason: reason ?? "" })
          : actDonationAction({ id, action: action as "submit" | "review" | "sendBack" | "reject", ...(reason ? { reason } : {}) })
      }
    />
  );
}

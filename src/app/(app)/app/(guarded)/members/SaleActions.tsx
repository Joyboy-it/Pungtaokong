"use client";

import { ActionPanel } from "../ActionPanel";
import type { AuctionActionSpec } from "../auction/specs";
import { actSaleAction, requestSaleReversalAction } from "./actions";

export function SaleActions({ id, specs, summary }: { id: string; specs: AuctionActionSpec[]; summary: string }) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) =>
        action === "reverse"
          ? requestSaleReversalAction({ id, reason: reason ?? "" })
          : actSaleAction({ id, action: action as "submit" | "review" | "sendBack" | "reject", ...(reason ? { reason } : {}) })
      }
    />
  );
}

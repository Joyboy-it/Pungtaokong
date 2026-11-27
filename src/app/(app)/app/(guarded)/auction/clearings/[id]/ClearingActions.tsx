"use client";

import { ActionPanel } from "../../../ActionPanel";
import { actClearingAction, requestClearingReversalAction } from "../../actions";
import type { AuctionActionSpec } from "../../specs";

type Props = { id: string; specs: AuctionActionSpec[]; summary: string };

export function ClearingActions({ id, specs, summary }: Props) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) =>
        action === "reverse"
          ? requestClearingReversalAction({ id, reason: reason ?? "" })
          : actClearingAction({ id, action: action as "submit" | "review" | "sendBack" | "reject", ...(reason ? { reason } : {}) })
      }
    />
  );
}

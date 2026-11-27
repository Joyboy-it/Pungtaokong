"use client";

import { ActionPanel } from "../../../ActionPanel";
import { actPaymentAction, requestPaymentReversalAction } from "../../actions";
import type { AuctionActionSpec } from "../../specs";

type Props = { id: string; specs: AuctionActionSpec[]; summary: string };

export function PaymentActions({ id, specs, summary }: Props) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) =>
        action === "reverse"
          ? requestPaymentReversalAction({ id, reason: reason ?? "" })
          : actPaymentAction({ id, action: action as "submit" | "review" | "sendBack" | "reject", ...(reason ? { reason } : {}) })
      }
    />
  );
}

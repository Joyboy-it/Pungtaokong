"use client";

import { ActionPanel } from "../../../ActionPanel";
import { actWriteOffAction, requestWriteOffReversalAction } from "../../actions";
import type { AuctionActionSpec } from "../../specs";

type Props = { id: string; specs: AuctionActionSpec[]; summary: string };

export function WriteOffActions({ id, specs, summary }: Props) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) =>
        action === "reverse"
          ? requestWriteOffReversalAction({ id, reason: reason ?? "" })
          : actWriteOffAction({ id, action, ...(reason ? { reason } : {}) })
      }
    />
  );
}

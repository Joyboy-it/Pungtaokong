"use client";

import { ActionPanel } from "./ActionPanel";
import { actOnReversalAction } from "./reversal-actions";
import type { ReversalActionSpec } from "./reversal-specs";

export function ReversalActions({ id, specs, summary }: { id: string; specs: ReversalActionSpec[]; summary: string }) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) => actOnReversalAction({ id, action, ...(reason ? { reason } : {}) })}
    />
  );
}

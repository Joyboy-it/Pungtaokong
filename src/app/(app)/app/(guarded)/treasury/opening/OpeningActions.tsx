"use client";

import { ActionPanel } from "../../ActionPanel";
import type { ActionSpec } from "../../ActionPanel";
import { actOnOpeningAction, requestOpeningReversalAction } from "./actions";

export type OpeningActionKind = "review" | "approve" | "sendBack" | "reject" | "cancel" | "post" | "reverse";
export type OpeningActionSpec = ActionSpec<OpeningActionKind>;

type Props = {
  id: string;
  specs: OpeningActionSpec[];
  /** สรุปที่กล่องยืนยันต้องกล่าวซ้ำ เช่น "ของบัญชี ออมทรัพย์ รวม 12,500.00 บาท" */
  summary: string;
};

export function OpeningActions({ id, specs, summary }: Props) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) =>
        action === "reverse"
          ? requestOpeningReversalAction({ id, reason: reason ?? "" })
          : actOnOpeningAction({ id, action, ...(reason ? { reason } : {}) })
      }
    />
  );
}

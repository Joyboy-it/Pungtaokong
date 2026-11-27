"use client";

import { ActionPanel } from "../../../ActionPanel";
import { actSaleAction, requestSaleReversalAction } from "../../actions";
import type { AuctionActionSpec } from "../../specs";

type Props = {
  id: string;
  specs: AuctionActionSpec[];
  /** สรุปที่กล่องยืนยันต้องกล่าวซ้ำ เช่น "ของคุณสมชาย รวม 50,000.00 บาท" */
  summary: string;
};

export function SaleActions({ id, specs, summary }: Props) {
  return (
    <ActionPanel
      specs={specs}
      summary={summary}
      run={(action, reason) =>
        action === "reverse"
          ? requestSaleReversalAction({ id, reason: reason ?? "" })
          : actSaleAction({ id, action, ...(reason ? { reason } : {}) })
      }
    />
  );
}

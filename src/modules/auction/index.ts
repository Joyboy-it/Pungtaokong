import * as bidders from "./internal/bidders";
import * as products from "./internal/products";
import * as reports from "./internal/reports";
import * as events from "./internal/events";
import * as followUps from "./internal/follow-ups";
import * as receivables from "./internal/receivables";
import * as clearings from "./internal/clearings";
import * as payments from "./internal/payments";
import * as sales from "./internal/sales";
import * as writeOffs from "./internal/write-offs";

export const auction = {
  events: {
    create: events.create,
    update: events.update,
    get: events.get,
    list: events.list,
    summary: events.summary,
  },
  products: {
    create: products.create,
    update: products.update,
    get: products.get,
    list: products.list,
    remove: products.remove,
  },
  reports: {
    summary: reports.summary,
  },
  bidders: {
    create: bidders.create,
    update: bidders.update,
    get: bidders.get,
    list: bidders.list,
    anonymize: bidders.anonymize,
  },
  sales: {
    createDraft: sales.createDraft,
    createOpening: sales.createOpening,
    saveDraft: sales.saveDraft,
    act: sales.act,
    get: sales.get,
    list: sales.list,
    outstanding: sales.outstanding,
    requestReversal: sales.requestReversal,
  },
  payments: {
    createDraft: payments.createDraft,
    saveDraft: payments.saveDraft,
    attachProof: payments.attachProof,
    removeProof: payments.removeProof,
    openProof: payments.openProof,
    act: payments.act,
    get: payments.get,
    list: payments.list,
    requestReversal: payments.requestReversal,
  },
  cheques: {
    listPending: clearings.listPending,
    createClearing: clearings.createClearing,
    act: clearings.act,
    getClearing: clearings.getClearing,
    requestReversal: clearings.requestReversal,
  },
  writeOffs: {
    createDraft: writeOffs.createDraft,
    saveDraft: writeOffs.saveDraft,
    act: writeOffs.act,
    get: writeOffs.get,
    list: writeOffs.list,
    requestReversal: writeOffs.requestReversal,
  },
  receivables: {
    list: receivables.list,
    byBidder: receivables.byBidder,
  },
  followUps: {
    add: followUps.add,
    list: followUps.list,
  },
};

export { AuctionError } from "./internal/errors";
export type { AuctionErrorCode } from "./internal/errors";
export { ANONYMIZED_NAME } from "./internal/types";
export { AGING_BUCKETS } from "./internal/types";
export type {
  AgingBucket,
  FollowUpInput,
  FollowUpRow,
  ReceivableRow,
  BidderInput,
  BidderKind,
  BidderRow,
  ProductInput,
  ProductRow,
  ProductStatus,
  Settlement,
  ChequeRow,
  ClearingAction,
  ClearingDetail,
  EventDetail,
  EventInput,
  EventRow,
  EventSummary,
  OpeningSaleInput,
  PaymentAction,
  PaymentDetail,
  PaymentDraftPatch,
  PaymentMethod,
  PaymentRow,
  SaleAction,
  SaleDetail,
  SaleDraftPatch,
  SaleItemInput,
  SaleKind,
  SaleRow,
  WriteOffAction,
  WriteOffDetail,
  WriteOffInput,
  WriteOffRow,
} from "./internal/types";

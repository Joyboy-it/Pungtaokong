import * as bidders from "./internal/bidders";
import * as products from "./internal/products";
import * as reports from "./internal/reports";
import * as followUps from "./internal/follow-ups";
import * as receivables from "./internal/receivables";
import * as payments from "./internal/payments";
import * as sales from "./internal/sales";
import * as writeOffs from "./internal/write-offs";

export const auction = {
  products: {
    create: products.create,
    update: products.update,
    get: products.get,
    list: products.list,
    listActive: products.listActive,
    locations: products.locations,
    popularIds: products.popularIds,
    remove: products.remove,
    setPhoto: products.setPhoto,
    removePhoto: products.removePhoto,
    openPhoto: products.openPhoto,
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
    postDirect: sales.postDirect,
    get: sales.get,
    list: sales.list,
    summary: sales.summary,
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
    postDirect: payments.postDirect,
    get: payments.get,
    list: payments.list,
    requestReversal: payments.requestReversal,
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
  FollowUpFilter,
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
  SaleSort,
  SaleStatusFilter,
  SaleSummary,
  SaleTypeFilter,
  WriteOffAction,
  WriteOffDetail,
  WriteOffInput,
  WriteOffRow,
} from "./internal/types";

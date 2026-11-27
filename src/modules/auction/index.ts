import * as bidders from "./internal/bidders";
import * as events from "./internal/events";
import * as sales from "./internal/sales";

export const auction = {
  events: {
    create: events.create,
    update: events.update,
    get: events.get,
    list: events.list,
    summary: events.summary,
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
};

export { AuctionError } from "./internal/errors";
export type { AuctionErrorCode } from "./internal/errors";
export { ANONYMIZED_NAME } from "./internal/types";
export type {
  BidderInput,
  BidderKind,
  BidderRow,
  EventDetail,
  EventInput,
  EventRow,
  EventSummary,
  OpeningSaleInput,
  SaleAction,
  SaleDetail,
  SaleDraftPatch,
  SaleItemInput,
  SaleKind,
  SaleRow,
} from "./internal/types";

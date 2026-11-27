import * as bidders from "./internal/bidders";
import * as events from "./internal/events";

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
} from "./internal/types";

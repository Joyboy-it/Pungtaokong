import { act, get, isReversed, list, request } from "./internal/store";

export const reversals = { request, act, get, list, isReversed };

export { ReversalError } from "./internal/errors";
export type { ReversalErrorCode } from "./internal/errors";
export type { ReversalAction, ReversalRow } from "./internal/store";

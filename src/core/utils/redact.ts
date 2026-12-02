import { RQ_PASSWORD } from "../../constants/queryParams";

export const REDACTED_VALUE = "[REDACTED]";

// Query params that carry a credential and must never reach a log or a HAR entry.
const SENSITIVE_QUERY_PARAMS: string[] = [RQ_PASSWORD];

// Also matches the bracketed forms that Express's query parser folds into the
// same param: `rq_password[]`, `rq_password[0]`, `[rq_password]` and
// `[rq_password][x]`.
const isSensitiveQueryKey = (key: string): boolean => {
  return SENSITIVE_QUERY_PARAMS.some(
    (param) =>
      key === param ||
      key.startsWith(`${param}[`) ||
      key.startsWith(`[${param}]`)
  );
};

/**
 * Returns a copy of a parsed query object with every credential value replaced
 * by `[REDACTED]`, for logging. The original object is not modified.
 */
export const redactQueryParams = (
  query: Record<string, unknown> | undefined | null
): Record<string, unknown> => {
  const redacted: Record<string, unknown> = { ...(query || {}) };

  Object.keys(redacted).forEach((key) => {
    if (isSensitiveQueryKey(key)) {
      redacted[key] = REDACTED_VALUE;
    }
  });

  return redacted;
};

const decodeQueryKey = (rawKey: string): string => {
  try {
    return decodeURIComponent(rawKey.replace(/\+/g, " "));
  } catch (e) {
    return rawKey;
  }
};

/**
 * Returns the URL with every credential query param value replaced by
 * `[REDACTED]`, for logging. Keys are matched after decoding, so an encoded
 * key such as `rq%5Fpassword` is redacted too. Every other part of the URL is
 * kept as is, and a URL with nothing to redact is returned unchanged.
 */
export const redactUrl = (url: string): string => {
  if (typeof url !== "string") {
    return url;
  }

  const queryStart = url.indexOf("?");
  if (queryStart === -1) {
    return url;
  }

  const hashStart = url.indexOf("#", queryStart);
  const queryEnd = hashStart === -1 ? url.length : hashStart;
  const query = url.slice(queryStart + 1, queryEnd);

  let changed = false;
  const parts = query.split("&").map((part) => {
    const separator = part.indexOf("=");
    const rawKey = separator === -1 ? part : part.slice(0, separator);

    if (!isSensitiveQueryKey(decodeQueryKey(rawKey))) {
      return part;
    }

    changed = true;
    return `${rawKey}=${REDACTED_VALUE}`;
  });

  if (!changed) {
    return url;
  }

  return `${url.slice(0, queryStart)}?${parts.join("&")}${url.slice(queryEnd)}`;
};

import { Response } from "express";

import { HttpStatusCode } from "../../enums/mockServerResponse";
import { MockServerResponse } from "../../types";

// Every user's mocks are served from the same origin, so a mock must never be
// served as a page that runs in that origin.
const HTML_MEDIA_TYPES = ["text/html", "application/xhtml+xml"];

const DEFAULT_CONTENT_TYPE = "text/plain; charset=utf-8";

export const HTML_NOT_SUPPORTED_MESSAGE = "HTML responses are not supported by the mock server";

// Author headers that are dropped from mock responses.
// `Service-Worker-Allowed` widens the scope a service worker can control.
const REMOVED_RESPONSE_HEADERS = ["service-worker-allowed"];

// The media type of a Content-Type value, lower-cased and without parameters:
// `TEXT/HTML; charset=UTF-8` -> `text/html`.
const getMediaType = (contentType: unknown): string => {
  if (typeof contentType !== "string") {
    return "";
  }
  return contentType.split(";")[0].trim().toLowerCase();
};

/**
 * Returns the response the mock server may actually send:
 * - a mock whose content type is HTML is refused with a 403 (HTML is not
 *   served at all, legacy mocks included);
 * - a mock with no content type is sent as `text/plain` instead of Express's
 *   default `text/html`;
 * - author headers in REMOVED_RESPONSE_HEADERS are dropped.
 * Everything else is returned as is.
 */
export const toServableMockResponse = (mockResponse: MockServerResponse): MockServerResponse => {
  const headers: Record<string, string> = {};
  let contentType: unknown;

  Object.keys(mockResponse.headers || {}).forEach((key) => {
    const name = key.toLowerCase();
    if (REMOVED_RESPONSE_HEADERS.includes(name)) {
      return;
    }
    if (name === "content-type") {
      contentType = mockResponse.headers[key];
    }
    headers[key] = mockResponse.headers[key];
  });

  const mediaType = getMediaType(contentType);

  if (HTML_MEDIA_TYPES.includes(mediaType)) {
    return {
      statusCode: HttpStatusCode.FORBIDDEN,
      headers: { "Content-Type": DEFAULT_CONTENT_TYPE },
      body: HTML_NOT_SUPPORTED_MESSAGE,
      metadata: mockResponse.metadata,
    };
  }

  if (!mediaType) {
    Object.keys(headers)
      .filter((key) => key.toLowerCase() === "content-type")
      .forEach((key) => delete headers[key]);
    headers["Content-Type"] = DEFAULT_CONTENT_TYPE;
  }

  return { ...mockResponse, headers };
};

/**
 * Headers set on every mock response after the author's headers, so a mock
 * can't remove them:
 * - `X-Content-Type-Options: nosniff`, so a browser never treats a body as a
 *   type other than the one declared;
 * - `Content-Security-Policy: sandbox`, appended to any CSP the mock sets, so
 *   a document opened from a mock (for example SVG or XML) runs no script
 *   and gets an isolated origin. It has no effect on responses fetched by
 *   apps.
 */
export const applySecurityHeaders = (res: Response): void => {
  res.set("X-Content-Type-Options", "nosniff");
  res.append("Content-Security-Policy", "sandbox");
};

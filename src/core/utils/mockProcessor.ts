import { timingSafeEqual } from "crypto";

// Default upper bound for a mock response's latency, in ms.
export const DEFAULT_MAX_LATENCY = 5000;

/**
 * The latency to actually wait, in ms. A negative, non-numeric or non-finite
 * latency waits 0 ms, and a latency above `maxLatency` is capped at it. An
 * invalid `maxLatency` falls back to DEFAULT_MAX_LATENCY.
 */
export const getEffectiveLatency = (latency: unknown, maxLatency: number = DEFAULT_MAX_LATENCY): number => {
    const cap = Number.isFinite(maxLatency) && maxLatency >= 0 ? maxLatency : DEFAULT_MAX_LATENCY;
    const requested = Number(latency);

    if(!Number.isFinite(requested) || requested <= 0) {
        return 0;
    }

    return Math.min(requested, cap);
};

// Compares two strings in constant time. Both are encoded as UTF-16 code units
// (so two strings have the same bytes exactly when they are equal) and padded
// to the same length, which timingSafeEqual requires; the lengths are then
// compared separately.
const constantTimeEquals = (a: string, b: string): boolean => {
    const bytesA = Buffer.from(a, "utf16le");
    const bytesB = Buffer.from(b, "utf16le");
    const length = Math.max(bytesA.length, bytesB.length);

    const paddedA = Buffer.alloc(length);
    const paddedB = Buffer.alloc(length);
    bytesA.copy(paddedA);
    bytesB.copy(paddedB);

    const sameBytes = timingSafeEqual(paddedA, paddedB);
    return sameBytes && bytesA.length === bytesB.length;
};

export const validatePassword = (
    savedPassword: string | undefined,
    requestPassword: string | undefined
): boolean => {
    if(savedPassword) {
        if(!requestPassword) {
            return false;
        }

        // Not a pair of strings (a query param can also parse to an array or
        // an object): keep the plain strict comparison.
        if(typeof savedPassword !== "string" || typeof requestPassword !== "string") {
            return savedPassword === requestPassword;
        }

        // Constant-time compare, so the response time does not reveal how much
        // of the password matched.
        if(!constantTimeEquals(savedPassword, requestPassword)) {
            return false;
        }
    }
    return true;
}

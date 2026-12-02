import { createHash, timingSafeEqual } from "crypto";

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

// Fixed-length digest of the string's UTF-16 code units, so two strings have
// the same digest exactly when they are equal.
const passwordDigest = (password: string): Buffer => {
    return createHash("sha256").update(Buffer.from(password, "utf16le")).digest();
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
        if(!timingSafeEqual(passwordDigest(savedPassword), passwordDigest(requestPassword))) {
            return false;
        }
    }
    return true;
}

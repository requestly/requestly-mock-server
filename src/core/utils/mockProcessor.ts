import { createHash, timingSafeEqual } from "crypto";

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

// The provider refusing the run for the login, as its error text says it ("401 Unauthorized", "not logged in", "token
// expired"): like a usage limit, an answer that nothing was spent on. A 5xx or a dropped stream is not one.
const AUTH_REFUSAL = /\b(?:http|status|error)\W{0,3}40[13]\b|\bunauthori[sz]ed\b|\bnot logged in\b|\blog ?in again\b|\binvalid (?:api key|token|credentials)\b|\btoken (?:has )?(?:expired|been revoked)\b|\bauthentication (?:failed|required|error)\b/i;

export function isAuthRefusal(message: string): boolean {
  return AUTH_REFUSAL.test(message);
}

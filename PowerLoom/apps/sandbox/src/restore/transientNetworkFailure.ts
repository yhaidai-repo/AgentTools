// A restore step that ended because the connection to a registry dropped, which a second try usually survives: a TLS handshake that ended early, a reset or
// closed connection, a timeout, a name lookup that failed for the moment. Anything the registry or the proxy answered (a refused host, a missing package, a
// wrong sign-in, a server error) is not one: it would end the same way.
const TRANSIENT = [
  /tls handshake eof/i,
  /unexpected eof/i,
  /close_notify/i,
  /connection (?:was )?reset/i,
  /\bECONNRESET\b/,
  /connection closed before message completed/i,
  /the response ended prematurely/i,
  /the ssl connection could not be established/i,
  /socket hang up/i,
  /network socket disconnected/i,
  /\bETIMEDOUT\b/,
  /\bEAI_AGAIN\b/,
  /temporary failure in name resolution/i,
];

const ANSWERED = [/not one of the vault's package hosts/i, /\b40[1347]\b/, /\b(?:NU1101|NU1102|NU1301)\b.*\b40[134]\b/];

export function isTransientNetworkFailure(output: string): boolean {
  return TRANSIENT.some((pattern) => pattern.test(output)) && !ANSWERED.some((pattern) => pattern.test(output));
}

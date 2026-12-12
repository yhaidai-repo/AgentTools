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

// A status counts only beside its own words: a bare 403 is as likely an SDK folder (sdk/8.0.403), a line number or a duration.
const ANSWERED = [/not one of the vault's package hosts/i, /\b(?:HTTP\/[\d.]+|status(?: code)?(?: does not indicate success)?:?)\s*40[1347]\b/i, /\b40[1347]\s+\(?(?:Unauthorized|Forbidden|Not Found|Proxy Authentication Required)/i];

export function isTransientNetworkFailure(output: string): boolean {
  return TRANSIENT.some((pattern) => pattern.test(output)) && !ANSWERED.some((pattern) => pattern.test(output));
}

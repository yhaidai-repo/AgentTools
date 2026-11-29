const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);
const HOST_OF_URL = /^(https?:\/\/(?:[^@/?#]*@)?)(\[[^\]]*\]|[^:/?#]*)/i;

function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

// The vault is a cookie, and a cookie is per host name (not per port): the apps share it only while the browser reaches
// them all on one host name. Only localhost and 127.0.0.1 are exchanged: the apps may listen on IPv4 only, so a page on
// [::1] keeps the configured addresses. A link between apps on this PC keeps the host name the browser is on; a configured real host
// (remote use) stays as configured.
export function withBrowserHost(url: string, browserHostname: string): string {
  if (!URL.canParse(url) || !isLoopbackHost(browserHostname) || !isLoopbackHost(new URL(url).hostname)) {
    return url;
  }

  return url.replace(HOST_OF_URL, `$1${browserHostname}`);
}

// The host name of a Host header value ("localhost:3100" gives "localhost", "[::1]:3100" gives "[::1]").
export function hostnameOfHostHeader(host: string | null): string {
  return host !== null && URL.canParse(`http://${host}`) ? new URL(`http://${host}`).hostname : "";
}

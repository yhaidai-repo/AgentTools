// A host name, IPv4 address or bracketed IPv6 address with an optional port. Anything else could widen --allow-net:
// a comma adds a second host, an empty entry or a wildcard opens more than the manifest shows.
const HOST = /^(\[[0-9a-f:.]+\]|[a-z0-9]([a-z0-9.-]*[a-z0-9])?)(:(?<port>\d{1,5}))?$/i;

// The host as a request names it ("127.1" is 127.0.0.1), with its port if one was written; null when it isn't a host.
export function canonicalHost(host: string): string | null {
  const written = HOST.exec(host);
  const url = `http://${host}`;

  if (written === null || !URL.canParse(url)) {
    return null;
  }

  const { hostname } = new URL(url);
  const port = written.groups?.port;

  // Taken from the text, because a URL drops port 80 and a host without a port allows every port.
  return port === undefined ? hostname : `${hostname}:${Number(port)}`;
}

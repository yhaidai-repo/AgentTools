import { BlockList, isIP } from "node:net";
import { canonicalHost } from "./canonicalHost";

const INTERNAL_SUFFIX = /(^|\.)(internal|local|localhost|localdomain|home\.arpa|lan|svc)$/;
const INTERNAL_ADDRESSES = internalAddresses();

// Why an action may not declare this host, or null. Names are judged as written: a public name that resolves to a
// private address passes, because --allow-net matches names.
export function hostProblem(host: string): string | null {
  const canonical = canonicalHost(host);

  if (canonical === null) {
    return `"${host}" isn't a host name an action can declare (host or host:port).`;
  }

  if (isInternal(withoutPortAndBrackets(canonical))) {
    return `"${host}" is an internal host: an action can declare only outside hosts.`;
  }

  return null;
}

function withoutPortAndBrackets(canonical: string): string {
  return canonical.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
}

function isInternal(name: string): boolean {
  const version = isIP(name);

  if (version === 0) {
    // A name without a dot is this machine or a neighbour on its network, such as a compose service.
    return !name.includes(".") || INTERNAL_SUFFIX.test(name);
  }

  return INTERNAL_ADDRESSES.check(name, version === 4 ? "ipv4" : "ipv6");
}

// Addresses of this machine and its own networks. An IPv4 rule also matches the address written as IPv4-mapped IPv6.
function internalAddresses(): BlockList {
  const list = new BlockList();

  // 0.0.0.0 also reaches this machine; 198.18/15 is for benchmarking inside a network.
  list.addSubnet("0.0.0.0", 8, "ipv4");
  list.addSubnet("127.0.0.0", 8, "ipv4");
  list.addSubnet("10.0.0.0", 8, "ipv4");
  list.addSubnet("172.16.0.0", 12, "ipv4");
  list.addSubnet("192.168.0.0", 16, "ipv4");
  list.addSubnet("169.254.0.0", 16, "ipv4");
  list.addSubnet("100.64.0.0", 10, "ipv4");
  list.addSubnet("198.18.0.0", 15, "ipv4");
  // ::/96 holds ::, ::1 and the IPv4-compatible addresses; NAT64 and 6to4 carry an IPv4 address that may be internal.
  list.addSubnet("::", 96, "ipv6");
  list.addSubnet("64:ff9b::", 96, "ipv6");
  list.addSubnet("2002::", 16, "ipv6");
  list.addSubnet("fe80::", 10, "ipv6");
  list.addSubnet("fec0::", 10, "ipv6");
  list.addSubnet("fc00::", 7, "ipv6");

  return list;
}

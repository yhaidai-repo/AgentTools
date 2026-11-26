import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hostProblem } from "./hostProblem";

const OUTSIDE = [
  "example.com",
  "API.example.com:443",
  "localhost.example.com",
  "internal.example.com",
  "8.8.8.8:53",
  "172.32.0.1",
  "100.128.0.1",
  "[2606:4700::1111]:443",
  "[::ffff:8.8.8.8]",
  "198.20.0.1",
  "198.17.255.255",
  "svc.example.com",
  "lan.example.com",
  "example.svclan",
];

const INTERNAL = [
  "localhost",
  "LocalHost:3000",
  "powerloom",
  "devhub:7077",
  "web",
  "host.docker.internal",
  "db.corp.internal:5432",
  "printer.local",
  "app.localhost",
  "Host.Docker.INTERNAL",
  // Loopback, private, link-local, CGNAT and unspecified addresses, also in their other spellings.
  "127.0.0.1",
  "127.1",
  "0x7f.0.0.1",
  "2130706433",
  "0.0.0.0",
  "10.1.2.3:80",
  "172.16.0.1",
  "172.31.255.255",
  "192.168.1.10",
  "169.254.169.254",
  "100.64.0.1",
  "100.127.255.255",
  "[::1]:8080",
  "[0:0:0:0:0:0:0:1]",
  "[::]",
  "[fe80::1]",
  "[febf::1]",
  "[fc00::1]",
  "[fd12:3456::1]",
  "[::ffff:127.0.0.1]",
  "[::ffff:10.0.0.1]",
  "[::ffff:c0a8:1]",
  "nas.localdomain",
  "router.home.arpa",
  "home.arpa",
  "printer.lan",
  "api.default.svc",
  "198.18.0.1",
  "198.19.255.255",
  "[fec0::1]",
  "[feff::1]",
  "[::7f00:1]",
  "[::10.0.0.1]",
  "[64:ff9b::7f00:1]",
  "[64:ff9b::808:808]",
  "[2002:7f00:1::]",
];

const MALFORMED = ["", "a.com,b.com", "*.example.com", "http://example.com", "example.com/path", "--allow-all", "example.com.", "::1", "example.com:99999", "999.1.1.1"];

describe("a host an action declares", () => {
  for (const host of OUTSIDE) {
    it(`may be "${host}"`, () => {
      assert.equal(hostProblem(host), null);
    });
  }

  for (const host of INTERNAL) {
    it(`may not be the internal "${host}"`, () => {
      assert.match(hostProblem(host) ?? "", /is an internal host/);
    });
  }

  for (const host of MALFORMED) {
    it(`may not be the malformed "${host}"`, () => {
      assert.match(hostProblem(host) ?? "", /isn't a host name/);
    });
  }
});

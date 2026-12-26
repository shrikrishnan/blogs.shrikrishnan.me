---
title: "Node's SELF_SIGNED_CERT_IN_CHAIN: trusting a private CA"
description: "Node ignores your OS trust store by default. Three ways to trust a private CA, tested with a local TLS server and a throwaway CA, and one to avoid."
pubDate: 2027-01-03T08:00:00+05:30
tags: ["nodejs", "tls", "networking"]
---

> **How I checked this:** Tested with Node 22.22.2, a local HTTPS server and a throwaway CA. I had no real inspecting proxy, and I did not test `--use-system-ca` against a CA in the system store.

**Short answer:** The Node error `SELF_SIGNED_CERT_IN_CHAIN` means that the chain of the server ends in a CA that Node does not trust. Trust that CA with `NODE_EXTRA_CA_CERTS` or `tls.setDefaultCACertificates`, and do not set `NODE_TLS_REJECT_UNAUTHORIZED=0`.

A tool that worked in the browser and in `curl` failed in Node with `SELF_SIGNED_CERT_IN_CHAIN`. The browser uses the
operating system's certificate store, and Node, by default, uses its own bundled list of public CAs. When a network adds
its own CA, which companies often do when they inspect TLS traffic, the OS trusts it and Node does not.

I could not reproduce a real inspecting proxy. What I could do is build the same situation locally: a throwaway CA, a
server certificate signed by it, an HTTPS server, and Node 22.22.2 as the client.

## The error and what it means

With the server sending its certificate and the CA certificate, and Node not knowing the CA, the error was (code first,
then the message):

```text
SELF_SIGNED_CERT_IN_CHAIN: self-signed certificate in certificate chain
```

When the server sent only its own certificate, the code was different:

```text
UNABLE_TO_VERIFY_LEAF_SIGNATURE: unable to verify the first certificate
```

Both mean "I cannot build a path from this certificate to a CA that I trust".

I also counted the certificates that Node knows: 144 in the bundled list, 144 as the default set, and 123 in the system
store of this machine. The system store is a separate list, and it is not used unless you ask for it.

## Three ways that worked

**1. `NODE_EXTRA_CA_CERTS`.** Point the environment variable at a PEM file with the extra CA. It needs no code change and
adds to the default list:

```powershell
$env:NODE_EXTRA_CA_CERTS = "C:\certs\company-root.pem"
node app.js
```

**2. In code, with `tls.setDefaultCACertificates`.** Useful for a tool that you ship to other people. Keep the defaults
and add one certificate:

```js
import tls from "node:tls";
import fs from "node:fs";

const ca = fs.readFileSync("company-root.pem", "utf8");
tls.setDefaultCACertificates([...tls.getCACertificates("default"), ca]);
```

**3. `--use-system-ca`.** Node 22.22.2 accepts this flag, which makes it read the operating system's store. I confirmed
that the flag exists, but I did not test it against a CA in the store, so check it on your own machine before you rely
on it.

## The one to avoid

`NODE_TLS_REJECT_UNAUTHORIZED=0` makes the error disappear, and it also disables the check that protects you from a
real attacker. A tool that does this is not secure on any network. Trust the specific CA instead.

## Takeaways

- Browser and `curl` working only proves that the OS trusts the chain.
- The error code tells you what the server sent. `SELF_SIGNED_CERT_IN_CHAIN` means that the chain was complete and the
  root is unknown, and `UNABLE_TO_VERIFY_LEAF_SIGNATURE` means that the server did not send the intermediate.
- Ask for the CA as a PEM file, and trust that file, not "everything".

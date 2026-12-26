---
title: "A localhost-only server still needs a Host header check"
description: "Binding to 127.0.0.1 does not stop a web page from reaching your local tool through DNS rebinding. A Host check is the cheap defence. Tested locally."
pubDate: 2027-01-16T08:00:00+05:30
tags: ["security", "python", "http"]
---

> **How I checked this:** Partly tested. The Host check ran against a local server. I did not build a DNS rebinding attack. The diagrams are simplified pictures of what I tested and read.

**Short answer:** A server that is bound to `127.0.0.1` can still be reached by a web page through DNS rebinding. Compare the `Host` header with a short list of exact values and answer `403` to everything else.

When I write a small local tool with a web interface, I bind it to `127.0.0.1` and consider it private. Nothing outside
the machine can connect. That is true for the network, and it misses the other client on the machine that I use all day:
the browser.

## Words to know first

- **localhost and 127.0.0.1:** the address that means "this computer".
- **Host header:** the name that the browser says it is visiting. It is sent with every request.
- **DNS:** the system that turns a name such as `example.com` into an address.
- **DNS rebinding:** a trick in which the name of a website first points to the attacker and then to `127.0.0.1`, so that a web page can talk to your local tool. I did not build this attack.

![A page from attacker.example is open in your browser. The name is changed to point to 127.0.0.1, so the browser sends a request to your local tool with the header Host attacker.example. The Host check does not find that name in its list and answers 403 Forbidden.](/images/localhost-server-host-header-check/rebinding-and-host-check.svg)

*Picture 1: the attack is described from general documentation, only the Host check was tested.*

## The gap

A web page from any site can make requests from your browser, and your browser can reach `127.0.0.1`. Normally the
same-origin policy stops the page from reading the answers. DNS rebinding is the trick that gets around it: the
attacker's domain first resolves to the attacker's server, then, with a short time to live, to `127.0.0.1`. The browser
still believes that it is talking to the attacker's origin, so the page can read what your tool returns.

One thing does not change in such a request: the `Host` header says the attacker's name, not `127.0.0.1` or
`localhost`. A server that checks the header can refuse it.

I only tested the check in this post. I did not build a rebinding attack, so the description above comes from the
general documentation of the attack.

## The check

The tool knows its own address and port, so it can build the list of acceptable values:

```python
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        allowed = {f"127.0.0.1:{self.server.server_port}", f"localhost:{self.server.server_port}"}
        if self.headers.get("Host") not in allowed:
            self.send_error(403, "Forbidden Host")
            return
        ...
```

I started the server on a free port and sent four requests with different `Host` values:

```text
Host: 127.0.0.1:65232              -> 200 OK
Host: localhost:65232              -> 200 OK
Host: attacker.example:65232       -> 403 Forbidden Host
Host: attacker.example             -> 403 Forbidden Host
```

![The values 127.0.0.1 with the port and localhost with the port were answered with 200 OK. The values attacker.example with the port and attacker.example without a port were answered with 403 Forbidden.](/images/localhost-server-host-header-check/four-host-values.svg)

*Picture 2: only exact values from the list get through.*

## Do it for every entry point

- Check `Host` on every request, not only on pages. The data endpoints matter most.
- For requests that change something (`POST`, `PUT`, `DELETE`), check `Origin` as well. The
  [post about `Origin: null`](/posts/form-post-origin-null-referrer-policy/) shows a trap in that check.
- Keep the list short and exact. A wildcard such as "anything ending in localhost" defeats the purpose.
- If the tool holds a secret, such as a token, assume that any page you visit can try to call it, and protect the
  sensitive endpoints with more than the check above.

## Takeaway

`127.0.0.1` limits who can open a connection. It does not tell you which page in your browser asked. Five lines that
compare the `Host` header close the gap that costs almost nothing to close.

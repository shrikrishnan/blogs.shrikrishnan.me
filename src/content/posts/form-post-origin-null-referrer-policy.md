---
title: "Why my form POST arrived with Origin: null"
description: "A strict Referrer-Policy: no-referrer made a same-origin form POST send Origin: null, and my CSRF check rejected it. What I measured in Chromium."
pubDate: 2027-01-01T08:00:00+05:30
tags: ["http", "security", "browsers"]
---

> **How I checked this:** Tested in Chromium 159 only, with a small local server. Other browsers were not tested.

**Short answer:** A same-origin form POST sends `Origin: null` when the page is served with `Referrer-Policy: no-referrer`. Use `Referrer-Policy: same-origin` for pages that post to their own site, or accept `Sec-Fetch-Site: same-origin` in the check.

A page of mine showed a consent button. The server rejected the click with `403 Forbidden Origin`, although the form
posted to the same host it came from. The cause was a security header that I had added on purpose.

## The setup

The server has a simple CSRF guard: for a `POST`, the `Origin` header must match the server's own host. The page was
served with `Referrer-Policy: no-referrer`, because it is a sign-in page and I did not want the URL to leak to anyone.

## What the browser sent

I wrote a small server that records the request headers, served a page with a form that posts to itself, and submitted
it in Chromium 159 under three policies:

| Referrer-Policy on the page | `Origin` header on the form POST        |
| --------------------------- | --------------------------------------- |
| default (none set)          | `http://127.0.0.1:PORT`                 |
| `same-origin`               | `http://127.0.0.1:PORT`                 |
| `no-referrer`               | `null` (and no `Referer` header at all) |

With `no-referrer`, the browser also hides the origin of a form `POST`, and it sends the literal string `null`. My guard
compared `null` with the host, did not find a match, and answered 403. The header `Sec-Fetch-Site: same-origin` was
present in all three cases.

## Fixes

1. Use `Referrer-Policy: same-origin` on pages that post forms to their own site. Other sites still get no referrer from
   that page, which was the privacy goal anyway.
2. In the guard, trust `Sec-Fetch-Site: same-origin` as one valid signal, next to a matching `Origin`:

```python
def is_same_site(headers, host):
    if headers.get("Sec-Fetch-Site") == "same-origin":
        return True
    return headers.get("Origin") in (f"http://{host}", f"https://{host}")
```

`Sec-Fetch-Site` is set by browsers and cannot be changed by page script, but other clients can send any value they
like. The guard protects users against cross-site requests from their own browser. It is not authentication, so keep
the real checks as well.

I would not accept `Origin: null` as valid. That value is also sent by sandboxed frames and some redirects, which are
cases a CSRF guard should keep out.

## Takeaways

- `Origin: null` usually means "the browser chose to hide it". A header that I added for one purpose changed what
  another part of the system received.
- Test the exact page with the exact response headers. A test page without the headers would have passed.
- I only measured Chromium. Other browsers can behave differently, so test the ones that your users have.

---
title: "Handling HTTP 429 in plain Python: honour Retry-After"
description: "A small retry helper for rate-limited APIs: read Retry-After as seconds or a date, cap the wait and stop after a few tries. Tested with a local server."
pubDate: 2027-01-13T08:00:00+05:30
tags: ["python", "http", "api"]
---

> **How I checked this:** Tested against a local server with Python 3.12.10. The batching figures are arithmetic, not measurements.

**Short answer:** On `429 Too Many Requests`, wait for the number of seconds (or the date) in the `Retry-After` header, cap the wait, and give up after a few tries. A short helper does it with `urllib`.

An API that you call in a loop will sooner or later answer `429 Too Many Requests`. Treating it as an error is wrong,
and so is sleeping for a fixed time. The server has already told you how long to wait, in the `Retry-After` header.

This is the small helper that I use now, and a test of it against a local server that says 429 twice.

## The helper

`Retry-After` has two forms: a number of seconds, or an HTTP date. The helper accepts both, caps the wait so that a bad
value cannot freeze a job, and gives up after a few attempts:

```python
import email.utils
import time
import urllib.error
import urllib.request


def retry_after_seconds(value, attempt, cap=30.0):
    if value is None:
        return min(cap, 2.0**attempt)          # no header: back off 1, 2, 4, 8 ...
    if value.strip().isdigit():
        return min(cap, float(value))
    when = email.utils.parsedate_to_datetime(value)
    return max(0.0, min(cap, when.timestamp() - time.time()))


def get(url, retries=5):
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(url, timeout=10) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == retries:
                raise
            time.sleep(retry_after_seconds(error.headers.get("Retry-After"), attempt))
```

Only `429` is retried. Everything else, including the last 429, is raised to the caller.

## The test

A local server answers the first two requests with `429` and `Retry-After: 1`, then returns 200:

```text
attempt 1: 429, Retry-After='1', sleeping 1.0s
attempt 2: 429, Retry-After='1', sleeping 1.0s
result: {"ok": true}
requests seen by the server: 3, total time 2.1s
gaps between requests: [1.0, 1.0]
```

The gaps between the requests match the header. The other branches of the helper, checked directly (for the date form I
built a date 3 seconds ahead of the current time, and the helper waited 2.1 s because the date is rounded to whole
seconds):

```text
date form: 'Sat, 26 Dec 2026 11:21:32 GMT' -> 2.1 s
no header, attempts 0..4 -> [1.0, 2.0, 4.0, 8.0, 16.0]
huge value capped: 30.0 s
```

## Besides retrying

- **Send fewer requests.** If you fetch 100 records one by one, you make 100 calls. A query that takes a list of ids
  needs 4 calls for 100 ids in batches of 25. That is arithmetic and not a measurement, but it is the cheapest fix
  for a rate limit.
- **Limit parallelism.** Several workers that all get a 429 at once will also all retry at once. Fewer workers, or one
  shared pause, is kinder to the server.
- **Retry only what is safe.** A `GET` can be repeated. A `POST` that creates something may need an idempotency key
  first.
- **Log the waits.** A job that "takes ten minutes" because it waits is not slow code, and the log should say so.

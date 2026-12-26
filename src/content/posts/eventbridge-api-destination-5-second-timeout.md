---
title: "EventBridge API destinations give your endpoint 5 seconds"
description: "If an HTTP endpoint behind an EventBridge API destination takes longer than 5 seconds, the call counts as failed and may be retried. Design for it."
pubDate: 2027-01-06T08:00:00+05:30
tags: ["aws", "eventbridge", "architecture"]
---

> **How I checked this:** From the AWS documentation. Not reproduced against a live endpoint. Check the current quota page. The diagrams are simplified pictures of what the documentation describes.

**Short answer:** An EventBridge API destination waits 5 seconds for your endpoint. If the job takes longer, the delivery counts as failed and can be retried, so return `202` quickly and make the job safe to run twice.

A scheduled EventBridge rule can call an HTTP endpoint through an API destination. It is a tidy way to run a nightly
job in a service that you already have: no extra scheduler, no extra process. It has one limit that is easy to miss,
and it decides how the endpoint must be written.

This post is based on the AWS documentation for API destinations and EventBridge quotas. I did not run a rule against a
live endpoint for it. Check the current quota page, because limits can change.

## Words to know first

- **EventBridge:** an AWS service that sends events on a schedule or when something happens.
- **API destination:** a target that makes EventBridge call an HTTP endpoint of yours.
- **Timeout:** the longest time that a caller waits for an answer. For an API destination, the AWS documentation lists 5 seconds.
- **Retry:** sending the same event again after a failure.
- **Idempotent:** safe to run twice. The second run changes nothing.

![Left: EventBridge calls the endpoint, the job runs for 12 seconds, EventBridge gives up after 5 seconds, the delivery counts as failed and may be retried, so the job can run twice. Right: the endpoint answers 202 at once and the job runs in the background, and a repeated event is ignored.](/images/eventbridge-api-destination-5-second-timeout/inside-or-outside-the-request.svg)

*Picture 1: the timeout belongs to the caller, the endpoint cannot see it.*

## The limit

The documentation lists a client execution timeout of 5 seconds for an API destination. If the endpoint does not
answer within that time, EventBridge treats the invocation as failed. Failed deliveries follow the retry policy of the
target, so the same event can reach your endpoint again.

Put those two facts together. An endpoint that runs the job inside the request, and takes 12 seconds, looks like this
from both sides:

- EventBridge saw a timeout after 5 seconds, so it considers the delivery failed and may retry.
- The service did not see any failure. It kept running the first request to the end.

The result is that the job runs twice, or more, and the rule's metrics show failures for a job that worked.

## What I would build

**Answer quickly, work later.** The endpoint accepts the request, starts the job in the background and returns
status 202 (Accepted) right away. Inside the service that can be a managed executor, a queue, or a database row that a
worker picks up.

**Make the job safe to run twice.** Treat every call as possibly a duplicate. EventBridge puts an `id` in each event,
so a table with a unique key records which runs have started:

```sql
INSERT INTO job_run (event_id, started_at)
VALUES (:event_id, now())
ON CONFLICT (event_id) DO NOTHING;
```

When the insert changes 0 rows, the event was seen before. Return `200` and do nothing else. This is plain PostgreSQL,
and the same idea works in any database with a unique constraint.

**Record the outcome.** Write a status row (`started`, `finished`, `failed`, with a message) so that the answer to
"did last night's job run?" is in your data and not in a log search.

**Alert on the job, not on the delivery.** A delivery success only means that the request was accepted. An alarm for
"no finished row today" tells you what you actually care about.

![The event arrives with an id. The endpoint tries INSERT with ON CONFLICT DO NOTHING on that id. If a row was inserted, the event is new and the work is done. If not, it is a duplicate, so the endpoint answers 200 and stops.](/images/eventbridge-api-destination-5-second-timeout/ignore-duplicates.svg)

*Picture 2: one unique key turns a duplicate into a no-op.*

## When the 5 seconds are enough

For a job that takes 200 ms, calling it inline is fine. The risk is the job that was fast when you built it and slows
down as the data grows. Design for the slow case from the start, because the change from inline to background is easy
on day one and awkward in year two.

## Takeaways

- The timeout belongs to the caller, so the endpoint cannot see it.
- A retry after a slow success is a duplicate, and duplicates are normal in any at-least-once system.
- An id and a unique constraint make a duplicate harmless.

---
title: "Scheduled GitHub Actions: UTC, delays and the 60-day switch-off"
description: "Cron in GitHub Actions runs in UTC, can start late, uses the default branch only, and stops after 60 quiet days in public repos. What I do about each."
pubDate: 2027-01-19T08:00:00+05:30
tags: ["github-actions", "ci-cd", "cron"]
---

> **How I checked this:** From the GitHub documentation, quoted. Not reproduced. The diagrams are simplified pictures of what the documentation describes.

**Short answer:** The GitHub Actions `schedule` trigger uses UTC, can start late, runs only on the default branch, and is switched off after 60 days without activity in a public repository.

This blog publishes scheduled posts with a daily workflow, so I read the rules for the `schedule` trigger more carefully
than I usually do. These are the points that decide whether a scheduled job does what you think, with the quotes from
the GitHub documentation. I did not wait for any of these to happen. The post is based on the documentation.

## Words to know first

- **Cron:** a short text that says when to run something. `35 2 * * *` means "at 02:35 every day".
- **UTC:** the world time standard. India Standard Time is UTC plus 5 hours 30 minutes.
- **Default branch:** the branch that GitHub treats as the main one, usually `main`.
- **workflow_dispatch:** a trigger that lets you start a workflow by hand.

![The cron line 35 2 star star star is read in UTC as 02:35. In India Standard Time, which is UTC plus 5 hours 30 minutes, that is 08:05.](/images/github-actions-schedule-utc-delays-60-days/cron-to-india-time.svg)

*Picture 1: write the local time in a comment next to the cron line.*

## The rules

**1. The time zone is UTC.** "By default, scheduled workflows run in UTC." My schedule is `35 2 * * *`. In India Standard
Time (UTC+5:30) that is 08:05. The mistake to avoid is writing the local time in the cron line.

**2. It cannot run more often than every 5 minutes.** "The shortest interval you can run scheduled workflows is once
every 5 minutes."

**3. It can be late.** "The `schedule` event can be delayed during periods of high loads of GitHub Actions workflow
runs." A job that must start at an exact minute is the wrong use. A job that must happen once a day is fine. I use minute
35 and not minute 0, so that the run does not sit in the busiest minute of the hour. That is my habit, and the quote does
not say it.

**4. It runs on the default branch only.** "Scheduled workflows run on the latest commit on the default branch." A
change to the schedule, or to the workflow itself, has no effect until it is merged there. Testing the schedule on a
feature branch does not work. Add a `workflow_dispatch` trigger next to `schedule`, so that you can start the same
workflow by hand and see that it does the right thing.

**5. In a public repository, it switches itself off.** "In a public repository, scheduled workflows are automatically
disabled when no repository activity has occurred in 60 days." A quiet repository stops running its own schedule.
The docs say "repository activity" and I did not look into what counts. Do not depend on the
schedule alone for anything that matters.

![The time zone is UTC. The run can start late when GitHub is busy. It runs on the default branch only, so a change must be merged to take effect. In a public repository it is switched off after 60 days without repository activity.](/images/github-actions-schedule-utc-delays-60-days/four-rules.svg)

*Picture 2: the four rules, from the GitHub documentation.*

## What I do about it

```yaml
on:
  push:
    branches: [main]
  schedule:
    - cron: "35 2 * * *"   # 08:05 India time; GitHub cron is UTC
  workflow_dispatch:
```

- Write the local time in a comment next to the cron line, so the next reader does not have to calculate it.
- Keep a manual trigger, for testing and for catching up after a missed run.
- For a blog or a site, the 60-day rule is a good reason to keep publishing. A repository with regular commits does not
  go quiet. For a job that must never stop, have a second signal, for example a check that fails loudly when the output
  is older than expected.
- When a scheduled run did not happen, look at the Actions tab for a "disabled" notice before you look at the cron line.

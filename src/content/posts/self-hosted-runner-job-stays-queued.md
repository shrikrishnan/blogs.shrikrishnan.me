---
title: "Job stays queued on a self-hosted runner: labels to check"
description: "A job with runs-on labels only starts on a runner that has every label. The checks I do when a self-hosted runner job stays queued."
pubDate: 2027-01-07T08:00:00+05:30
tags: ["github-actions", "ci-cd"]
---

> **How I checked this:** From the GitHub documentation. I did not set up a runner for this post. The diagrams are simplified pictures of what the documentation describes.

**Short answer:** A job stays queued on a self-hosted runner when no online runner has all the labels in `runs-on`, or when the runner is not available to the repository. Compare the labels one by one, then check that a matching runner is online, in the right runner group and not busy.

The job sits in "Queued" and nothing else happens. There is no error, because from GitHub's side nothing is wrong: it
is waiting for a runner that matches. Most of the time the cause is one of four things.

This post is based on the GitHub documentation for self-hosted runners and `runs-on`. I did not set up a runner for it,
so check each point against your own setup.

## Words to know first

- **Runner:** the machine that runs the jobs of your workflow.
- **Self-hosted runner:** a runner that you set up yourself, instead of using the machines of GitHub.
- **Label:** a tag on a runner, such as `linux` or `gpu`.
- **runs-on:** the line in a job that lists the labels a runner must have.
- **Queued:** the job is waiting for a runner that matches and is free.

![The job asks for self-hosted, linux and gpu. Runner A has self-hosted, linux and x64 but not gpu, so it does not match and the job keeps waiting. Runner B has self-hosted, linux and gpu, so it matches and the job starts.](/images/self-hosted-runner-job-stays-queued/labels-must-all-match.svg)

*Picture 1: all labels must match, one missing label is enough to keep the job queued.*

## How the match works

`runs-on` takes a label or a list of labels. For a list, the runner must have all of the labels. A job with this line
runs only on a runner that has `self-hosted`, `linux` and `x64`:

```yaml
runs-on: [self-hosted, linux, x64]
```

A new self-hosted runner gets default labels for itself (`self-hosted`), its operating system and its architecture. You
can add custom labels when you configure it, with the `--labels` option of the configuration script, and then use them
as extra requirements:

```yaml
runs-on: [self-hosted, linux, gpu]
```

The labels are matched as written. A typo in one label means that no runner matches, and the job waits.

## Checklist when a job stays queued

1. **Is any runner online?** In the repository or organization settings, the runner list shows whether each runner is
   idle, active or offline. An offline runner cannot take the job, whatever its labels say.
2. **Does one runner have every label?** Compare the `runs-on` list with the labels in the runner list, one by one. Copy
   the labels, do not retype them, because a typo in one label is enough for no runner to match.
3. **Can this repository use the runner?** Runners at organization level belong to a runner group, and the group
   decides which repositories may use it. A runner that is online and has the right labels is still invisible to a
   repository that is not in its group.
4. **Is the runner busy?** A runner runs one job at a time. If all matching runners are active, the job waits for its
   turn. This is normal, but it looks the same as a mismatch.

![First, is a runner online. Second, does one runner have every label. Third, may this repository use the runner, which depends on the runner group. Fourth, is the runner busy, because it runs one job at a time.](/images/self-hosted-runner-job-stays-queued/four-checks.svg)

*Picture 2: go through the checks in this order.*

## Two things to know before you set one up

- The token that registers a runner expires after one hour, so create it right before you run the configuration.
- GitHub warns against using self-hosted runners with public repositories. A pull request from a fork can run code on
  your machine. Use them for private repositories that you trust, and keep the machine free of credentials that
  you do not want a job to read.

## Takeaways

- "Queued" with no message means "no matching runner is free". Go through the checklist in order.
- Keep labels few and meaningful (operating system, special hardware), so that the `runs-on` line is easy to compare
  with the runner list.

---
title: "Re-running a GitHub Actions job does not use your fix"
description: "A re-run uses the same commit and ref as the original run, so a workflow fix that you merged afterwards is not picked up. Start a new run instead."
pubDate: 2027-01-22T08:00:00+05:30
tags: ["github-actions", "ci-cd", "debugging"]
---

A release workflow failed, and I found the bug in the workflow file. I fixed it, merged the fix, and clicked "Re-run all
jobs" on the failed run. It failed in exactly the same way. The button had started the old workflow again.

This post is based on the GitHub documentation and on what I saw in one of my own pipelines. I did not build a scratch
repository for it, so check it once in your own setup before you rely on it.

## What the documentation says

On the page about re-running workflows and jobs:

- "You can re-run a workflow run, all failed jobs in a workflow run, or specific jobs in a workflow run up to 30 days
  after its initial run."
- "The workflow will also use the same `GITHUB_SHA` (commit SHA) and `GITHUB_REF` (git ref) of the original event that
  triggered the workflow run."
- Re-runs use "the privileges of the actor who initially triggered the workflow", not of the person who clicked the
  button.
- A run can be re-run at most 50 times.

A re-run is the same run with another attempt number. It starts from the same commit. The page does not spell out which
version of the workflow file is used, but the same commit means the same file. In my pipeline, a re-run after the fix was
merged behaved as the old file did.

## What to do instead

Start a new run on the new commit. How depends on the trigger:

- For a workflow that runs on `push` or `pull_request`, push a new commit, even an empty one
  (`git commit --allow-empty -m "retry"`).
- For a release or tag trigger, create the event again, or add a `workflow_dispatch` trigger with an input for the tag,
  so that you can run the current workflow against an existing release without touching the release:

```yaml
on:
  release:
    types: [published]
  workflow_dispatch:
    inputs:
      tag:
        description: "Release tag to publish"
        required: true
```

- Use the re-run button for what it is good at: a job that failed for a reason outside your code, such as a flaky
  download or an unavailable service. The same code should give a different result, and a re-run is the right test.

## A rule of thumb

If you changed anything in the repository that the run reads, the workflow file included, a re-run will not see it. A
run that failed before the change needs a new run. Ask "did the cause change, or the code?" first. If it was the code,
re-running is a waste of a few minutes.

The `workflow_dispatch` input pattern also pairs well with
[the GITHUB_TOKEN rule](/posts/github-token-events-do-not-trigger-workflows/): it is a way to run the workflow that
a token-created release would not have started.

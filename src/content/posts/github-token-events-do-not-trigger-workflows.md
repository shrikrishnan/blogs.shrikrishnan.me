---
title: "Why my release workflow never ran: GITHUB_TOKEN events"
description: "Events created with GITHUB_TOKEN do not start new workflow runs, except workflow_dispatch and repository_dispatch. What that means for releases."
pubDate: 2026-12-29T08:00:00+05:30
tags: ["github-actions", "ci-cd"]
---

> **How I checked this:** From the GitHub documentation. Not reproduced, so test the snippets in a scratch repository first.

**Short answer:** Events that are created with `GITHUB_TOKEN` do not start new workflow runs, except `workflow_dispatch` and `repository_dispatch`. So a release that a workflow creates does not trigger a workflow on `release: published`. Start the next workflow explicitly, or use a GitHub App token.

A pattern that looks obvious: workflow A builds an artifact and creates a GitHub release. Workflow B has
`on: release: types: [published]` and uploads or deploys the artifact. In practice, B never starts when A creates the
release. I lost time on this, and the cause is one sentence in the GitHub documentation.

This post comes from the GitHub documentation and from running into it at work. I did not build a reproduction this
time, so treat the snippets as a starting point and test them in a scratch repository.

## The rule

When a workflow uses the repository's `GITHUB_TOKEN` to do something, the events that this causes do not create new
workflow runs. The documented exceptions are `workflow_dispatch` and `repository_dispatch`. The reason is to prevent
accidental infinite loops of workflows starting workflows.

So these do not trigger anything when the token is `GITHUB_TOKEN`:

- Creating a release with `gh release create`.
- Pushing a tag or a commit.
- Opening or labelling a pull request.

The same release created by a person in the web UI does trigger workflow B, because the actor is a user. That is why
the problem can look random: it works when you test by hand and not from the pipeline.

## Three ways out

**1. Do the work in the same workflow.** If B only exists to follow A, make it a second job in A with `needs`. No event
is involved.

**2. Start B explicitly.** A can call B as a reusable workflow (`uses:` with `workflow_call`), or start it with the
dispatch event, which is exempt from the rule:

```yaml
# workflow A
permissions:
  contents: write
  actions: write
steps:
  - run: gh release create "v$VERSION" --generate-notes
    env:
      GH_TOKEN: ${{ github.token }}
  - run: gh workflow run publish.yml -f tag="v$VERSION"
    env:
      GH_TOKEN: ${{ github.token }}
```

```yaml
# publish.yml
on:
  workflow_dispatch:
    inputs:
      tag:
        description: "Release tag to publish"
        required: true
```

`actions: write` is needed to create a dispatch event. Keep the permissions at the job level, and as small as you can.

**3. Use a different identity.** A token from a GitHub App installation, or a personal access token, creates events that
do trigger workflows. The App is the better choice, because a personal token belongs to a person, expires, and may leave
with them. This is the right tool when the trigger really must be the release event itself.

## How to spot it

If a workflow "never ran", look at the Actions tab for the run that was supposed to create the event, then check which
token it used. When the answer is `GITHUB_TOKEN`, this rule is the first suspect.

---
title: "Commit with the date the work was done: author vs committer"
description: "Every Git commit carries two dates. Through the GitHub API you can set the author date to when the work happened and keep the commit date as now."
pubDate: 2027-01-30T08:00:00+05:30
tags: ["git", "api"]
---

> **How I checked this:** The two dates were shown with a commit in a scratch Git repository on Windows, 30 December 2026. The API call is the one in GreenTick, my Chrome extension that saves Scaler Academy solutions to GitHub. The diagram is a simplified picture of one commit.

**Short answer:** A commit has an author date and a committer date. When you create a commit through GitHub's Git Data API, send `author` and `committer` objects with a `name`, an `email` and a `date`. Put the time the work was done in `author.date` and the current time in `committer.date`.

GreenTick commits a solution to GitHub when Scaler accepts it. A sync can happen days later, for example when you
use "Sync all solved problems" for the first time. Without any extra work, all those commits say "today". The history
then shows when the extension ran, not when you solved anything.

## Words to know first

- **Author date:** when the change was written. `git log` shows this one as `Date:`.
- **Committer date:** when the change was put into the repository. Rebases and cherry-picks update it.
- **Git Data API:** GitHub's API for creating Git objects (files, trees, commits) directly, without a clone.
- **No-reply address:** an email address that GitHub gives each account, so commits can be linked to you without
  showing your real address.

![One commit, two dates: the author date is when the solution was accepted on Scaler, the committer date is when it was synced.](/images/git-commit-author-date-github-api/two-dates.svg)

*Picture 1: both dates are true, they just answer different questions.*

## The two dates in plain Git

You can see both with `--format=fuller`. In a scratch repository I set only the author date:

```powershell
$env:GIT_AUTHOR_DATE = '2026-12-20T21:14:00+05:30'
git commit -m 'Add Two Sum (Arrays, Easy)'
git log --format=fuller -1
```

```text
Author:     Demo <demo@example.com>
AuthorDate: Sun Dec 20 21:14:00 2026 +0530
Commit:     Demo <demo@example.com>
CommitDate: Wed Dec 30 15:55:11 2026 +0530
```

## The same through the GitHub API

GreenTick never clones the repository. It builds the commit with the Git Data API, and the commit call accepts both
people with their dates:

```js
const me = await this.identity();
const people = {
  author: { ...me, date: acceptedAt },                       // when Scaler accepted it
  committer: { ...me, date: new Date().toISOString() },      // when we synced it
};
await this.request('POST', `/repos/${owner}/${repo}/git/commits`, {
  message, tree: tree.sha, parents: [head], ...people,
});
```

When you send an `author` object, it needs a `name` and an `email` as well as the `date`. Leave both objects out and
GitHub uses the signed-in user and the current time, which is what GreenTick did before.

The name and email come from the signed-in account, with its no-reply address:

```js
async identity() {
  const u = await this.request('GET', '/user');
  return { name: u.name || u.login, email: `${u.id}+${u.login}@users.noreply.github.com` };
}
```

That keeps the commits linked to the GitHub account, and no private email address ends up in a public history.

## Put both times in the message too

Dates in commit metadata are easy to miss in the web interface, so the commit message says it in words (shortened
here; the real one also names the class, language and problem link):

```text
Add Two Sum (Arrays, Easy)

Topic: Arrays
Difficulty: Easy
Accepted on Scaler: 20 Dec 2026, 21:14 GMT+5:30
Synced: 30 Dec 2026, 15:55 GMT+5:30
```

## Details that matter

- **Only when there is one honest date.** A single synced solution gets the accepted time as author date. A batch
  commit with many solutions keeps the sync time, and lists each accepted time in its message instead.
- **This records the truth, it does not invent it.** The author date is the time that Scaler reports for the accepted
  submission. Back-dating commits to make an activity graph look busier is a different thing.
- **Send ISO 8601 with an offset or `Z`.** `new Date().toISOString()` gives UTC with `Z`, which GitHub accepts.

## Takeaway

When you write commits for something that happened earlier, set the author date to when it happened. It costs one
extra API call for the name and email, and your history becomes a real timeline.

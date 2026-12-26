---
title: "Separate Git identities for work and personal repos"
description: "includeIf in .gitconfig picks the e-mail address by folder. I tested five path patterns on Windows: case, a missing slash and 8.3 names all break it."
pubDate: 2027-01-18T08:00:00+05:30
tags: ["git", "windows", "configuration"]
---

> **How I checked this:** Tested with Git 2.49.0 for Windows and five path patterns. The diagrams are simplified pictures of what I measured.

**Short answer:** Use `[includeIf "gitdir:..."]` with the path that `git rev-parse --absolute-git-dir` reports, end the pattern with `/`, and use `gitdir/i:` on Windows. Check the result with `git config --show-origin user.email`.

If you commit to work and personal repositories from one machine, one of them will one day carry the wrong e-mail
address. Git can choose the identity by the folder that the repository is in, with a conditional include in the global
configuration. It works well, once the path pattern is right, and the ways that it goes wrong are silent: Git does not
warn, it just uses the default.

## Words to know first

- **Git config:** the settings of Git. There is a global file for you and a file in each repository.
- **user.email:** the address that Git writes into every commit.
- **includeIf:** a rule that loads extra settings only when a condition is true, for example when the repository is in a certain folder.
- **gitdir:** the condition that matches the folder of the repository.

![A repository inside the work folder matches the includeIf rule, so Git uses the work e-mail address. A repository anywhere else matches no rule, so Git uses the personal address from the global config.](/images/git-includeif-work-personal-identity/work-or-personal.svg)

*Picture 1: the folder decides the identity.*

## The configuration

```ini
# ~/.gitconfig
[user]
    name = Your Name
    email = you@personal.example

[includeIf "gitdir:C:/src/work/"]
    path = ~/.gitconfig-work
```

```ini
# ~/.gitconfig-work
[user]
    email = you@company.example
```

Every repository under `C:/src/work/` gets the work e-mail. Every other repository keeps the default.

## What I tested

I created a `work/svc` and a `personal/site` repository, pointed `GIT_CONFIG_GLOBAL` at a test file, and tried five
patterns. Each line shows the e-mail that Git used in the work repository:

| Pattern                                                                      | Work repo got              |
| ---------------------------------------------------------------------------- | -------------------------- |
| `gitdir:` plus the path that Git reports for the folder, with a trailing `/` | work e-mail (correct)      |
| the same, with the case of one folder name changed                           | personal e-mail (no match) |
| `gitdir/i:` with that changed case                                           | work e-mail (correct)      |
| the correct path without the trailing `/`                                    | personal e-mail (no match) |
| the 8.3 short form of the folder (`C:/Users/USERNA~1/...`)                   | personal e-mail (no match) |

In all the failing cases, the personal repository correctly kept the personal e-mail, so nothing looked wrong. My first
attempt used the short name, because that is how `$env:TEMP` prints on my machine.

## How to avoid the traps

- **End the pattern with `/`.** Without it, the pattern matches the folder itself and not the repositories inside it.
- **Use the path that Git sees.** `git rev-parse --absolute-git-dir` inside one of the repositories prints it. Build
  the pattern from that, with forward slashes.
- **Use `gitdir/i:` on Windows**, where folder names are not case-sensitive, so that a different capital letter does
  not break the rule.
- **Check with `--show-origin`.** In a repository, run:

```text
git config --show-origin user.email
```

It prints the file that the value came from, so you can see whether the work file was used.

![The exact path that Git reports, with a trailing slash, matched. The same path with a different letter case did not match. The gitdir/i form with a different letter case matched. The path without the trailing slash did not match. The 8.3 short path did not match.](/images/git-includeif-work-personal-identity/five-patterns.svg)

*Picture 2: what I measured on Windows.*

## A guard against forgetting

The include only helps in folders that you remembered to cover. A repository cloned somewhere else still gets the
default. I check the e-mail of a new clone once, with `git config user.email`, before the first commit.

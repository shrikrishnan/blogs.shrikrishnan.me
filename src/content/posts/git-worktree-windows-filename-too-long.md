---
title: "git worktree on Windows: Filename too long and core.longpaths"
description: "A worktree in a deep folder failed with Filename too long until I set core.longpaths. The reproduction, the fix and how I clean up the folder."
pubDate: 2027-01-12T08:00:00+05:30
tags: ["git", "windows"]
---

> **How I checked this:** Tested with Git 2.49.0 for Windows. I could not reproduce a failure when deleting the folder.

**Short answer:** `git worktree add` fails with `Filename too long` on Windows when a file path is longer than 260 characters. Run it with `git -c core.longpaths=true`, or use a shorter parent folder.

`git worktree add` is the quick way to check out a second branch without disturbing the first. In a deep folder on
Windows, it failed halfway through the checkout. The error is old and well known, but I wanted to see exactly what
Git does, what it leaves behind, and what fixes it.

## The experiment

A repository with one file at a long path (`src/` plus a 60-character folder plus a 60-character file name), and a
worktree folder 177 characters deep. The longest file path inside the new worktree is 307 characters, above the classic
Windows limit of 260.

Default settings:

```text
$ git worktree add --detach <deep folder> main
Preparing worktree (detached HEAD 1871229)
error: unable to create file src/ddd...ddd/fff...fff.txt: Filename too long
fatal: Could not reset index file to revision 'HEAD'.
```

The worktree folder did not exist afterwards, so Git cleaned up after itself.

With the long-path setting for this one command:

```text
$ git -c core.longpaths=true worktree add --detach <deep folder> main
Preparing worktree (detached HEAD 1871229)
HEAD is now at 1871229 base
```

The checkout worked, and the folder was there.

## What I take from it

- The 260-character limit applies to the full path of the deepest file, not to the folder that you pass to the command.
  A worktree under a long parent folder fails because of files that are fine in the main clone.
- `core.longpaths` is a Git setting. I could not read the Windows long-path setting on this machine (registry access is
  blocked), so I cannot say whether it was on. Either way, Git needed its own option here.
- You can set it for one command, as above, or permanently with `git config --global core.longpaths true`. Some older
  Windows tools cannot open such paths, so the deep folders may be awkward for them.
- The simplest fix is a short parent folder. I keep worktrees in a folder near the root of a drive, for example
  `C:\wt\`, and they stay short.

## Cleaning up

Deleting a deep folder can fail for the same reason. In this run, PowerShell 7 removed the worktree with
`Remove-Item -Recurse -Force` and no error, so I could not reproduce a failure. At other times a folder like this
resisted deletion for me, and the fallback that worked was the extended path prefix:

```powershell
cmd /c rmdir /s /q "\\?\C:\path\to\the\deep\folder"
```

After the folder is gone, run `git worktree prune` so Git forgets about it. `git worktree list` shows what it still
knows.

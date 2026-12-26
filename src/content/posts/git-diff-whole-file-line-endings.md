---
title: "Why Git shows the whole file as changed: CRLF and line endings"
description: "A file rewritten with CRLF shows 50 insertions and 50 deletions in git diff. How to prove that only line endings changed and fix it with .gitattributes."
pubDate: 2027-01-11T08:00:00+05:30
tags: ["git", "windows", "line-endings"]
---

> **How I checked this:** Tested with Git 2.49.0 for Windows in a throwaway repository. The `*.bat` rule is the usual recommendation and was not tested. The diagrams are simplified pictures of what I measured.

**Short answer:** `git diff` shows every line as changed when only the line endings changed. Confirm it with `git diff --ignore-cr-at-eol` and `git ls-files --eol`, then add `* text=auto eol=lf` to `.gitattributes` and run `git add --renormalize .`.

A script rewrote a file, I changed nothing in it, and `git diff` reported every line as modified. The content was the same.
The line endings were different, and Git compares bytes.

I reproduced it in a throwaway repository (Git 2.49.0 for Windows).

## Words to know first

- **Line ending:** the hidden character or characters at the end of each line. Linux uses LF, and Windows often uses CRLF.
- **Diff:** the list of changes between two versions of a file.
- **.gitattributes:** a file in the repository that tells Git how to treat files, for example which line endings to use.
- **Renormalize:** ask Git to read all files again with the current rules.

![The committed file has LF at the end of each line. A Windows tool rewrites the file with CRLF. The text is the same, but the bytes differ, so git diff reports 50 lines in and 50 lines out.](/images/git-diff-whole-file-line-endings/why-every-line-changed.svg)

*Picture 1: Git compares bytes, and the line endings are bytes.*

## The setup

A 50-line file committed with LF endings, in a repository with `core.autocrlf` set to `false`. Then the working copy is
rewritten with CRLF endings, as a Windows tool or an editor setting can do:

```text
$ git status --short
 M notes.txt
$ git diff --stat
 notes.txt | 100 +++++++++++++++++++++++++++++++-------------------------------
 1 file changed, 50 insertions(+), 50 deletions(-)
```

Fifty lines in, fifty lines out, for a file where no word changed.

## Prove it is only line endings

Two commands settle the question. First, ask Git to ignore a carriage return at the end of each line:

```text
$ git diff --ignore-cr-at-eol --stat
$
```

The output is empty, so nothing but line endings differs. Second, ask Git what it thinks of each side:

```text
$ git ls-files --eol notes.txt
i/lf    w/crlf  attr/                 	notes.txt
```

`i/lf` is the committed copy (LF), and `w/crlf` is the working copy (CRLF). The empty `attr/` means that no
`.gitattributes` rule says what to do about it.

## Fix it for the whole repository

Add a `.gitattributes` file at the root, so the answer does not depend on each person's Git settings:

```text
* text=auto eol=lf
```

`text=auto` lets Git decide which files are text, and `eol=lf` stores and checks them out with LF. After adding it, the
comparison no longer reports a difference. `git diff --stat` printed only a warning:

```text
warning: in the working copy of 'notes.txt', CRLF will be replaced by LF the next time Git touches it
```

`git status` still listed `notes.txt` as modified at first, until I ran `git add --renormalize .`. After that, the
status showed only the new `.gitattributes`. Once it was committed, `git ls-files --eol` showed
`i/lf w/crlf attr/text=auto eol=lf`: the working copy still has CRLF, and Git treats the file as unchanged.

![Add a .gitattributes file with the rule text equals auto and eol equals lf. Run git add with renormalize. After that git diff shows nothing for the line endings.](/images/git-diff-whole-file-line-endings/the-fix.svg)

*Picture 2: one rule for everyone, then renormalize once.*

## Notes

- Files that must keep CRLF, such as Windows batch files, can be listed with their own rule, for example
  `*.bat text eol=crlf`. This is the usual recommendation, and I did not test it here.
- The same symptom comes from a changed text encoding. If `--ignore-cr-at-eol` still shows differences, check the first
  bytes of the file, as in [the PowerShell UTF-16 post](/posts/powershell-redirect-writes-utf-16/).
- Do the renormalizing in its own commit, so that the real change stays easy to review.

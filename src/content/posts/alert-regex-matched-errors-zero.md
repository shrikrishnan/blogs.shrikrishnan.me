---
title: "My error alert fired every night on a line saying errors=0"
description: "A case-insensitive 'error' pattern matched 'errors=0'. Three patterns tested on six log lines show what each catches and what it misses."
pubDate: 2027-01-21T08:00:00+05:30
tags: ["logging", "monitoring", "regex"]
---

> **How I checked this:** Tested with the Python `re` module on six sample lines. Not run in Loki. The diagrams are simplified pictures of what I tested and read.

**Short answer:** A case-insensitive `error` pattern also matches `errors=0`, and so does every message that contains the word. Match the log level field where you can, and keep a list of lines that must not match.

An alert that I built on a log search fired at the same time every night. The line behind it was a job's success
summary: `selected=0 inserted=0 skipped=0 errors=0`. The pattern was a case-insensitive `error`, and the summary
contains the word.

I wrote six log lines, three patterns, and printed which pattern matches which line. I used Python's `re`, and not
Loki, so the numbers below come from a regular-expression engine that handles these simple patterns like Loki's RE2 does.
I did not run the test against a log system.

## Words to know first

- **Log line:** one line of text that a program writes about what it did.
- **Alert:** a message that fires when a search finds a matching log line.
- **Regular expression (regex):** a pattern for text, for example `error` or `\bERROR\b`.
- **False positive and false negative:** an alert for something harmless, and no alert for a real problem.

![A job writes a success summary that ends with errors equals 0. The alert pattern is a case-insensitive error. The word error is inside the word errors, so the pattern matches and the alert fires, every night, for a harmless line.](/images/alert-regex-matched-errors-zero/why-it-fired.svg)

*Picture 1: the word is inside "errors=0".*

## The result

| Log line                                                            | `(?i)error` | `(?i)\berror\b` | `\bERROR\b` |
| ------------------------------------------------------------------- | ----------- | --------------- | ----------- |
| `Import completed: selected=0 inserted=0 skipped=0 errors=0`        | match       | -               | -           |
| `2026-11-15 03:15:02 ERROR [svc] Failed to connect to the database` | match       | match           | match       |
| `level=error msg="request timed out"`                               | match       | match           | -           |
| `Error: connect ECONNREFUSED 10.0.0.5:5432`                         | match       | match           | -           |
| `request finished status=200 error_count=0`                         | match       | -               | -           |
| `ValidationHandler: no error handler registered for this path`      | match       | match           | -           |

## Reading the table

- **`(?i)error` matches everything.** Including `errors=0`, `error_count=0`, and any word that contains the letters. It
  never misses an error, and it cries wolf every night.
- **`(?i)\berror\b` (a whole word, any case)** drops `errors=0` and `error_count=0`, because `errors` and `error_count`
  are different words. It still matches the last line, a message about an "error handler" that is not an error.
- **`\bERROR\b` (a whole word, capital letters only)** fits logs that print the level in capitals. It has no false
  positives in this table. It also misses two real problems: `level=error` in a different logging format, and
  `Error: connect ECONNREFUSED` from a runtime that prints a capitalised word.

There is no pattern in the table that gets all six right. A real filter has to match the way the logs are written.

![The pattern (?i)error matches everything, including errors=0. The pattern (?i)\berror\b matches whole words in any case, but still matches a message about an error handler. The pattern \bERROR\b matches capital letters only and misses the line that starts with Error colon.](/images/alert-regex-matched-errors-zero/three-patterns.svg)

*Picture 2: no pattern got all six sample lines right.*

## What I do now

- Match the **level field**, not the text. If the logs are structured, filter on `level="error"` and not on a word that
  can appear anywhere in a message. In Loki, a line filter with a regular expression is written as `|~ "..."`, and a
  parser such as `| logfmt` or `| json` lets you compare labels.
- Add a second rule for exceptions by their names, for example `Exception|ECONNREFUSED`, instead of making one pattern
  do everything.
- Change the summary line. A log line that reports a count of zero errors should not contain the word that the
  alert looks for. `failed=0` is as clear as `errors=0` to a reader and invisible to the alert.
- Keep a list of lines that must **not** match, and check them when the pattern changes. This table is that list.

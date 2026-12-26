---
title: "Write a cache file so a crash cannot corrupt it"
description: "Writing JSON in place leaves a corrupt file if the process dies mid-write. Writing a temp file and calling os.replace keeps the last good copy. Tested."
pubDate: 2027-01-25T08:00:00+05:30
tags: ["python", "reliability", "files"]
---

> **How I checked this:** Tested by killing the writer process on Windows. Power loss was not tested. The diagrams are simplified pictures of what I measured.

**Short answer:** Write to a temporary file in the same folder, call `fsync`, then `os.replace` it over the real file. A crash then leaves the last good copy and not a half-written JSON file.

A tool of mine keeps the result of its last successful run in a JSON file, so that the next run only fetches what
changed. If that file is half written, the next run fails on startup, or worse, starts from nothing. A process can die
in the middle of a write for many reasons: a crash, a kill, a closed laptop lid, a full disk.

## Words to know first

- **Cache file:** a saved result that lets the next run start faster.
- **Crash:** the process stops at once, without cleaning up. A kill or a power cut does the same.
- **Temporary file:** a file that you write first and then swap into place.
- **Atomic:** the change happens all at once. A reader sees the old file or the new file, never half of it.

![Left: opening the real file for writing throws the old content away at once, so a crash halfway leaves a corrupt half file. Right: writing a temporary file leaves the old file untouched, so a crash halfway leaves the old file still good.](/images/python-atomic-write-cache-file/in-place-or-swap.svg)

*Picture 1: only the swap protects the last good copy.*

## The two ways

The naive way opens the real file for writing. The moment that the file is opened, the old content is gone:

```python
with open(path, "w") as f:
    json.dump(data, f)
```

The safer way writes a temporary file next to the real one and swaps it into place at the end:

```python
def save(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)
```

`os.fsync` asks the operating system to push the data to disk before the swap. `os.replace` renames the temporary file
over the real one. A reader sees either the old file or the new file, and not a mixture.

## The test

I wrote the previous good copy (`{"rows": "previous good copy"}`) to two files. A child process then started to write a
2,000-row JSON document by each method, wrote the first half, flushed it, and died with `os._exit(1)` (no cleanup, as in
a crash). Then I tried to read each file:

```text
naive   -> corrupt: Expecting ',' delimiter: line 1 column 5451 (char 5450)
atomic  -> readable: {'rows': 'previous good copy'}
leftover files: ['atomic.json', 'atomic.json.tmp', 'naive.json']
after a complete atomic save -> {'rows': 'new copy'}
```

The naive file was cut off, and its old content was lost. The atomic file still held the previous good copy. The
price is the leftover `atomic.json.tmp`, which is half a write. A normal save overwrites it the next time. A complete
atomic save, run afterwards, replaced the file with the new content as expected.

![Write the temporary file, flush and fsync so the data reaches the disk, then os.replace swaps the name in one step. The new file is in place.](/images/python-atomic-write-cache-file/safe-save-steps.svg)

*Picture 2: four steps, the last one is the swap.*

## Details that matter

- **Keep the temporary file in the same folder.** The swap is only a rename when both files are on the same volume.
  A temporary file in another drive's temp folder turns it into a copy.
- **Clean up or ignore the `.tmp` file at startup.** Do not read it. It is by definition not a finished file.
- **Validate on read anyway.** Catch the error from a corrupt file, log it, and fall back to a full run. The file may
  also have been damaged by something else.
- **What I tested is a killed process.** A power cut at the wrong moment is a different case, and file systems differ
  there. For data that you cannot rebuild, use a database, which is built for it. A cache can always be rebuilt, which
  is why this pattern is enough.

## Takeaway

For a file that other runs depend on, never write into the real name. Write next to it, then swap. It is four extra
lines.

---
title: "PowerShell 5.1 writes UTF-16 when you use > (I measured it)"
description: "In Windows PowerShell 5.1 the > operator writes UTF-16 with a BOM, and -Encoding utf8 adds a BOM too. Byte counts for each way of writing a file."
pubDate: 2026-12-30T08:00:00+05:30
tags: ["powershell", "windows", "encoding"]
---

> **How I checked this:** Tested on my Windows laptop with Windows PowerShell 5.1 and PowerShell 7.7.1. The diagrams are simplified pictures of what I measured.

**Short answer:** In Windows PowerShell 5.1, `>` and `Out-File` write UTF-16 LE with a BOM, and `-Encoding utf8` writes UTF-8 with a BOM. For UTF-8 without a BOM, use PowerShell 7 or call `[System.IO.File]::WriteAllText` with `UTF8Encoding($false)`.

A file that I wrote with `>` in a PowerShell script turned out not to be UTF-8, and the tools that read it as UTF-8
failed. This is the byte-level check I should have done first.

I wrote the text `café` in five ways and looked at the bytes. Windows PowerShell 5.1 and PowerShell 7.7.1 are installed
side by side on my machine, so I ran the same script in both.

## Words to know first

- **Encoding:** the rule that turns letters into bytes. The same text gives different bytes in different encodings.
- **Byte:** the unit that a file is made of. Tools show a byte as two hex digits, like `FF` or `63`.
- **UTF-8 and UTF-16:** two common encodings. UTF-8 uses one byte for plain English letters, UTF-16 uses two bytes for every letter.
- **BOM (byte order mark):** a few bytes at the start of a file that announce its encoding. UTF-16 files start with `FF FE`, and some UTF-8 files start with `EF BB BF`.

![In Windows PowerShell 5.1 the redirect operator writes UTF-16 with a byte order mark and the file is 14 bytes. In PowerShell 7 the same command writes plain UTF-8 and the file is 7 bytes.](/images/powershell-redirect-writes-utf-16/same-command-two-files.svg)

*Picture 1: the same command, two different files.*

## Results

Rows 1, 2, 3 and 5 are cmdlets, and they add a line break after `café`. Row 4 writes the four characters and nothing
else, which is why it is the smallest.

| How the file was written                                    | Shell | First bytes                          | Size     |
| ----------------------------------------------------------- | ----- | ------------------------------------ | -------- |
| `"café" > file` or `Out-File`                               | 5.1   | `FF FE` (UTF-16 LE BOM)              | 14 bytes |
| `Out-File -Encoding utf8` or `Set-Content -Encoding utf8`   | 5.1   | `EF BB BF` (UTF-8 BOM)               | 10 bytes |
| `Set-Content` with no encoding                              | 5.1   | `63 61 66 E9` (ANSI, one byte for é) | 6 bytes  |
| `[IO.File]::WriteAllText(path, text, UTF8Encoding($false))` | 5.1   | `63 61 66 C3 A9` (UTF-8, no BOM)     | 5 bytes  |
| any of the cmdlets above                                    | 7.7.1 | UTF-8, no BOM                        | 7 bytes  |

Two surprises in the table. First, `-Encoding utf8` in 5.1 is not plain UTF-8, it adds a BOM. Second, the default of
`Set-Content` is the system ANSI code page, so `é` becomes a single byte that is invalid as UTF-8.

![The redirect operator and Out-File write UTF-16 with a BOM, 14 bytes. Out-File with -Encoding utf8 writes UTF-8 with a BOM, 10 bytes. Set-Content without an encoding writes ANSI, 6 bytes. WriteAllText with UTF8Encoding false writes UTF-8 without a BOM, 5 bytes.](/images/powershell-redirect-writes-utf-16/four-ways-in-5-1.svg)

*Picture 2: in Windows PowerShell 5.1 the way you write decides the bytes.*

## Why it hurts

- A UTF-16 file is rejected by tools that expect UTF-8, or read as text full of null characters.
- A BOM at the start of a file can break parsers and scripts that match the first bytes, for example a shebang line or
  a strict JSON reader.
- Git sees a different encoding as a full rewrite, so the diff is the whole file.

## What I do now

- In scripts that must run on Windows PowerShell 5.1, write files through .NET and say which encoding I want:

```powershell
$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($path, $text, $utf8)
```

- Use PowerShell 7 where I can, because its default is UTF-8 without a BOM.
- When a file looks wrong, check the first bytes before anything else:

```powershell
Format-Hex -Path .\file.yml -Count 4
```

If the output starts with `FF FE` or `EF BB BF`, the problem is the encoding, not the content.

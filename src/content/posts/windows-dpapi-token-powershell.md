---
title: "Keep a token out of plain text on Windows with DPAPI"
description: "ConvertFrom-SecureString stores a secret encrypted for your Windows user. What the blob looks like, what I tested, and what this protects against."
pubDate: 2027-01-14T08:00:00+05:30
tags: ["powershell", "windows", "security"]
---

> **How I checked this:** Tested on my Windows laptop with PowerShell 7.7.1 and Windows PowerShell 5.1. Decrypting from another user or another computer was not tested; that part is from the documentation.

**Short answer:** `ConvertFrom-SecureString` without a key encrypts with Windows DPAPI, so only the same user on the same computer can decrypt the result. It keeps a token out of plain text, but not from code that runs as you.

A small tool of mine needs an API token. The easy place for it is a settings file, in plain text, which then ends up in
a backup, a screenshot or a pull request. Windows has a built-in way to avoid that for desktop tools: DPAPI, the data
protection API. PowerShell exposes it through `ConvertFrom-SecureString`.

## How it works

Without a `-Key` parameter, `ConvertFrom-SecureString` encrypts the value with DPAPI. Per the Microsoft documentation,
the result can be decrypted only by the same user account on the same computer. Windows manages the key, so there is no
password or key file for you to store.

```powershell
$secure = ConvertTo-SecureString $token -AsPlainText -Force
$secure | ConvertFrom-SecureString | Set-Content "$env:LOCALAPPDATA\mytool\token.txt"

# later, in the same user account
$blob = Get-Content "$env:LOCALAPPDATA\mytool\token.txt"
$token = [System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $blob)).Password
```

## What I checked

I used a fake token and PowerShell 7.7.1:

```text
blob length: 556 hex characters
blob starts with: 01000000d08c9ddf0115d1118c7a00c04fc297eb
blob contains the plain text: False
two blobs of the same secret are equal: False
round trip equals the original: True
```

The blob is hexadecimal text. The prefix `01000000d08c9ddf...` is the standard header of a DPAPI blob. The secret is not
in it, and
encrypting the same secret twice gives two different blobs. I also moved blobs between the two PowerShell versions on
my machine. A blob made by Windows PowerShell 5.1 decrypted in PowerShell 7, and the other way round, because both use
the same mechanism and the same user.

I did not test decryption from another user account or another computer. That part is from the documentation.

## What it protects against, and what it does not

It helps when the file is copied away from your account: a backup, a synced folder, a screenshot of the folder, a
repository. The copy is useless without your Windows login.

It does not help against anything that runs as you. A script or a piece of malware in your session can call the same
function and read the token. It is also not a replacement for a secrets manager on a server, and it ties the token to a
machine, so a tool that has to run on several computers needs something else.

## Practical rules

- Use the least powerful token that does the job, and give it an expiry.
- Put the file in the user's profile folder, such as `%LOCALAPPDATA%`, not in the project folder.
- Never write the decrypted value to a log. Print its length if you need proof that it exists.

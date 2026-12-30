---
title: "GitHub sign-in for a browser extension with the device flow"
description: "A browser extension cannot keep a client secret. GitHub's device flow signs users in with only a public client ID. The code, and what GitHub answered."
pubDate: 2027-01-27T08:00:00+05:30
tags: ["chrome-extensions", "oauth", "security"]
---

> **How I checked this:** The code runs in ScalerHub, my Chrome extension that saves Scaler Academy solutions to GitHub. The GitHub answers below are real, captured on 30 December 2026 with a code that I did not approve and let expire. The diagram is a simplified picture of the flow.

**Short answer:** Ask GitHub for a device code with only your OAuth app's client ID, show the user the short code, open `github.com/login/device`, and poll the token endpoint at the interval GitHub gives you. No client secret is involved, so nothing secret ships inside the extension.

The first version of ScalerHub asked users to create a personal access token and paste it into the settings page.
It worked, but it is a lot to ask: find the token page, choose the right permissions, copy, paste. VS Code and the
GitHub CLI do it differently. You click "Sign in", type a short code on github.com, and you are done. That is the
OAuth device flow, and a browser extension can use it too.

## Words to know first

- **OAuth app:** an app registered on GitHub that may act for a user after the user agrees.
- **Client ID:** the public name of that app. Safe to ship in code.
- **Client secret:** the app's password. Only a server should ever hold it.
- **Token:** what the app receives after you agree. It is sent with every API call.
- **Scope:** what the token is allowed to do, such as `repo`.
- **Polling:** asking the same question again every few seconds until the answer changes.

## Why not the normal sign-in

The usual OAuth web flow sends the user back to your app with a code, and your app swaps that code for a token using
the **client secret**. Anything inside an extension can be read by anyone who installs it, so the secret would not be
secret. The device flow skips that swap. It was made for devices that cannot keep a secret either, like a TV or a
command-line tool.

![Step 1: the extension asks GitHub for a code with only the client ID. Step 2: you approve the code on github.com. Step 3: the extension polls every 5 seconds. Step 4: the poll returns a token, and no secret was needed.](/images/github-device-flow-browser-extension/device-flow-steps.svg)

*Picture 1: four steps, and the secret never appears.*

## Setup on GitHub

1. Go to **Settings → Developer settings → OAuth Apps → New OAuth App** and register the app.
2. On the app's page, tick **Enable Device Flow**. Without it, GitHub refuses the first request.
3. Copy the client ID into the extension. Do not generate a client secret; you will not need one.

## Step 1: ask for a code

```js
const r = await fetch('https://github.com/login/device/code', {
  method: 'POST',
  headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: CLIENT_ID, scope: 'repo' }),
});
const device = await r.json();
```

This is what GitHub answered when I tried it (the long device code is hidden):

```text
device_code      : (40 chars, hidden)
user_code        : 01B7-20AD
verification_uri : https://github.com/login/device
expires_in       : 899
interval         : 5
```

The `user_code` is for the person, the `device_code` is for the extension. The code is valid for about 15 minutes,
and GitHub asks you to poll no more often than every 5 seconds.

## Step 2: let the user approve

ScalerHub shows the code with an **Open GitHub** button. The button copies the code to the clipboard and opens the
approval page in a new tab:

```js
await navigator.clipboard.writeText(device.user_code);
chrome.tabs.create({ url: device.verification_uri });
```

## Step 3: poll until there is a token

```js
async function pollForToken(device, signal) {
  let interval = device.interval * 1000;
  const deadline = Date.now() + device.expires_in * 1000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, interval));
    if (signal?.aborted) throw new Error('Sign-in cancelled.');
    const t = await post('https://github.com/login/oauth/access_token', {
      client_id: CLIENT_ID,
      device_code: device.device_code,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    });
    if (t.access_token) return t.access_token;
    if (t.error === 'authorization_pending') continue;
    if (t.error === 'slow_down') { interval = (t.interval || interval / 1000 + 5) * 1000; continue; }
    if (t.error === 'expired_token') break;
    if (t.error === 'access_denied') throw new Error('Sign-in was denied on GitHub.');
    throw new Error(t.error_description || t.error);
  }
  throw new Error('The code expired. Start the sign-in again.');
}
```

Before anyone approves, every poll answers with an error that is not really an error. I polled once after six
seconds, then once more straight away:

```text
poll after 6 s:     error=authorization_pending
poll again at once: error=slow_down interval=10
```

`authorization_pending` means "keep waiting". `slow_down` means "you asked too fast": GitHub added 5 seconds and sent
the new interval, and from then on the loop has to use it. A Cancel button calls `abort()` on an `AbortController`,
which ends the loop at the next turn.

## Details that matter

- **The manifest must list `https://github.com/login/*`.** GitHub sends no CORS headers on these endpoints; I checked,
  and the response has no `Access-Control-Allow-Origin`. A normal web page therefore cannot read the answer. An
  extension page can, because of its host permission.
- **Think about the scope.** An OAuth app cannot be limited to one repository. `repo` gives access to all of the
  user's repositories, private ones included. Say so on the settings page. If that is too broad, a GitHub App with
  per-repository access also supports the device flow, and a fine-grained personal access token is a manual
  alternative.
- **Where the token lives.** ScalerHub keeps it in `chrome.storage.local`, which only the extension can read but which
  is not encrypted on disk. Sign out removes it, and the settings page links to GitHub's page for revoking the app
  completely.

## Takeaway

If your app cannot keep a secret, do not try to hide one. The device flow needs only the public client ID, a short
code for the user and a polite polling loop.

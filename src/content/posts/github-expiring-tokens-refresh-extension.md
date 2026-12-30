---
title: "Expiring GitHub tokens in an extension: refresh, race and retry"
description: "My extension's GitHub token expired after 8 hours and 92 syncs queued up behind a 401. Refresh without a client secret, one renewal at a time, one retry."
pubDate: 2027-02-04T08:00:00+05:30
tags: ["oauth", "chrome-extensions", "security"]
---

> **How I checked this:** The code is from GreenTick for Scaler, my Chrome extension that commits solutions to GitHub (release v0.2.1, 30 December 2026). The four unit tests quoted below run in CI with `node --test`. GitHub's rules on expiring tokens are quoted from the GitHub documentation page "Refreshing user access tokens".

**Short answer:** If the OAuth app has token expiration on, GitHub's device flow returns an access token that lasts 8 hours plus a refresh token that lasts 6 months. Store both with their expiry times. Renew a few minutes before expiry, and once more if GitHub answers `401` anyway. Make sure only one renewal runs at a time, because a refresh token works once. A device-flow token can be refreshed without a client secret, so the extension never needs one.

## The incident

The extension signs users in with GitHub's device flow (that part is in
[GitHub sign-in for a browser extension with the device flow](/posts/github-device-flow-browser-extension/)). The
first version kept only `access_token`. I had registered the OAuth app with "token expiration" switched on, which
gives 8-hour tokens. The extension knew nothing about expiry, so eight hours after sign-in every commit came back
`401`. Solved problems kept queueing, and the queue reached 92 items before I looked.

Nothing was lost, because the queue is the source of truth until GitHub confirms a commit. But the only way out
was to sign in again, and that would happen every 8 hours.

Turning expiration off would have hidden the problem. The GitHub docs note that it will soon not be possible:

> Starting January 5, 2027, newly registered GitHub Apps and OAuth apps on GitHub.com will only support expiring user access tokens.

Any extension registered after that date must handle refresh anyway, so I built it.

## What GitHub returns, and what to store

With expiration on, the token response has four fields that matter:

| Field                      | Meaning (from the docs)                           |
| -------------------------- | ------------------------------------------------- |
| `access_token`             | the token you send as `Authorization: Bearer ...` |
| `expires_in`               | always `28800` seconds (8 hours)                  |
| `refresh_token`            | used once to get a new pair                       |
| `refresh_token_expires_in` | always `15897600` seconds (6 months)              |

Relative times are useless once the response has been stored, so convert them to absolute times when the
response arrives. One function does that for both sign-in and renewal:

```js
// Apps with token expiration send an 8-hour token plus a 6-month refresh token; others send a token that does not expire.
export function tokenFields(t, now = Date.now()) {
  return {
    token: t.access_token,
    refreshToken: t.refresh_token || null,
    expiresAt: t.expires_in ? now + t.expires_in * 1000 : null,
    refreshExpiresAt: t.refresh_token_expires_in ? now + t.refresh_token_expires_in * 1000 : null,
  };
}
```

`null` means "does not expire", so the same code handles apps with expiration off. That matters because my second
extension's OAuth app has it off.

## Renewing without a client secret

An extension is public code. Anything in it, a client secret included, can be read by anyone who unpacks it. That is
why it uses the device flow in the first place. The refresh request would be a dead end if it needed the secret, but
the docs list `client_secret` as:

> **Required** unless the user access token was generated using the device flow.

So the request is `client_id`, `grant_type=refresh_token` and the refresh token:

```js
// No client secret: GitHub accepts that for tokens that came from the device flow. A refresh token works only once.
export async function renewToken(clientId, refreshToken) {
  const t = await post(TOKEN_URL, { client_id: clientId, grant_type: 'refresh_token', refresh_token: refreshToken }, 'Could not renew the GitHub sign-in');
  if (!t.access_token) {
    const e = new Error('Your GitHub sign-in expired. Sign in again in GreenTick settings.');
    e.status = 401;
    throw e;
  }
  return tokenFields(t);
}
```

GitHub's token endpoint reports OAuth errors such as `bad_refresh_token` in the JSON body, so the check is "is there an
`access_token`", not only the HTTP status. A failed renewal becomes a `401` with a message that tells the user what to
do, so the rest of the code needs only one error path for "the sign-in is gone".

## The race: a refresh token works once

The docs again:

> Once you use a refresh token, that refresh token and the old user access token will no longer work.

The extension's background service worker can sync for several reasons at nearly the same moment: a solution
accepted in one tab, a backfill in another, a retry. Without coordination, this happens:

```text
sync A: token expires in 3 min -> renew with R1 -> gets T2 + R2 -> saves them
sync B: token expires in 3 min -> renew with R1 -> bad_refresh_token (R1 already used) -> "sign in again"
```

Sync B fails although a valid token was saved a moment earlier. In a design that clears stored tokens when a
renewal fails, which is a common pattern, the user is signed out. The fix is single-flight: whoever arrives
first starts the renewal, and everyone else waits for the same promise.

```js
const RENEW_EARLY = 5 * 60 * 1000;
let renewing = null;

// A refresh token is single-use, so only one renewal may run at a time.
function freshConfig(force = false) {
  if (!renewing) {
    renewing = (async () => {
      const { config: c } = await get('config');
      if (c?.auth !== 'oauth' || !c.refreshToken) return c;
      if (!force && (!c.expiresAt || c.expiresAt - Date.now() > RENEW_EARLY)) return c;
      const next = { ...c, ...(await renewToken(GITHUB_CLIENT_ID, c.refreshToken)) };
      await set({ config: next });
      return next;
    })().finally(() => { renewing = null; });
  }
  return renewing;
}
```

Three details carry the weight:

- **Every GitHub call gets its token through `freshConfig()`.** Most calls find the token still valid and return at
  once, but none of them can pick up a token that is in the middle of being replaced.
- **The config is read inside the shared promise**, so the second caller gets the new pair, not the old one it read
  before.
- **The renewal is saved before the promise resolves.** `chrome.storage.local` is the source of truth. A Manifest V3
  service worker can be stopped when idle, and the in-memory `renewing` variable goes with it, so nothing that
  matters can live only in memory.

There is one window I cannot close. If the worker is stopped after GitHub has accepted R1 but before the new pair is
saved, R1 is spent and the new pair is lost. The next renewal then fails and the user has to sign in again. The window
is one network round trip, once every 8 hours, and the failure is safe: an explicit "sign in again" message, and the
queue keeps every unsynced item. I accept that.

Only the background worker renews. The settings page writes tokens once, at sign-in, and never renews them. Two
places that renew would need a lock across extension pages, and one place needs no lock at all.

## Renew early, and retry once on 401

Renewing 5 minutes early covers the normal case: no request is sent with a token that expires while it is in
flight. A `401` can still happen. The clock may be wrong, the user may have revoked the app, or the token may have
been replaced. So a sync that fails with `401` forces one renewal and tries again, and only once:

```js
// GitHub can reject a token before its stated expiry; renew once and try again.
async function flushRenewing() {
  try {
    await flushOnce();
  } catch (e) {
    const { config: c } = await get('config');
    if (e.status !== 401 || c?.auth !== 'oauth' || !c.refreshToken) throw e;
    await freshConfig(true);
    await flushOnce();
  }
}
```

If the second attempt also fails, the error goes to the user. Retrying in a loop would only hide a revoked grant.

The 92 queued items need no special code. The old sign-in never stored a refresh token, so it takes one more sign-in.
After that the next sync drains the queue, and renewals happen without the user noticing.

## Tests that pin the contract

```js
test('expiring token: keeps the refresh token and both expiry times', () => {
  const now = 1_000_000;
  const f = tokenFields({ access_token: 'ghu_a', expires_in: 28800, refresh_token: 'ghr_b', refresh_token_expires_in: 15897600 }, now);
  assert.deepEqual(f, { token: 'ghu_a', refreshToken: 'ghr_b', expiresAt: now + 28_800_000, refreshExpiresAt: now + 15_897_600_000 });
});

test('renewal sends the refresh grant without a client secret', async () => {
  let sent;
  globalThis.fetch = async (url, init) => {
    sent = { url, params: Object.fromEntries(new URLSearchParams(init.body)) };
    return new Response(JSON.stringify({ access_token: 'ghu_new', expires_in: 28800, refresh_token: 'ghr_new', refresh_token_expires_in: 15897600 }));
  };
  const f = await renewToken('client123', 'ghr_old');
  assert.deepEqual(sent.params, { client_id: 'client123', grant_type: 'refresh_token', refresh_token: 'ghr_old' });
  assert.equal(f.refreshToken, 'ghr_new');
});

test('rejected refresh token asks the user to sign in again', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'bad_refresh_token' }));
  await assert.rejects(renewToken('client123', 'ghr_used'), e => e.status === 401 && /Sign in again/.test(e.message));
});
```

The second test is the important one. It fails if anyone ever adds `client_secret` to the request "to be safe",
which would mean shipping a secret inside the extension.

## Checklist for any public client with expiring GitHub tokens

1. Store `token`, `refreshToken`, `expiresAt` and `refreshExpiresAt` as absolute times. `null` means it does not expire.
2. Refresh without `client_secret`; that only works for device-flow tokens.
3. Renew in one place only, through one shared promise. Save the result before anyone uses it.
4. Renew a few minutes before `expiresAt`.
5. On `401`, renew once and retry once. After that, show the user an error.
6. Treat a failed renewal as "sign in again", with a message that says so, and keep the user's unsynced work.
7. Write a test that the refresh request carries no secret.

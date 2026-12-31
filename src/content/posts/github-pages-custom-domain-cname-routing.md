---
title: "GitHub Pages on a custom subdomain: how the CNAME routes a request"
description: "One CNAME record puts a GitHub Pages site on your own subdomain. What happens in DNS, TLS and HTTP after that, measured, and the two DNS mistakes I made."
pubDate: 2027-02-02T08:00:00+05:30
tags: ["github-pages", "dns", "networking"]
---

> **How I checked this:** I put the GreenTick website on `greentick.shrikrishnan.me` on 30 December 2026. The domain is at Namecheap and the site is a GitHub Pages repository. Every record, header and certificate below comes from `Resolve-DnsName`, `curl` and a .NET TLS handshake run against the live site that day. The GitHub rules are quoted from the GitHub Pages documentation.

**Short answer:** The CNAME record only gets the browser to GitHub's IP addresses, which are the same for every Pages site. GitHub then works out which site you want from the name you asked for, twice: the TLS SNI name picks the certificate and the HTTP `Host` header picks the repository. So the DNS record and the repository's custom-domain setting are two halves of one configuration. If either is missing, or they disagree, the site breaks or someone else can claim your name.

## The setup

All four of my sites are GitHub Pages sites on one domain:

| Name                        | DNS record at Namecheap                  | Served by                            | Publishing    |
| --------------------------- | ---------------------------------------- | ------------------------------------ | ------------- |
| `shrikrishnan.me`           | 4 × `A` → `185.199.108.153` … `.111.153` | `shrikrishnan/shrikrishnan.me`       | from a branch |
| `www.shrikrishnan.me`       | `CNAME` → `shrikrishnan.github.io.`      | redirect to the apex                 | -             |
| `blogs.shrikrishnan.me`     | `CNAME` → `shrikrishnan.github.io.`      | `shrikrishnan/blogs.shrikrishnan.me` | Actions       |
| `greentick.shrikrishnan.me` | `CNAME` → `shrikrishnan.github.io.`      | `shrikrishnan/greentick-site`        | from a branch |

All three CNAME records have the same target. None of them mentions a repository. That surprises people the first
time, and it explains how the rest works.

## A request, step by step

![Five steps: the name server returns the CNAME, the resolver follows it to GitHub's addresses, SNI picks the certificate, the Host header picks the repository, and the CDN edge serves the file.](/images/github-pages-custom-domain-cname-routing/request-path.svg)

*Picture 1: what happens when a browser opens `https://greentick.shrikrishnan.me/`.*

### 1. DNS: the name server answers with a CNAME

The recursive resolver (your router, your ISP or `1.1.1.1`) asks the authoritative name server for the domain. For
this domain that is Namecheap's `pdns1.registrar-servers.com`:

```powershell
Resolve-DnsName greentick.shrikrishnan.me -Server pdns1.registrar-servers.com -DnsOnly
# greentick.shrikrishnan.me  CNAME  shrikrishnan.github.io   TTL 1799
```

A CNAME says "this name is an alias, ask again for that one". It carries no address.

### 2. DNS: the resolver follows the CNAME to GitHub

```powershell
Resolve-DnsName greentick.shrikrishnan.me -Server 1.1.1.1 -DnsOnly
# greentick.shrikrishnan.me  CNAME  shrikrishnan.github.io  TTL 1799
# shrikrishnan.github.io     A      185.199.108.153         TTL 3600
# shrikrishnan.github.io     A      185.199.109.153         TTL 3600
# shrikrishnan.github.io     A      185.199.110.153         TTL 3600
# shrikrishnan.github.io     A      185.199.111.153         TTL 3600
# shrikrishnan.github.io     AAAA   2606:50c0:8000::153     TTL 3600   (and three more)
```

These are the documented GitHub Pages addresses, the same for every Pages site in the world. They are anycast: each
address is announced from many places, and the network sends you to the nearest one. After step 2 the browser knows
where to connect, but nothing so far has said which of the millions of Pages sites it wants.

### 3. TLS: the SNI name picks the certificate

The browser opens TLS to `185.199.108.153` and sends the host name in the clear as SNI (Server Name Indication),
because the server must choose a certificate before anything is encrypted. I did the handshake by hand against the same
IP address with two different names:

```text
SNI greentick.shrikrishnan.me   -> CN=greentick.shrikrishnan.me, issuer Let's Encrypt (YR2), 2026-12-30 to 2027-03-30
SNI not-configured.example.com  -> CN=*.github.io, SAN *.github.io, *.github.com, github.io, ...
```

Same address, different certificate, chosen only by the name. The certificate for my subdomain exists because GitHub
requested it from Let's Encrypt after it saw my DNS record pointing at it.

### 4. HTTP: the Host header picks the repository

Inside the encrypted connection the request carries `Host: greentick.shrikrishnan.me`. GitHub looks that name up in its
own table of custom domains, which is filled from the repository settings, and serves that repository's files. You can
watch the lookup without DNS at all by sending plain HTTP to one of the IP addresses and changing only the header:

```powershell
foreach ($h in 'greentick.shrikrishnan.me', 'blogs.shrikrishnan.me', 'not-configured.example.com') {
  curl.exe -s -o NUL -w "$h -> %{http_code}`n" -H "Host: $h" http://185.199.108.153/
}
# greentick.shrikrishnan.me  -> 301   (to https://, because HTTPS is enforced)
# blogs.shrikrishnan.me      -> 301
# not-configured.example.com -> 404   "Site not found · GitHub Pages"
```

This is name-based virtual hosting, the same thing nginx does with `server_name`, run by GitHub for every Pages site.
It is also why the CNAME target never contains the repository name: DNS only gets you to the front door, and the
`Host` header says which room you want.

### 5. The CDN edge serves the file

The response headers show a CDN in front of GitHub Pages:

```text
Server: GitHub.com
Cache-Control: max-age=600
Via: 1.1 varnish
X-Served-By: cache-bom-vanm7210087-BOM
x-github-edge-region: centralindia
X-Fastly-Request-ID: ebc882b6...
```

`BOM` is the Mumbai cache. `max-age=600` means a browser may keep the page for 10 minutes. Keep that in mind when you
check a deploy: if the page looks old, try a private window before you start debugging.

## Apex domain or subdomain

A subdomain such as `greentick.` or `www.` gets a single CNAME. The apex (`shrikrishnan.me` with nothing in front)
cannot have one, because a CNAME must be the only record at its name, and the apex always carries the zone's `SOA` and
`NS` records. So the apex needs either the four `A` records (plus four `AAAA` for IPv6), or an `ALIAS`/`ANAME` record if
your DNS provider offers one. An `ALIAS` record is resolved by the provider into addresses, so it acts like a CNAME
without being one.

The trade-off: `A` records hard-code GitHub's addresses into your zone. If GitHub ever changes them you must update
the zone, whereas a CNAME follows automatically. A subdomain is the lower-maintenance choice. That is one reason new
projects of mine go on subdomains.

While writing this I also noticed that my apex had the four `A` records and **no `AAAA` records**, so IPv6-only
clients could not reach it. The four `AAAA` values are in the GitHub documentation. I added them on 31 December, and
the name server returned all four a minute later.

## Order matters: configure GitHub first, then DNS

The GitHub documentation is direct about this:

> Make sure you add your custom domain to your GitHub Pages site before configuring your custom domain with your DNS provider. Configuring your custom domain with your DNS provider without adding your custom domain to GitHub could result in someone else being able to host a site on one of your subdomains.

Step 4 shows why. If `greentick.shrikrishnan.me` points at GitHub but no repository claims the name, the `Host`
lookup finds nothing, and any GitHub user could add that name to their own repository and serve content on my
domain. The same gap opens later if I delete the repository or switch Pages off while the DNS record stays. That is a
**subdomain takeover**, and a dangling CNAME is its usual cause.

Two defences, both from the docs:

- **Verify the domain on your GitHub account.** You add a TXT record named `_github-pages-challenge-<user>.<domain>`.
  After that, only your repositories can use the domain and its immediate subdomains. When I checked mine while
  writing this, the TXT record did not exist, so the domain was not verified. On 31 December I added the domain under
  **Settings → Pages → Verified domains**, created the TXT record with the value GitHub showed, waited until the
  name server returned it (under a minute), and clicked **Verify**: "Successfully verified shrikrishnan.me". The docs
  add: "To make sure your custom domain remains verified, keep the TXT record in your domain's DNS configuration."
- **No wildcard records** such as `*.shrikrishnan.me`. The docs warn that a wildcard is a takeover risk even on a
  verified domain, because verification only covers immediate subdomains.

As an operating rule: when you retire a Pages site, delete the DNS record in the same change.

## HTTPS: what the certificate waits for

GitHub requests a certificate only after its DNS check passes for the name. In my case:

| Time (UTC, 30 Dec) | Event                                                                           |
| ------------------ | ------------------------------------------------------------------------------- |
| 13:02              | Repository pushed, Pages build done, custom domain set in the repository        |
| 13:33              | CNAME `greentick` → `shrikrishnan.github.io.` saved at Namecheap                |
| 13:34              | Re-saved the same custom domain through the API so GitHub would check DNS again |
| 13:40              | `https_certificate.state` = `approved`, valid until 2027-03-30                  |
| 13:41              | Enforce HTTPS switched on; `http://` now answers `301` to `https://`            |

The docs allow up to 24 hours. It took me about seven minutes. Both steps can be done through the API, which is
handy in a script:

```powershell
# Re-run GitHub's DNS check (same value, it just triggers the check)
'{"cname":"greentick.shrikrishnan.me"}' | gh api -X PUT repos/shrikrishnan/greentick-site/pages --input -
# Read the certificate state
gh api repos/shrikrishnan/greentick-site/pages --jq '.https_certificate | {state, domains, expires_at}'
# Enforce HTTPS once the state is approved
'{"https_enforced":true}' | gh api -X PUT repos/shrikrishnan/greentick-site/pages --input -
```

Let's Encrypt certificates last 90 days, and GitHub renews them as long as the DNS record still points at GitHub.

## Two DNS mistakes I made

### Mistake 1: the router remembered that the name did not exist

Right after adding the record, Cloudflare (`1.1.1.1`) and Google (`8.8.8.8`) both returned the CNAME, but my own
browser showed `DNS_PROBE_FINISHED_NXDOMAIN`. My laptop uses the home router (`192.168.88.1`) as its resolver, and the
router had looked the name up a few minutes earlier, before the record existed.

That "does not exist" answer is cached too. This is called negative caching (RFC 2308). The time it is kept comes
from the zone's SOA record: the smaller of the SOA record's own TTL and its MINIMUM field. For my zone:

```powershell
Resolve-DnsName shrikrishnan.me -Type SOA -Server pdns1.registrar-servers.com -DnsOnly
# PrimaryServer pdns1.registrar-servers.com   DefaultTTL (MINIMUM) 3601   TTL 3601
```

So the router could keep saying "no such name" for up to an hour. `ipconfig /flushdns` clears only the laptop's own
cache, not the router's. The lesson: **check a brand-new name against the authoritative server and a public
resolver, and do not open it in the browser until those two answer.** The first lookup through your usual resolver
fixes the "no" for the next hour.

### Mistake 2: two CNAME records for `www`

Namecheap's Advanced DNS screen listed two records for the same name:

```text
CNAME  www  shrikrishnan.me.          (an old default)
CNAME  www  shrikrishnan.github.io.   (the one I added)
```

The screen accepted both, but DNS does not allow it: a name with a CNAME may have no other record (RFC 1034), and only
one CNAME (RFC 2181). Asking the authoritative server showed what the world actually saw. It returned only the old
record:

```powershell
Resolve-DnsName www.shrikrishnan.me -Type CNAME -Server pdns1.registrar-servers.com -DnsOnly
# www.shrikrishnan.me  CNAME  shrikrishnan.me   TTL 1799
```

Pointing `www` at the apex is also the setup the docs warn about: "If you point your custom subdomain to your apex
domain, you will encounter issues with enforcing HTTPS". I saw exactly that. `http://www.shrikrishnan.me` redirected
fine, but `https://www.shrikrishnan.me` failed the certificate check (curl exit code 60), because GitHub's certificate
for the site covered only `shrikrishnan.me`. GitHub had never seen a correct `www` record, so it never added `www` to
the certificate. I deleted the old record, so the name server now answers `shrikrishnan.github.io`, and then re-saved
the custom domain to start GitHub's check again.

Fixing the record did not fix the certificate on its own. Re-saving the domain changed nothing, and neither did
removing and re-adding the custom domain (the site stayed up during both). GitHub's health check, which you can call
yourself, agreed that `www` was now correct:

```powershell
gh api repos/shrikrishnan/shrikrishnan.me/pages/health   # the first call answers 202 while the check runs; call again
# alt_domain: host www.shrikrishnan.me, is_valid true, is_cname_to_github_user_domain true,
#             is_https_eligible true, https_error peer_failed_verification
```

The certificate still listed only `shrikrishnan.me` when I wrote this. GitHub issues certificates in the
background, so the second lesson is: **point `www` at `<user>.github.io` before the first certificate is issued.**
Repairing it afterwards depends on GitHub issuing a new certificate.

The lesson: **a registrar's dashboard shows what you saved, and the authoritative name server shows what is live.**
When they differ, the name server is right.

## Runbook: checking a Pages custom domain

On Windows `dig` is not installed, and `Resolve-DnsName` does the same job:

```powershell
$name = 'greentick.shrikrishnan.me'
# 1. What the authoritative server publishes (find the server with: Resolve-DnsName <domain> -Type NS)
Resolve-DnsName $name -Server pdns1.registrar-servers.com -DnsOnly
# 2. What the public sees
Resolve-DnsName $name -Server 1.1.1.1 -DnsOnly
# 3. Does GitHub map the name to a repository? (no DNS involved)
curl.exe -s -o NUL -w "%{http_code}`n" -H "Host: $name" http://185.199.108.153/
# 4. Certificate state and HTTPS enforcement
gh api repos/<owner>/<repo>/pages --jq '{cname, https_enforced, cert: .https_certificate.state}'
# 5. End to end
curl.exe -sI "https://$name/"
```

| Symptom                                       | Most likely cause                                                                                     | Check          |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------- |
| `NXDOMAIN` in the browser, public DNS is fine | Negative answer cached by your resolver (up to the SOA MINIMUM)                                       | steps 1 and 2  |
| `404 Site not found` from GitHub              | DNS is right, but no repository claims the name                                                       | step 3         |
| Certificate error on HTTPS                    | GitHub has not issued a certificate for this exact name yet, or never will (CNAME points at the apex) | step 4         |
| Old content after a deploy                    | `Cache-Control: max-age=600` in the browser or at the edge                                            | private window |
| Dashboard and reality disagree                | Duplicate or conflicting records at the registrar                                                     | step 1         |

## Checklist for the next domain

1. Add the custom domain in the repository settings (or with `PUT /repos/{owner}/{repo}/pages`) **before** you touch DNS.
2. Subdomain: one CNAME to `<user>.github.io.`, never to the apex and never with the repository name in it.
3. Apex: four `A` and four `AAAA` records, or one `ALIAS`/`ANAME`.
4. Look for leftover default records at the registrar, and confirm with the authoritative server, not the dashboard.
5. Verify the domain on your GitHub account (TXT `_github-pages-challenge-<user>`). No wildcard records.
6. Wait for `https_certificate.state = approved`, then enforce HTTPS.
7. When a site is retired, remove its DNS record in the same change.

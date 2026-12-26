---
title: "Python and a private CA: what worked, tested locally"
description: "cafile and SSL_CERT_FILE trusted my throwaway CA, REQUESTS_CA_BUNDLE did nothing for urllib, and truststore only helps if the OS trusts the CA."
pubDate: 2027-01-23T08:00:00+05:30
tags: ["python", "tls", "networking"]
---

> **How I checked this:** Tested with Python 3.12.10, a local HTTPS server and a throwaway CA. I did not test `requests`. The diagrams are simplified pictures of what I measured.

**Short answer:** For `CERTIFICATE_VERIFY_FAILED` with a private CA, pass `cafile=` to `ssl.create_default_context` or set `SSL_CERT_FILE`. `REQUESTS_CA_BUNDLE` does not affect `urllib`, and `truststore` only helps when the operating system already trusts the CA.

The [Node post](/posts/node-self-signed-cert-in-chain-private-ca/) covered a private certificate authority from Node's
side. The same problem hits Python tools on a network that inspects TLS: the browser works, and a Python script says
`CERTIFICATE_VERIFY_FAILED`. The usual advice is a list of environment variables, and some of them are for one library
only. I tested them against a local HTTPS server with a throwaway CA, using Python 3.12.10 and only `urllib`.

## Words to know first

- **Certificate and CA:** a server proves who it is with a certificate. A CA (certificate authority) signs it.
- **Trust store:** the list of CAs that a program trusts.
- **Environment variable:** a setting that you give to a program from outside, for example `SSL_CERT_FILE`.
- **truststore:** a Python package that makes Python use the trust store of the operating system.

![The local HTTPS server has a certificate that is signed by a throwaway CA. Python checks its trust list and does not find that CA, so the request fails with CERTIFICATE_VERIFY_FAILED and unable to get local issuer certificate.](/images/python-private-ca-cafile-ssl-cert-file-truststore/why-verify-fails.svg)

*Picture 1: the CA is unknown to Python.*

## The failure

The server certificate is signed by my own CA, which Python does not know:

```text
URLError: <urlopen error [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: unable to get local issuer certificate (_ssl.c:1010)>
```

## What I tried

| #   | Way                                                                           | Result                                                                               |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | default `urllib.request.urlopen(url)`                                         | fails, as above                                                                      |
| 2   | `context=ssl.create_default_context(cafile="ca.pem")`                         | works                                                                                |
| 3   | environment variable `SSL_CERT_FILE=ca.pem`, no code change                   | works                                                                                |
| 4   | environment variable `REQUESTS_CA_BUNDLE=ca.pem`, plain `urllib`              | fails, same error                                                                    |
| 5   | `truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)`, CA not in the Windows store | fails: "terminated in a root certificate which is not trusted by the trust provider" |

`ssl.get_default_verify_paths().openssl_cafile_env` printed `SSL_CERT_FILE`, which is the variable that OpenSSL reads, and
that explains row 3.

## Reading the results

- **Row 2** is the right choice inside a tool that you write: it names the CA explicitly, and nothing else changes.
- **Row 3** is the quickest fix for a script you do not want to touch. It applies to every Python process that
  inherits the variable, so set it for one command, not for the whole machine, unless that is what you want.
- **Row 4** is a trap. `REQUESTS_CA_BUNDLE` belongs to the `requests` library, and `urllib` does not read it. I did not
  test `requests` here. It is documented to honour that variable.
- **Row 5** shows what [`truststore`](https://pypi.org/project/truststore/) is for. It makes Python use the operating
  system's trust store, so a CA that your company has already installed on the machine starts to work, and you do not
  have to copy files around. It does not trust a CA that the system does not trust. My lab CA was not in the Windows
  store (adding one asks for confirmation, and I did not want that in a test), so the failure is the correct result.
  I tested version 0.10.4.

![The default urllib failed. Passing cafile to create_default_context worked. Setting SSL_CERT_FILE worked. Setting REQUESTS_CA_BUNDLE did not help plain urllib. The truststore package failed because my CA was not in the Windows store.](/images/python-private-ca-cafile-ssl-cert-file-truststore/five-ways-results.svg)

*Picture 2: what I measured with Python 3.12.10.*

## What I would do

1. If the CA is installed in the operating system already, use `truststore` and your tool works wherever the browser
   works.
2. If it is not, ask for the CA as a PEM file and pass it with `cafile=` or `SSL_CERT_FILE`.
3. Never switch certificate verification off to make the error go away. The error is the check doing its job.

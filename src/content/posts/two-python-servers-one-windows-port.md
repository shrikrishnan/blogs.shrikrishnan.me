---
title: "Two Python servers on one Windows port, and both start"
description: "On Windows, Python's HTTPServer sets SO_REUSEADDR, so a second server can bind a port that is already in use. How I reproduced it and the fix."
pubDate: 2026-12-27T08:00:00+05:30
tags: ["python", "windows", "networking"]
---

> **How I checked this:** Tested on my Windows laptop with Python 3.12.10. `SO_EXCLUSIVEADDRUSE` was not tested.

**Short answer:** On Windows, `SO_REUSEADDR` lets a second socket bind a port that is already in use, and the Python `HTTPServer` class turns it on by default. Set `allow_reuse_address = False` on Windows and the second server fails with error 10048 instead of silently starting.

I restarted a small local Python tool, and the old version kept answering. No error, no "address already in use". The
new process had started and printed its banner. It simply never received a request.

This is what I found, with the experiment so you can run it yourself.

## What happens

On Linux, `SO_REUSEADDR` lets you bind a port that is still in `TIME_WAIT`, but not a port that another process is
listening on. On Windows the same option has a wider meaning: it allows a second socket to bind a port that is already
bound. The Windows documentation for `SO_REUSEADDR` says that two sockets can be bound to the same address and port,
and that it is up to you to deal with the consequences.

Python's `http.server.HTTPServer` sets `allow_reuse_address = 1`, so every server built on it asks for this option. A
plain `socketserver.TCPServer` does not.

## The experiment

First, the raw sockets (Python 3.12, Windows):

```python
import socket

def listen(reuse):
    s = socket.socket()
    if reuse:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(("127.0.0.1", 8770))
    s.listen()
    return s

a = listen(reuse=False)
try:
    b = listen(reuse=False)
except OSError as e:
    print(e.winerror)        # 10048, WSAEADDRINUSE
```

Without the option, the second bind fails with error 10048, which is what you want. With `reuse=True` on both sockets,
both binds succeed.

Then the real case. I started two `HTTPServer` instances on the same port, then sent 40 requests to it. In my run the
first server answered all 40 and the second answered none. I only ran this once per variant. Windows does not promise
which socket gets a connection, so do not rely on "the first one wins".

## The fix

Turn the option off for the server class on Windows:

```python
import http.server
import os

class Server(http.server.ThreadingHTTPServer):
    # On Windows SO_REUSEADDR lets a second server bind a port that is in use.
    allow_reuse_address = os.name != "nt"
```

With that change the second server fails immediately with error 10048, and I get the failure I expected. On Linux and
macOS I keep the default, because restarting a server right away is useful there.

Windows also has `SO_EXCLUSIVEADDRUSE`, which is meant for this case. I did not test it, so I only mention it as another
option to read about.

## Takeaways

- A server that starts without an error has not proven that it owns the port.
- When "my change has no effect" and the code is clearly right, check for a stale process before reading more code.
  `netstat -ano | findstr :8770` shows every process that listens on the port, and there can be more than one.
- Add the check to a start script if you restart a tool often: refuse to start when the port is already taken.

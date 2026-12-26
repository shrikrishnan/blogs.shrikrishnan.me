---
title: "Two Python servers on one Windows port, and both start"
description: "On Windows, Python's HTTPServer sets SO_REUSEADDR, so a second server can bind a port that is already in use. How I reproduced it and the fix."
pubDate: 2026-12-27T08:00:00+05:30
tags: ["python", "windows", "networking"]
---

> **How I checked this:** Tested on my Windows laptop with Python 3.12.10, including the `netstat` output below. `SO_EXCLUSIVEADDRUSE` was not tested. The diagrams are simplified pictures of what I measured, not recordings.

**Short answer:** On Windows, `SO_REUSEADDR` lets a second socket bind a port that is already in use, and the Python `HTTPServer` class turns it on by default. Set `allow_reuse_address = False` on Windows and the second server fails with error 10048 instead of silently starting.

I restarted a small local Python tool, and the old version kept answering. No error, no "address already in use". The
new process had started and printed its banner. It simply never received a request.

This post explains what happened from the beginning, so you can follow it even if you have never heard of a port. Every
step has a small experiment that you can run yourself.

## Four words to know first

- **Port.** A number from 0 to 65535. It tells the computer which program should receive a request. In this post I use
  port `8770`, a number I picked.
- **Server and client.** A server is a program that waits for requests. A client is a program that sends one, for
  example a browser or `curl`.
- **Bind.** The moment a server tells the operating system: "this port is mine".
- **Listen.** What the server does after that: it waits for requests on its port.

`127.0.0.1` is the address that means "this computer". Think of your computer as a building. The ports are door numbers,
and a server is the person who stands behind one door and answers the knock.

![A program that wants data sends a request for port 8770 of the computer. Inside the computer there are three doors: port 8080, port 8770 and port 9000. Server A is waiting behind door 8770. The other two doors have nobody behind them.](/images/two-python-servers/port-door.svg)

*Picture 1: one door number, one program answering.*

## What you expect to happen

If Server A already stands behind door 8770 and Server B also tries to take door 8770, you want Windows to say no. Then
Server B stops with an error, and you know at once that something else is using the port.

![Step 1: Server A starts, asks for port 8770 and gets it. Step 2: Server B starts, asks for the same port, and gets error 10048, the port is already in use. Server B stops, and you see the problem at once.](/images/two-python-servers/expected-result.svg)

*Picture 2: what you expect, and what you get after the fix.*

I tried this with plain sockets in Python 3.12 on Windows:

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

Without any option, the second `bind` fails with error `10048`. That is Windows saying "address already in use", and
it is the behaviour you want.

## What actually happened

My tool did not use plain sockets. It used the Python class `http.server.HTTPServer`, and that class asks for an extra
option. The second server started without any error.

![Step 1: Server A starts and gets port 8770. Step 2: Server B starts and also gets port 8770, and nothing warns you. Then 20 requests to port 8770 arrive. In my run Server A answered all 20 and Server B was running but got none.](/images/two-python-servers/windows-both-start.svg)

*Picture 3: both servers start. Only one of them gets the requests.*

## Why: one option called SO_REUSEADDR

An option is a setting that you can switch on for a socket. This one is called `SO_REUSEADDR`, which means "reuse
address".

- On Linux, as I understand its documentation, it lets you bind a port that is still in the short cool-down period
  (`TIME_WAIT`) after a restart, but not a port that another program is listening on. I did not test Linux for this post.
- On Windows it also lets a second socket bind a port that is already bound. I tested this: with the option on both
  sockets, both binds succeeded.

The same option, a wider meaning. Python's `HTTPServer` sets `allow_reuse_address = 1` by default, which turns the option
on. On Windows that is exactly what lets the second server in. A plain `socketserver.TCPServer` does not set it.

## Try it yourself

Save this as `server.py`. It answers every request with its own process id (PID), so you can see who answered. The
argument `1` switches the reuse option on, and `0` switches it off:

```python
import http.server
import os
import sys

reuse = sys.argv[1] == "1"   # python server.py 1: option on. python server.py 0: option off.


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = str(os.getpid()).encode()   # answer with our own process id
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass   # no log lines


class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = reuse


try:
    server = Server(("127.0.0.1", 8770), Handler)
except OSError as error:
    print(f"pid {os.getpid()}: could not start: [WinError {error.winerror}] {error.strerror}", flush=True)
    sys.exit(1)
print(f"pid {os.getpid()}: listening on port 8770", flush=True)
server.serve_forever()
```

Start it in two terminals with `python server.py 1`, which is what `HTTPServer` does by default. Both print
"listening". There is no error. Now ask Windows who is listening on the port:

```text
> netstat -ano | findstr :8770
  TCP    127.0.0.1:8770         0.0.0.0:0              LISTENING       80592
  TCP    127.0.0.1:8770         0.0.0.0:0              LISTENING       53208
```

Read one line from left to right: the address and port (`127.0.0.1:8770`), the state (`LISTENING` means waiting for
requests), and at the end the PID. Two lines means two programs on the same port. `tasklist /fi "PID eq 80592"` showed
`python.exe` for both PIDs.

I then sent 20 requests to the port. All 20 were answered by PID 80592, the server that I had started first. In an
earlier run with 40 requests it was also the first one that answered all of them. Windows does not promise which one gets
a request, so do not rely on "the first one wins".

## The fix

Turn the option off for the server class on Windows. In your own code it is one line:

```python
import http.server
import os


class Server(http.server.ThreadingHTTPServer):
    # On Windows SO_REUSEADDR lets a second server bind a port that is in use.
    allow_reuse_address = os.name != "nt"   # "nt" means Windows
```

In the test script above, `python server.py 0` does the same. I stopped the servers and started it twice with `0`. The
second one printed:

```text
pid 50396: could not start: [WinError 10048] Only one usage of each socket address (protocol/network address/port) is normally permitted
```

`netstat` now showed one `LISTENING` line, for the first server only. That is Picture 2. On Linux and macOS I keep the
default, because restarting a server right away is useful there.

Windows also has `SO_EXCLUSIVEADDRUSE`, which is meant for this case. I did not test it, so I only mention it as another
option to read about.

## If your change "has no effect"

When the code is clearly right and the old behaviour keeps appearing, check for a second program on the port before you
read more code:

1. `netstat -ano | findstr :8770` (use your own port). More than one `LISTENING` line means two programs.
2. `tasklist /fi "PID eq <number>"` shows which program a PID belongs to.
3. In PowerShell, `Stop-Process -Id <number>` stops the old one.
4. Start the tool again and run step 1 to check that only one line is left.

## Takeaways

- A server that starts without an error has not proven that it owns the port.
- On Windows, a server class that sets `SO_REUSEADDR` can share a port silently. Check the port when "my change has no
  effect".
- Add the check to a start script if you restart a tool often: refuse to start when the port is already taken.

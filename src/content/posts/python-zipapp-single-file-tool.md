---
title: "Ship a Python tool as one .pyz file with zipapp"
description: "python -m zipapp packs a folder into one runnable file. I bundled a pure-Python dependency, compared sizes and noted what the format cannot do."
pubDate: 2027-01-15T08:00:00+05:30
tags: ["python", "packaging", "windows"]
---

> **How I checked this:** Tested with Python 3.12.10 and one pure-Python package. Packages with compiled extensions were not tested. The diagrams are simplified pictures of what I measured.

**Short answer:** `python -m zipapp app -o tool.pyz` packs a folder into one runnable file. Put pure-Python dependencies in the folder with `pip install --target`. Packages with compiled extensions do not work from inside it.

I wanted to give a small Python tool to colleagues as a single file. A PyInstaller `.exe` is the usual answer, but a
new executable can be blocked by the application control policy of a managed laptop, and a script plus a folder of
packages is easy to break. Python has a built-in middle way: `zipapp`, which packs a folder into one `.pyz` file that
Python runs directly.

## Words to know first

- **Package:** a folder of Python code that you can import.
- **Dependency:** a package that your tool needs, such as `truststore`.
- **Pure Python:** a package that consists only of `.py` files, with no compiled parts.
- **Zip archive:** one file that contains many files. Python can import code from a zip.

![A folder holds __main__.py, your package and the pure-Python dependency. The command python -m zipapp packs it into one file, tool.pyz, which is about 44 kilobytes compressed. Python then runs that file directly.](/images/python-zipapp-single-file-tool/folder-to-pyz.svg)

*Picture 1: one file to share instead of a folder.*

## Build it

The layout is a folder with a `__main__.py`, your package, and the dependencies copied next to them:

```text
app/
  __main__.py
  tool/__init__.py
  truststore/...          <- pip install --target app truststore
```

```python
import zipapp
zipapp.create_archive("app", "tool.pyz", compressed=True)
```

The same thing from the command line is `python -m zipapp app -o tool.pyz -c`. The dependency went in with
`pip install --target app truststore`. I removed its `*.dist-info` folder, which the archive does not need.

## What I measured

Python 3.12.10, with `truststore` (a pure-Python package) inside the archive:

```text
size: plain 118176 bytes, compressed 44643 bytes
entries: __main__.py, tool/__init__.py, truststore/__init__.py, truststore/_api.py, ...
```

Running `python tool.pyz` printed the message from my own package and the Python version, and the `truststore` module
was imported from inside the archive: its file path continued past the `.pyz` name.

## What it does not do

- **It needs Python on the machine.** A `.pyz` is not an executable. Users run `python tool.pyz`, and the version must
  fit what you built it with.
- **Only pure-Python dependencies work.** Python's `zipimport` loads `.py` and `.pyc` files from an archive. Packages
  that ship compiled extensions (`.pyd` on Windows, `.so` on Linux) cannot be imported from inside it. That is from the
  Python documentation, and I did not test a package with an extension.
- **Data files need care.** Code that opens files next to itself with a normal path will not find them inside the
  archive. `importlib.resources` is the way to read them.
- **It is not a security boundary.** Anyone can unzip it and read the source.

![Pure-Python packages such as truststore work, because Python imports them from inside the archive. Packages with compiled parts, which are .pyd files on Windows and .so files on Linux, cannot be loaded from a zip, according to the Python documentation.](/images/python-zipapp-single-file-tool/works-and-does-not.svg)

*Picture 2: compiled parts cannot be imported from inside the file (from the Python documentation, not tested).*

## When it fits

For an internal tool with no compiled dependencies and a known Python, one file is much easier to share, version and
verify (a checksum of a single file) than a folder. A start script of one line next to it, such as `python tool.pyz`,
gives people a double-click launcher on Windows.

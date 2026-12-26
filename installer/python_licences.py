"""Writes the licences of Python and of all packages that the bridge program contains into one file."""
import importlib.metadata as md
import os
import re
import sys

BUILD_ONLY = {"pip", "setuptools", "wheel", "pyinstaller", "pyinstaller-hooks-contrib", "altgraph", "pefile", "pywin32-ctypes", "fonttools", "brotli"}

with open(sys.argv[1], "w", encoding="utf-8") as out:
    out.write("The bridge program contains Python %s and these packages.\n" % sys.version.split()[0])
    python = next((p for p in (os.path.join(sys.base_prefix, "LICENSE.txt"), os.path.join(os.path.dirname(os.__file__), "LICENSE.txt")) if os.path.isfile(p)), None)
    out.write("\n%s\nPython\n%s\n%s" % ("=" * 80, "=" * 80, open(python, encoding="utf-8").read() if python else "https://docs.python.org/3/license.html\n"))
    for package in sorted(md.distributions(), key=lambda d: d.metadata["Name"].lower()):
        name = package.metadata["Name"]
        if name.lower() in BUILD_ONLY:
            continue
        kind = package.metadata.get("License-Expression") or (package.metadata.get("License") or "").split("\n")[0]
        out.write("\n%s\n%s %s  %s\n%s\n" % ("=" * 80, name, package.version, kind, "=" * 80))
        for file in package.files or []:
            if re.search(r"(^|/)(LICEN[CS]E|COPYING|NOTICE)[^/]*$", str(file), re.I):
                out.write(open(file.locate(), encoding="utf-8", errors="replace").read() + "\n")

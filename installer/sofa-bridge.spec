# Turns the bridge and Syncplay into one program, so that nobody needs Python. Run by build.mjs, with PyInstaller.
import os
from PyInstaller.utils.hooks import collect_data_files, collect_submodules

project = os.path.join(SPECPATH, "..")
syncplay = os.path.join(project, "vendor", "syncplay")

a = Analysis(
    [os.path.join(project, "bridge", "sofa_bridge.py")],
    pathex=[syncplay, os.path.join(project, "bridge")],
    # What the program only looks for while it runs, PyInstaller can't see
    hiddenimports=["winjob", "certifi", "pem", "service_identity"] if os.name == "nt" else ["certifi", "pem", "service_identity"],
    datas=collect_data_files("certifi") + [(os.path.join(syncplay, "syncplay", "resources", "syncplayintf.lua"), "resources")],
    # Syncplay's own window, which we never open
    excludes=["PySide6", "PySide2", "PyQt5", "tkinter", "syncplay.ui.gui", "syncplay.ui.GuiConfiguration", "syncplay.vendor.Qt", "twisted.test", "twisted.trial"],
)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, exclude_binaries=True, name="sofa-bridge", console=True, upx=False)
COLLECT(exe, a.binaries, a.datas, name="bridge", upx=False)

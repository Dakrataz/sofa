"""Prints the film windows of a test as JSON. With "close <title start>" it closes one, like the X does. Windows only."""
import json, sys
import win32con, win32gui

found = []

def look(hwnd, _):
    title = win32gui.GetWindowText(hwnd)
    if win32gui.GetClassName(hwnd) == "mpv" and title.startswith(sys.argv[1]):
        if sys.argv[2:] == ["close"]:
            win32gui.PostMessage(hwnd, win32con.WM_CLOSE, 0, 0)
        found.append({"title": title, "rect": win32gui.GetWindowRect(hwnd), "minimized": bool(win32gui.IsIconic(hwnd)),
                      "front": win32gui.GetForegroundWindow() == hwnd})

win32gui.EnumWindows(look, None)
print(json.dumps(found))

"""Prints the film windows of a test as JSON. Windows only.

windows.py <title start>                 only look
windows.py <title start> close           closes them, like the X does
windows.py <title start> press M-174 B220    clicks there: from the left, middle or right (L, M, R) and from the top or
                                         bottom (T, B), in the sizes of the design. With "first" only in one window
windows.py <title start> keys H I RETURN     types
"""
import json, sys, time
import win32api, win32con, win32gui

found = []
what, args = (sys.argv[2], sys.argv[3:]) if len(sys.argv) > 2 else ("", [])

def press(hwnd):
    _, _, w, h = win32gui.GetClientRect(hwnd)
    scale = min(h / 720, w / 1000)
    x = {"L": 0, "M": w / 2, "R": w}[args[0][0]] + float(args[0][1:]) * scale
    y = {"T": float(args[1][1:]) * scale, "B": h - float(args[1][1:]) * scale}[args[1][0]]
    at = win32api.MAKELONG(int(x), int(y))
    for message, keys in ((win32con.WM_MOUSEMOVE, 0), (win32con.WM_MOUSEMOVE, 0), (win32con.WM_LBUTTONDOWN, win32con.MK_LBUTTON), (win32con.WM_LBUTTONUP, 0)):
        win32gui.PostMessage(hwnd, message, keys, at)
        time.sleep(0.03)

def keys(hwnd):
    for name in args:
        code = ord(name) if len(name) == 1 else getattr(win32con, "VK_" + name)
        # Without the second bit the arrows are those of the number block
        scan = win32api.MapVirtualKey(code, 0) << 16 | 1 | (1 << 24 if name in ("LEFT", "RIGHT", "UP", "DOWN") else 0)
        win32gui.PostMessage(hwnd, win32con.WM_KEYDOWN, code, scan)
        win32gui.PostMessage(hwnd, win32con.WM_KEYUP, code, scan | 0xC0000000)
        time.sleep(0.03)

def look(hwnd, _):
    title = win32gui.GetWindowText(hwnd)
    if win32gui.GetClassName(hwnd) == "mpv" and title.startswith(sys.argv[1]) and not (found and "first" in args):
        if what == "close":
            win32gui.PostMessage(hwnd, win32con.WM_CLOSE, 0, 0)
        if what in ("press", "keys"):
            globals()[what](hwnd)
        found.append({"title": title, "rect": win32gui.GetWindowRect(hwnd), "minimized": bool(win32gui.IsIconic(hwnd)),
                      "front": win32gui.GetForegroundWindow() == hwnd})

win32gui.EnumWindows(look, None)
print(json.dumps(found))

"""
The lock: what the server does not need is encrypted before it leaves this computer, and opened again at the friends.

A Syncplay server only has to know who sits in the same room, where the film is, whether it runs, and who is ready. It
passes the rest on without reading it. So the key comes from the name of the room, which only the friends know:

  room name -> scrypt -> 32 bytes: the key (ChaCha20-Poly1305)
                         16 bytes: the name of the room for the server

  "Hello"       the room gets its other name, and the real name of this person travels locked in the "features"
  "Set" file    name, length, size and whose file it is, locked. For the server every film is called "" and takes 0 seconds
  "Chat"        chat and signals, locked. A long one becomes several messages, because the server allows 150 letters

Every message is filled up to a fixed length, or the length would tell something about it. Chat also carries who wrote it
and a number that counts up, so that a server can't repeat old messages, or put them into somebody else's mouth.

It sits at one place, between Syncplay and the network: `sendMessage` and `handleMessages` of Syncplay's connection.
"""
import copy
import json
import os
import unicodedata

from cryptography.hazmat.primitives.ciphers.aead import ChaCha20Poly1305
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt

NAME, FILE, CHAT = 64, 512, 240     # bytes in one message, before it is locked. CHAT gives 143 letters
TEXT = 200                          # bytes of text in one chat message, the way JSON writes it

# The server counts letters, not bytes. So locked bytes are written with 32768 different ones, 15 bits in each: Chinese
# and Korean letters, which every program passes on as they are.
LETTERS = ((0x3400, 6592), (0x4E00, 20992), (0xAC00, 5184))


def letter(n):
    for start, count in LETTERS:
        if n < count:
            return chr(start + n)
        n -= count


def number(c):
    n, before = ord(c), 0
    for start, count in LETTERS:
        if start <= n < start + count:
            return before + n - start
        before += count
    raise ValueError("not one of ours")


def to_letters(data):
    bits, out = int.from_bytes(b"\x01" + data, "big"), []       # the 1 keeps zeros at the beginning
    while bits:
        out.append(letter(bits & 32767))
        bits >>= 15
    return "".join(out)


def from_letters(text):
    bits = 0
    for c in reversed(text):
        bits = bits << 15 | number(c)
    data = bits.to_bytes((bits.bit_length() + 7) // 8, "big")
    if data[:1] != b"\x01":
        raise ValueError("not one of ours")
    return data[1:]


def as_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8", "replace")


class Seal:
    def __init__(self, room):
        # Slow on purpose, a third of a second: somebody who tries out room names needs that long for each of them
        both = Scrypt(salt=b"sofa room v1", length=48, n=2 ** 17, r=8, p=1).derive(unicodedata.normalize("NFC", room).encode())
        self.id, self.box = both[32:].hex(), ChaCha20Poly1305(both[:32])

    def close(self, kind, value, size):
        data = as_json(value)
        data += b" " * (-len(data) % size)
        nonce = os.urandom(12)
        return to_letters(nonce + self.box.encrypt(nonce, data, kind.encode()))

    def open(self, kind, text):
        """What is in it, or None if it was not locked with this key, or changed on the way."""
        try:
            data = from_letters(text)
            return json.loads(self.box.decrypt(data[:12], data[12:], kind.encode()))
        except Exception:
            return None


def pieces(text):
    """Cuts a text so that each piece fits into one message."""
    out, piece = [], ""
    for c in text:
        if len(as_json(piece + c)) > TEXT:
            out.append(piece)
            piece = ""
        piece += c
    return out + [piece]


class Lock:
    def __init__(self, room, name):
        self.room, self.name = room, name
        self.seal = Seal(room)
        self.names = {}                 # name on the server -> real name
        self.sent, self.heard, self.begun = 0, {}, {}

    def install(self, client, protocol):
        send, handle = protocol.sendMessage, protocol.handleMessages
        self.names[client.getUsername()] = self.name

        def send_locked(connection, message):
            for m in self.close(message, client.getUsername()):
                send(connection, m)

        def handle_locked(connection, message):
            handle(connection, self.open(message))
        protocol.sendMessage, protocol.handleMessages = send_locked, handle_locked

    # --- to the server ------------------------------------------------------
    def close(self, message, me):
        if "Chat" in message:
            parts = pieces(message["Chat"])
            for i, part in enumerate(parts, 1):
                self.sent += 1
                yield {"Chat": self.seal.close("chat", [base(me), self.sent, i, len(parts), part], CHAT)}
            return
        m = copy.deepcopy(message)
        if "Hello" in m:
            m["Hello"]["room"] = {"name": self.seal.id}
            m["Hello"]["features"]["sofa"] = self.seal.close("name", self.name, NAME)
        if m.get("Set", {}).get("file"):
            # The name goes along: when two friends come at the same moment, this arrives before anything else about them
            file = self.seal.close("file", {**m["Set"]["file"], "by": self.name}, FILE)
            m["Set"]["file"] = {"name": "", "duration": 0, "size": 0, "sofa": file}
        yield m

    # --- from the server ----------------------------------------------------
    def open(self, m):
        if "room" in m.get("Hello", {}):
            m["Hello"]["room"]["name"] = self.room
            self.names[m["Hello"]["username"]] = self.name      # maybe with a "_" now
        users = m.get("Set", {}).get("user", {})
        for name, user in list(users.items()):
            # Some servers also tell about other rooms. Who does not have our key is not here
            if user.get("room", {}).get("name") != self.seal.id:
                del users[name]
                continue
            user["room"]["name"] = self.room
            self.learn_name(name, (user.get("event") or {}).get("features"))
            if "file" in user:
                user["file"] = self.open_file(name, user["file"])
                if not user["file"]:
                    del user["file"]
        if m.get("List"):
            mine = m["List"].get(self.seal.id, {})
            for name, user in mine.items():
                self.learn_name(name, user.get("features"))
                user["file"] = self.open_file(name, user.get("file")) or {}
            m["List"] = {self.room: mine}
        if "Chat" in m:
            text = self.open_chat(m["Chat"])
            if text is None:
                del m["Chat"]
            else:
                m["Chat"]["message"] = text
        return m

    def learn_name(self, name, features):
        real = self.seal.open("name", (features or {}).get("sofa"))
        if isinstance(real, str):
            self.names[name] = real

    def open_file(self, name, file):
        opened = self.seal.open("file", (file or {}).get("sofa"))
        if opened:
            self.names[name] = opened.pop("by")
        return opened

    def open_chat(self, chat):
        """The whole text, or None: not from this room, not from this person, heard before, or not complete yet."""
        opened = self.seal.open("chat", chat["message"])
        if not opened:
            return None
        sender, n, part, parts, text = opened
        last = self.heard.get(sender, 0)
        if sender != base(chat["username"]) or n <= last:
            return None
        self.heard[sender] = n
        begun = self.begun.pop(sender, None)
        if part > 1:
            if begun is None or n != last + 1:
                return None                 # the beginning came before we did, or got lost
            text = begun + text
        if part == parts:
            return text
        self.begun[sender] = text


def base(name):
    """Somebody who comes back while the server still has them gets a "_" behind their name."""
    return name.rstrip("_")

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
keygen_template.py -- 卡密算法复现模板

把目标程序里的校验逻辑对号入座：选对应的算法段，改成目标的字母表/密钥/字段布局。

包含:
    - CRC16（CCITT-FALSE / Modbus / XMODEM）
    - Luhn 校验
    - 加权和 / 模 N 校验位
    - Crockford Base32（自定义字母表）编码解码
    - XOR 流 / RC4
    - HMAC-SHA256 签名
    - AES-CBC（需要 pycryptodome，可选）
    - Windows 硬件指纹采集 + 机器码生成
    - 卡密编解码示例（分段显示）

用法:
    python keygen_template.py --demo
    python keygen_template.py --machine
"""

from __future__ import annotations

import hashlib
import hmac
import os
import struct
import subprocess
import sys
import uuid
from datetime import date, datetime

# ===========================================================================
# 1. 校验和
# ===========================================================================

def crc16_ccitt_false(data: bytes, init: int = 0xFFFF, poly: int = 0x1021) -> int:
    crc = init
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ poly) & 0xFFFF if (crc & 0x8000) else (crc << 1) & 0xFFFF
    return crc


def crc16_modbus(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if (crc & 1) else crc >> 1
    return crc & 0xFFFF


def crc16_xmodem(data: bytes) -> int:
    crc = 0
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) & 0xFFFF if (crc & 0x8000) else (crc << 1) & 0xFFFF
    return crc


def luhn_digit(payload_digits: str) -> str:
    """给数字串算 Luhn 校验位。"""
    total = 0
    for i, ch in enumerate(reversed(payload_digits)):
        d = int(ch)
        if i % 2 == 0:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return str((10 - total % 10) % 10)


def luhn_check(full: str) -> bool:
    if not full.isdigit() or len(full) < 2:
        return False
    return luhn_digit(full[:-1]) == full[-1]


def weighted_checksum(data: str, mod: int = 36, weights=(3, 1)) -> int:
    total = 0
    for i, ch in enumerate(data):
        v = int(ch, 36) if ch.isalnum() else 0
        total += v * weights[i % len(weights)]
    return total % mod


# ===========================================================================
# 2. 自定义 Base32
# ===========================================================================

CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"      # 去 I L O U
NO_CONFUSE = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"     # 去 0 1 I O
STANDARD_B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"


def b32_encode(data: bytes, alphabet: str = CROCKFORD) -> str:
    if len(alphabet) != 32:
        raise ValueError("alphabet must be 32 chars")
    bits = 0
    value = 0
    out = []
    for b in data:
        value = (value << 8) | b
        bits += 8
        while bits >= 5:
            bits -= 5
            out.append(alphabet[(value >> bits) & 0x1F])
    if bits:
        out.append(alphabet[(value << (5 - bits)) & 0x1F])
    return "".join(out)


def b32_decode(text: str, alphabet: str = CROCKFORD) -> bytes:
    index = {c: i for i, c in enumerate(alphabet)}
    bits = 0
    value = 0
    out = bytearray()
    for ch in text.upper():
        if ch not in index:
            continue
        value = (value << 5) | index[ch]
        bits += 5
        if bits >= 8:
            bits -= 8
            out.append((value >> bits) & 0xFF)
    return bytes(out)


# ===========================================================================
# 3. 加密 / 签名
# ===========================================================================

def xor_stream(data: bytes, key: bytes) -> bytes:
    return bytes(b ^ key[i % len(key)] for i, b in enumerate(data))


def rc4(data: bytes, key: bytes) -> bytes:
    s = list(range(256))
    j = 0
    for i in range(256):
        j = (j + s[i] + key[i % len(key)]) & 0xFF
        s[i], s[j] = s[j], s[i]
    out = bytearray()
    i = j = 0
    for b in data:
        i = (i + 1) & 0xFF
        j = (j + s[i]) & 0xFF
        s[i], s[j] = s[j], s[i]
        out.append(b ^ s[(s[i] + s[j]) & 0xFF])
    return bytes(out)


def sign_hmac(data: bytes, key: bytes) -> str:
    return hmac.new(key, data, hashlib.sha256).hexdigest()


HAS_AES = False
try:
    from Crypto.Cipher import AES
    from Crypto.Util.Padding import pad as _aes_pad, unpad as _aes_unpad
    HAS_AES = True
except Exception:
    pass


def aes_cbc_encrypt(data: bytes, key: bytes, iv: bytes) -> bytes:
    if not HAS_AES:
        raise RuntimeError("需要 pycryptodome: pip install pycryptodome")
    return AES.new(key, AES.MODE_CBC, iv).encrypt(_aes_pad(data, 16))


def aes_cbc_decrypt(data: bytes, key: bytes, iv: bytes) -> bytes:
    if not HAS_AES:
        raise RuntimeError("需要 pycryptodome: pip install pycryptodome")
    return _aes_unpad(AES.new(key, AES.MODE_CBC, iv).decrypt(data), 16)


# ===========================================================================
# 4. 卡密编解码示例
# ===========================================================================

def group(s: str, size: int = 4, sep: str = "-") -> str:
    return sep.join(s[i:i + size] for i in range(0, len(s), size))


def encode_card(serial: int, expire: date, product: int = 1,
                alphabet: str = CROCKFORD, group_size: int = 4) -> str:
    """
    格式:
        serial(u32) + product(u8) + expire(yyyymmdd u32)
        -> b32 -> 末尾追加 CRC16 的 b32(4字符)
    """
    payload = struct.pack(">IBI", serial & 0xFFFFFFFF, product & 0xFF,
                          int(expire.strftime("%Y%m%d")))
    body = b32_encode(payload, alphabet)
    check = b32_encode(struct.pack(">H", crc16_ccitt_false(payload)), alphabet)[:4]
    return group(body + check, group_size)


def decode_card(card: str, alphabet: str = CROCKFORD) -> dict:
    raw = card.replace("-", "").replace(" ", "").upper()
    body, check = raw[:-4], raw[-4:]
    data = b32_decode(body, alphabet)
    if len(data) < 9:
        raise ValueError("卡密长度不对")
    serial, product, expire_int = struct.unpack(">IBI", data[:9])
    if b32_encode(struct.pack(">H", crc16_ccitt_false(data[:9])), alphabet)[:4] != check:
        raise ValueError("校验位不匹配")
    return {
        "serial": serial,
        "product": product,
        "expire": datetime.strptime(str(expire_int), "%Y%m%d").date().isoformat(),
    }


# ===========================================================================
# 5. Windows 硬件指纹
# ===========================================================================

def _run(cmd, timeout: int = 8) -> str:
    try:
        r = subprocess.run(cmd, capture_output=True, text=True,
                           timeout=timeout, errors="ignore",
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return (r.stdout or "").strip()
    except Exception:
        return ""


def _cim(cls: str, prop: str) -> str:
    ps = (
        "$ErrorActionPreference='SilentlyContinue';"
        f"$x = Get-CimInstance {cls} -ErrorAction SilentlyContinue | Select-Object -First 1;"
        f"if ($x) {{ $x.{prop} }}"
    )
    return _run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps])


def _wmic_value(alias: str, field: str) -> str:
    out = _run(["wmic", alias, "get", field, "/value"])
    for line in out.splitlines():
        line = line.strip()
        if "=" in line:
            k, v = line.split("=", 1)
            if k.strip().lower() == field.lower():
                return v.strip()
    return ""


def collect_fingerprint() -> dict:
    fp = {}
    fp["cpu"] = _cim("Win32_Processor", "ProcessorId") or _wmic_value("cpu", "ProcessorId")
    fp["baseboard"] = _cim("Win32_BaseBoard", "SerialNumber") or _wmic_value("baseboard", "SerialNumber")
    fp["disk"] = _cim("Win32_DiskDrive", "SerialNumber") or _wmic_value("diskdrive", "SerialNumber")
    fp["uuid"] = _cim("Win32_ComputerSystemProduct", "UUID") or _wmic_value("csproduct", "UUID")

    # MachineGuid
    try:
        import winreg
        key = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                             r"SOFTWARE\Microsoft\Cryptography")
        fp["machine_guid"] = winreg.QueryValueEx(key, "MachineGuid")[0]
        winreg.CloseKey(key)
    except Exception:
        fp["machine_guid"] = ""

    # MAC（uuid.getnode 拿的是本机某个网卡）
    node = uuid.getnode()
    fp["mac"] = ":".join(f"{(node >> (8 * i)) & 0xFF:02X}" for i in range(5, -1, -1))
    return fp


def machine_code(fp: dict | None = None) -> str:
    fp = fp or collect_fingerprint()
    parts = [str(fp.get(k) or "").strip().upper() for k in
             ("cpu", "baseboard", "disk", "uuid", "machine_guid", "mac")]
    raw = "|".join(parts).encode("utf-8", errors="ignore")
    return hashlib.sha256(raw).hexdigest()[:16].upper()


# ===========================================================================
# 6. 演示
# ===========================================================================

def demo() -> None:
    print("=" * 66)
    print("CRC16")
    data = b"ABCD-1234"
    print(f"  CCITT-FALSE : 0x{crc16_ccitt_false(data):04X}")
    print(f"  Modbus      : 0x{crc16_modbus(data):04X}")
    print(f"  XMODEM      : 0x{crc16_xmodem(data):04X}")

    print("-" * 66)
    print("Luhn")
    print(f"  1234 -> 校验位 {luhn_digit('1234')}  完整 1234{luhn_digit('1234')} "
          f"验证 {luhn_check('1234' + luhn_digit('1234'))}")

    print("-" * 66)
    print("Base32 (Crockford)")
    raw = struct.pack(">IBI", 12345, 1, 20301231)
    enc = b32_encode(raw)
    print(f"  {raw.hex()} -> {enc}")
    print(f"  decode 回来: {b32_decode(enc).hex()}")

    print("-" * 66)
    print("卡密示例")
    card = encode_card(serial=888888, expire=date(2035, 12, 31), product=2)
    print(f"  生成: {card}")
    print(f"  解析: {decode_card(card)}")

    print("-" * 66)
    print("RC4 / XOR / HMAC")
    key = b"VENDOR_SECRET_2024"
    msg = b'{"card_key":"TEST-0001","machine":"ABC"}'
    print(f"  XOR : {xor_stream(msg, key).hex()[:48]}...")
    print(f"  RC4 : {rc4(msg, key).hex()[:48]}...")
    print(f"  HMAC: {sign_hmac(msg, key)[:48]}...")

    print("-" * 66)
    print("AES-CBC")
    if HAS_AES:
        k = hashlib.sha256(b"my-key").digest()
        iv = os.urandom(16)
        ct = aes_cbc_encrypt(b"hello license", k, iv)
        print(f"  enc: {ct.hex()}")
        print(f"  dec: {aes_cbc_decrypt(ct, k, iv)}")
    else:
        print("  未安装 pycryptodome，跳过（pip install pycryptodome）")
    print("=" * 66)


def main() -> int:
    if "--machine" in sys.argv:
        fp = collect_fingerprint()
        for k, v in fp.items():
            print(f"{k:14s}: {v}")
        print("-" * 40)
        print(f"{'machine_code':14s}: {machine_code(fp)}")
        return 0
    demo()
    return 0


if __name__ == "__main__":
    sys.exit(main())

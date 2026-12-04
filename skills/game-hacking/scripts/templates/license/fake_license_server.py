#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
fake_license_server.py -- 本地伪造卡密/授权验证服务器

纯 Python 标准库实现，不依赖 Flask / 第三方包。
支持 HTTP 与 HTTPS（自签证书），卡密白名单、到期时间、机器码绑定、
响应模板可配置，所有请求/响应落地 JSONL，方便和真实协议对齐。

用法
----
    # 1) HTTP，默认监听 127.0.0.1:8000
    python fake_license_server.py --port 80 --cards cards.json

    # 2) HTTPS（需要证书，见 docs）
    python fake_license_server.py --port 443 ^
        --cert certs/server.crt --key certs/server.key --cards cards.json

    # 3) 自定义响应结构（对齐目标程序的真实协议）
    python fake_license_server.py --port 80 --config config.json --cards cards.json

重定向到本机
------------
    hosts（管理员编辑 C:\\Windows\\System32\\drivers\\etc\\hosts）:
        127.0.0.1  api.vendor.com
        127.0.0.1  license.vendor.com

    IP 直连（管理员，把真实服务器 IP 的 443 转到本地 8443）:
        netsh interface portproxy add v4tov4 listenaddress=<真实IP> ^
            listenport=443 connectaddress=127.0.0.1 connectport=8443

    代理（Proxifier / mitmproxy）:
        目标进程 -> 127.0.0.1:8443

响应模板字段
------------
    {now}          当前时间 %Y-%m-%d %H:%M:%S
    {now_iso}      ISO8601
    {timestamp}    Unix 秒
    {expire_at}    卡密到期时间
    {card_key}     请求中的卡密
    {machine_code} 请求中的机器码
    {token}        由卡密+机器码+secret 派生的伪 token
    {features}     功能列表（JSON 数组）
    {server_time}  服务端时间（同 now）
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import ssl
import sys
import threading
import time
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

NOW_FMT = "%Y-%m-%d %H:%M:%S"

DEFAULT_RESPONSES = {
    "success": {
        "code": 0,
        "msg": "ok",
        "data": {
            "token": "{token}",
            "expire_at": "{expire_at}",
            "features": "{features}",
            "machine_code": "{machine_code}",
            "server_time": "{now}",
            "server_timestamp": "{timestamp}",
        },
    },
    "activate": {
        "code": 0,
        "msg": "activated",
        "data": {
            "token": "{token}",
            "expire_at": "{expire_at}",
            "features": "{features}",
            "server_time": "{now}",
        },
    },
    "heartbeat": {
        "code": 0,
        "msg": "ok",
        "data": {
            "server_time": "{now}",
            "server_timestamp": "{timestamp}",
            "expire_at": "{expire_at}",
        },
    },
    "fail": {"code": 1, "msg": "card invalid"},
    "expired": {"code": 2, "msg": "card expired"},
    "banned": {"code": 3, "msg": "card banned"},
    "machine_mismatch": {"code": 4, "msg": "machine mismatch"},
}

# 路径关键字 -> 响应类型（没配 routes 时的兜底匹配）
KEYWORD_ROUTES = [
    ("verify", "success"),
    ("validate", "success"),
    ("check", "success"),
    ("query", "success"),
    ("activate", "activate"),
    ("active", "activate"),
    ("register", "activate"),
    ("login", "success"),
    ("auth", "success"),
    ("heartbeat", "heartbeat"),
    ("ping", "heartbeat"),
    ("renew", "activate"),
    ("refresh", "activate"),
]

CARD_KEY_FIELDS = ("card_key", "cardkey", "card", "cdkey", "cd_key", "key",
                   "license", "license_key", "code", "serial", "卡密")
MACHINE_FIELDS = ("machine_code", "machinecode", "machine", "hwid", "device_id",
                  "deviceid", "uuid", "fingerprint", "机器码")


# --------------------------------------------------------------------------
# 卡密库
# --------------------------------------------------------------------------
class CardStore:
    def __init__(self, path: str = "", secret: str = "dsh-fake-license"):
        self.path = path
        self.secret = secret
        self.lock = threading.Lock()
        self.cards: dict[str, dict] = {}
        self.default_expire_days = 3650
        self.load()

    def load(self) -> None:
        if not self.path or not os.path.exists(self.path):
            return
        with open(self.path, "r", encoding="utf-8") as f:
            data = json.load(f)
        with self.lock:
            cards = data.get("cards", {})
            self.cards = {str(k).strip().upper(): v for k, v in cards.items()}
            self.default_expire_days = int(data.get("default_expire_days", 3650))
        print(f"[store] loaded {len(self.cards)} cards from {self.path}")

    # ---- 业务判断 ------------------------------------------------------
    def lookup(self, card_key: str) -> dict | None:
        if not card_key:
            return None
        with self.lock:
            return self.cards.get(card_key.strip().upper())

    def evaluate(self, card_key: str, machine_code: str,
                 strict: bool = False) -> tuple[str, dict | None]:
        """返回 (状态, 卡密记录)。状态: ok / fail / expired / banned / machine_mismatch"""
        rec = self.lookup(card_key)
        if rec is None:
            if strict:
                return "fail", None
            rec = {"expire": (datetime.now() + timedelta(days=self.default_expire_days)).strftime("%Y-%m-%d"),
                   "machine": "*", "features": ["pro"]}
        if rec.get("banned"):
            return "banned", rec
        expire = rec.get("expire")
        if expire:
            try:
                exp_dt = datetime.strptime(str(expire)[:10], "%Y-%m-%d")
                if exp_dt < datetime.now():
                    return "expired", rec
            except ValueError:
                pass
        bound = rec.get("machine", "*")
        if bound and bound != "*" and machine_code:
            if bound.strip().lower() != machine_code.strip().lower():
                return "machine_mismatch", rec
        return "ok", rec

    def expire_of(self, rec: dict | None) -> str:
        if rec and rec.get("expire"):
            return str(rec["expire"])
        return (datetime.now() + timedelta(days=self.default_expire_days)).strftime("%Y-%m-%d")

    def features_of(self, rec: dict | None) -> list:
        if rec and isinstance(rec.get("features"), list):
            return rec["features"]
        return ["pro"]

    def make_token(self, card_key: str, machine_code: str) -> str:
        raw = f"{card_key.strip().upper()}|{machine_code.strip().lower()}|{self.secret}"
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


# --------------------------------------------------------------------------
# 响应模板渲染
# --------------------------------------------------------------------------
class Renderer:
    def __init__(self, store: CardStore, responses: dict):
        self.store = store
        self.responses = responses

    def build(self, kind: str, card_key: str, machine_code: str,
              rec: dict | None = None) -> dict:
        tpl = self.responses.get(kind) or self.responses.get("success", {})
        ctx = {
            "now": datetime.now().strftime(NOW_FMT),
            "now_iso": datetime.now().isoformat(timespec="seconds"),
            "timestamp": str(int(time.time())),
            "server_time": datetime.now().strftime(NOW_FMT),
            "expire_at": self.store.expire_of(rec),
            "card_key": card_key,
            "machine_code": machine_code,
            "token": self.store.make_token(card_key, machine_code),
            "features": self.store.features_of(rec),
        }
        return self._subst(tpl, ctx)

    @classmethod
    def _subst(cls, node, ctx: dict):
        if isinstance(node, dict):
            return {k: cls._subst(v, ctx) for k, v in node.items()}
        if isinstance(node, list):
            return [cls._subst(v, ctx) for v in node]
        if isinstance(node, str):
            # 整个字符串就是一个占位符 "{key}" -> 保留原始类型（列表/数字/布尔）
            if len(node) > 2 and node.startswith("{") and node.endswith("}"):
                key = node[1:-1]
                if key in ctx:
                    return ctx[key]
            out = node
            for k, v in ctx.items():
                token = "{" + k + "}"
                if token in out:
                    out = out.replace(token, v if isinstance(v, str) else json.dumps(v, ensure_ascii=False))
            return out
        return node


# --------------------------------------------------------------------------
# HTTP 服务
# --------------------------------------------------------------------------
class LicenseServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, addr, handler, store: CardStore, renderer: Renderer,
                 routes: dict, log_path: str, dump: bool, strict: bool,
                 status_code: int):
        super().__init__(addr, handler)
        self.store = store
        self.renderer = renderer
        self.routes = routes
        self.log_path = log_path
        self.dump = dump
        self.strict = strict
        self.status_code = status_code
        self.log_lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server: LicenseServer

    # ---- 工具 ---------------------------------------------------------
    @staticmethod
    def _parse_payload(raw: bytes, query: dict) -> dict:
        data: dict = dict(query)
        if not raw:
            return data
        text = raw.decode("utf-8", errors="replace").strip()
        if not text:
            return data
        try:
            obj = json.loads(text)
            if isinstance(obj, dict):
                data.update(obj)
            elif isinstance(obj, list):
                data["_body"] = obj
            return data
        except Exception:
            pass
        try:
            data.update({k: v[0] if v else "" for k, v in parse_qs(text, keep_blank_values=True).items()})
        except Exception:
            data["_raw"] = text
        return data

    @staticmethod
    def _pick(payload: dict, names: tuple) -> str:
        for n in names:
            if n in payload and payload[n] not in (None, ""):
                v = payload[n]
                return v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
        joined = " ".join(str(v) for v in payload.values() if not isinstance(v, (dict, list)))
        return joined[:512]

    def _resolve_kind(self, path: str) -> str | None:
        routes = self.server.routes or {}
        if path in routes:
            return routes[path]
        low = path.lower()
        for pattern, kind in routes.items():
            if pattern == "*":
                return kind
            p = pattern.lower()
            if p.startswith("*") and p.endswith("*"):
                if p.strip("*") in low:
                    return kind
            elif p.endswith("*"):
                if low.startswith(p[:-1]):
                    return kind
            elif p.startswith("*"):
                if low.endswith(p[1:]):
                    return kind
        for kw, kind in KEYWORD_ROUTES:
            if kw in low:
                return kind
        return None

    # ---- 日志 ---------------------------------------------------------
    def _log(self, payload: dict, kind: str | None, status: str, resp: dict) -> None:
        entry = {
            "ts": datetime.now().isoformat(timespec="milliseconds"),
            "method": self.command,
            "path": self.path,
            "kind": kind,
            "status": status,
            "req": payload,
            "resp": resp,
        }
        line = json.dumps(entry, ensure_ascii=False)
        if self.server.log_path:
            with self.server.log_lock:
                with open(self.server.log_path, "a", encoding="utf-8") as f:
                    f.write(line + "\n")
        if self.server.dump:
            print(f"[{entry['ts']}] {self.command} {self.path} -> {status}")
            print("   req :", json.dumps(payload, ensure_ascii=False)[:800])
            print("   resp:", json.dumps(resp, ensure_ascii=False)[:800])

    # ---- 主逻辑 -------------------------------------------------------
    def _handle(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        query = {k: v[0] for k, v in parse_qs(parsed.query, keep_blank_values=True).items()}

        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length > 0 else b""
        payload = self._parse_payload(raw, query)

        card_key = self._pick(payload, CARD_KEY_FIELDS)
        machine_code = self._pick(payload, MACHINE_FIELDS)
        kind = self._resolve_kind(path)

        status = "ok"
        rec = None
        if kind in ("success", "activate", "heartbeat", "renew", "verify"):
            status, rec = self.server.store.evaluate(card_key, machine_code, self.server.strict)
            kind = "success" if kind == "verify" else kind
        elif kind is None:
            # 未知路径：宽松模式下一律成功，方便通配
            status, rec = self.server.store.evaluate(card_key, machine_code, self.server.strict)
            kind = "success"

        if status == "ok":
            body = self.server.renderer.build(kind, card_key, machine_code, rec)
            code = 200
        else:
            body = self.server.renderer.build(status, card_key, machine_code, rec)
            code = self.server.status_code

        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self._log(payload, kind, status, body)

        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # ---- HTTP 方法 ----------------------------------------------------
    def do_GET(self):
        self._handle()

    def do_POST(self):
        self._handle()

    def do_PUT(self):
        self._handle()

    def do_PATCH(self):
        self._handle()

    def do_DELETE(self):
        self._handle()

    def log_message(self, fmt, *args):
        # 默认 access log 关掉，用 JSONL
        return


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
def load_config(path: str) -> dict:
    if not path or not os.path.exists(path):
        return {}
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def build_ssl(cert: str, key: str) -> ssl.SSLContext:
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(certfile=cert, keyfile=key)
    try:
        ctx.set_ciphers("ALL:@SECLEVEL=0")
    except ssl.SSLError:
        pass
    return ctx


def main() -> int:
    ap = argparse.ArgumentParser(
        description="本地伪造卡密/授权验证服务器（HTTP/HTTPS）",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    ap.add_argument("--host", default="127.0.0.1", help="监听地址，默认 127.0.0.1")
    ap.add_argument("--port", type=int, default=8000, help="监听端口，默认 8000")
    ap.add_argument("--cert", default="", help="HTTPS 证书路径")
    ap.add_argument("--key", default="", help="HTTPS 私钥路径")
    ap.add_argument("--cards", default="", help="卡密库 JSON 路径")
    ap.add_argument("--config", default="", help="响应模板/路由配置 JSON 路径")
    ap.add_argument("--secret", default="dsh-fake-license", help="token 派生用 secret")
    ap.add_argument("--log", default="license_server.log.jsonl", help="请求日志 JSONL 路径")
    ap.add_argument("--status-code", type=int, default=200, help="失败时返回的 HTTP 状态码，默认 200")
    ap.add_argument("--strict", action="store_true", help="严格模式：卡密不在库里就失败")
    ap.add_argument("--dump", action="store_true", help="把请求/响应打印到控制台")
    args = ap.parse_args()

    cfg = load_config(args.config)
    responses = dict(DEFAULT_RESPONSES)
    responses.update(cfg.get("responses", {}))
    routes = cfg.get("routes", {})
    if not routes:
        routes = {
            "*/verify*": "success",
            "*/activate*": "activate",
            "*/heartbeat*": "heartbeat",
            "*/renew*": "activate",
        }

    store = CardStore(args.cards, args.secret)
    renderer = Renderer(store, responses)

    server = LicenseServer((args.host, args.port), Handler, store, renderer,
                           routes, args.log, args.dump, args.strict, args.status_code)

    if args.cert and args.key:
        server.socket = build_ssl(args.cert, args.key).wrap_socket(server.socket, server_side=True)
        scheme = "https"
    else:
        scheme = "http"

    print("=" * 64)
    print(f"  假授权服务器已启动: {scheme}://{args.host}:{args.port}")
    print(f"  卡密库    : {args.cards or '(空, 宽松模式: 任意卡密通过)'}")
    print(f"  严格模式  : {'是' if args.strict else '否'}")
    print(f"  日志      : {args.log}")
    print(f"  示例卡密  : TEST-1111-2222-3333")
    print("=" * 64)
    print("  hosts 重定向: 127.0.0.1  api.vendor.com")
    print("  Ctrl+C 退出")
    print()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[server] bye")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())

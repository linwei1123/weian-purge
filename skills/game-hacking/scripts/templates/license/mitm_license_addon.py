#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
mitm_license_addon.py -- mitmproxy 授权响应改写插件

作用：拦截经过 mitmproxy 的授权/卡密相关请求，把响应改成「成功」，
     并把完整请求/响应落盘，方便还原真实协议。

用法
----
    # 1) 起代理
    mitmproxy -s mitm_license_addon.py -p 8080
    # 或带 Web 界面
    mitmweb -s mitm_license_addon.py -p 8080

    # 2) 让目标进程走代理
    Proxifier 里加规则: target.exe -> 127.0.0.1:8080

    # 3) 自定义规则
    set LICENSE_RULES=license_rules.json

规则文件格式
------------
{
  "hosts": ["api.vendor.com"],              # 空数组 = 所有 host
  "paths": ["/license", "/verify"],          # 子串匹配，空数组 = 所有路径
  "patch": {"code": 0, "status": 0, "success": true, "msg": "ok"},
  "add": {"data": {"expire_at": "2035-01-01 00:00:00"}},
  "status_code": 200,
  "log": "mitm_license.log.jsonl"
}
"""

from __future__ import annotations

import json
import os
import time
import traceback
from datetime import datetime

from mitmproxy import ctx, http

DEFAULT_RULES = {
    "hosts": [],
    "paths": [
        "/license", "/licence", "/verify", "/activate", "/activation",
        "/auth", "/card", "/cdkey", "/heartbeat", "/renew", "/login",
        "/register", "/device", "/machine",
    ],
    "patch": {
        "code": 0,
        "status": 0,
        "success": True,
        "ok": True,
        "msg": "ok",
        "message": "ok",
        "valid": True,
        "result": True,
        "error": None,
        "errno": 0,
    },
    "add": {},
    "status_code": 200,
    "log": "mitm_license.log.jsonl",
    "enabled": True,
}


def deep_merge_patch(node, patch_map):
    """递归：把 node 里 key 命中 patch_map 的标量值改成目标值。"""
    if isinstance(node, dict):
        for k, v in list(node.items()):
            low = str(k).lower()
            if low in patch_map and not isinstance(v, (dict, list)):
                node[k] = patch_map[low]
            else:
                deep_merge_patch(v, patch_map)
    elif isinstance(node, list):
        for item in node:
            deep_merge_patch(item, patch_map)
    return node


def deep_add(node, add_map):
    """递归：把 add_map 的字段合并进 node（仅 dict）。"""
    if not isinstance(node, dict):
        return node
    for k, v in add_map.items():
        if isinstance(v, dict) and isinstance(node.get(k), dict):
            deep_add(node[k], v)
        else:
            node[k] = v
    return node


class LicenseAddon:
    def __init__(self):
        self.rules = dict(DEFAULT_RULES)
        self.log_path = DEFAULT_RULES["log"]

    def load(self, loader):
        path = os.environ.get("LICENSE_RULES", "")
        if path and os.path.exists(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                self.rules.update(loaded)
                self.log_path = self.rules.get("log", self.log_path)
                ctx.log.info(f"[license] rules loaded from {path}")
            except Exception as e:
                ctx.log.error(f"[license] rules load failed: {e}")

    # ---- 匹配 ----------------------------------------------------------
    def _match(self, flow: http.HTTPFlow) -> bool:
        if not self.rules.get("enabled", True):
            return False
        hosts = [h.lower() for h in self.rules.get("hosts", [])]
        if hosts and not any(h in flow.request.pretty_host.lower() for h in hosts):
            return False
        paths = [p.lower() for p in self.rules.get("paths", [])]
        if paths:
            p = flow.request.path.lower()
            return any(x in p for x in paths)
        return True

    # ---- 日志 ----------------------------------------------------------
    def _log(self, direction: str, flow: http.HTTPFlow, body: str = ""):
        entry = {
            "ts": datetime.now().isoformat(timespec="milliseconds"),
            "direction": direction,
            "host": flow.request.pretty_host,
            "method": flow.request.method,
            "url": flow.request.pretty_url,
            "status": flow.response.status_code if flow.response else None,
            "body": body[:4000],
        }
        try:
            with open(self.log_path, "a", encoding="utf-8") as f:
                f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except Exception:
            pass

    # ---- hooks ---------------------------------------------------------
    def request(self, flow: http.HTTPFlow):
        if self._match(flow):
            body = ""
            try:
                body = flow.request.get_text(strict=False) or ""
            except Exception:
                body = "<binary>"
            self._log("request", flow, body)
            ctx.log.info(f"[license] >> {flow.request.method} {flow.request.pretty_url}")
            if body:
                ctx.log.info(f"           req body: {body[:500]}")

    def response(self, flow: http.HTTPFlow):
        if not self._match(flow):
            return
        try:
            original = ""
            try:
                original = flow.response.get_text(strict=False) or ""
            except Exception:
                original = "<binary>"

            self._log("response-original", flow, original)

            patch_map = {k.lower(): v for k, v in self.rules.get("patch", {}).items()}
            add_map = self.rules.get("add", {}) or {}

            parsed = None
            try:
                parsed = json.loads(original)
            except Exception:
                parsed = None

            if isinstance(parsed, (dict, list)):
                deep_merge_patch(parsed, patch_map)
                if isinstance(parsed, dict):
                    deep_add(parsed, add_map)
                new_text = json.dumps(parsed, ensure_ascii=False)
            else:
                # 非 JSON：按规则直接替换
                template = self.rules.get("plain_response")
                if isinstance(template, (dict, list)):
                    new_text = json.dumps(template, ensure_ascii=False)
                elif isinstance(template, str):
                    new_text = template
                else:
                    new_text = json.dumps({"code": 0, "msg": "ok"}, ensure_ascii=False)

            flow.response.set_text(new_text)
            flow.response.status_code = int(self.rules.get("status_code", 200))
            # 去掉压缩/长度头，避免客户端解析失败
            for h in ("Content-Encoding", "Content-Length", "Transfer-Encoding"):
                if h in flow.response.headers:
                    del flow.response.headers[h]

            ctx.log.info(f"[license] << {flow.response.status_code} rewritten {len(new_text)} bytes")
            self._log("response-rewritten", flow, new_text)
        except Exception:
            ctx.log.error("[license] rewrite failed:\n" + traceback.format_exc())


addons = [LicenseAddon()]

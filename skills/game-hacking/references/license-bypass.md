# 软件授权 / 卡密逆向与本地验证伪造

> 适用范围：游戏客户端授权、软件卡密、激活码、在线验证、离线授权文件
> 配套模板：`scripts/templates/license/` 下的假服务器、mitmproxy 插件、Frida hook、keygen 模板
> 原则：**服务端能给你的，假服务器也能给；服务端用私钥签的，只能从客户端下手。**

---

## 一、先分型，再动手

| 类型 | 特征 | 首选路线 | 难度 |
|---|---|---|---|
| A. 纯本地算法 | 断网可用，输入卡密立刻出结果 | 逆算法 → keygen，或 patch | ★★ |
| B. 在线校验·无签名 | 有 HTTP(S) 请求，响应是可读 JSON | **本地假服务器（最快）** | ★ |
| C. 在线校验·响应签名 | 响应带 `sign`/`signature`，客户端验签 | patch 验签点 / 换公钥 / 还原 HMAC 密钥 | ★★★ |
| D. 硬件绑定授权文件 | 采集机器码，兑换/下载加密授权文件 | 伪造机器码采集或伪造授权文件 | ★★★ |
| E. 强保护 + 完整性校验 | VMProtect/Themida + 联网 + 自校验 | 脱壳/内存 patch + 假服务器组合 | ★★★★★ |

**十分钟判断法：**

1. 断网启动一次 → 能用走 A，不能用走 B/C/E。
2. 输入卡密开抓包 → 没请求走 A，有请求走 B/C。
3. 看响应体 → 明文 JSON 走 B；带 `sign` 走 C。
4. 程序目录/`%APPDATA%` 有 `.lic`/`.dat` → 走 D。

---

## 二、侦察

### 联网行为

| 工具 | 用途 |
|---|---|
| mitmproxy / Fiddler | 拦 HTTP(S)，改包 |
| Wireshark | 底层抓包，看非 HTTP 协议 |
| Proxifier | 强制指定进程走代理（治不认系统代理的程序） |
| Process Hacker | 看连接、模块、线程 |
| API Monitor | 监控网络/文件/注册表 API |

看四件事：**触发点**（启动/输卡密/点激活/心跳）、**频率**、**域名**、**协议**。

### 落地文件

```
安装目录\               *.lic *.dat *.key config.ini license.json
%APPDATA%\<厂商>\       token.dat auth.bin user.json
%LOCALAPPDATA%\<厂商>\  cache/ logs/
%PROGRAMDATA%\<厂商>\   machine.id activation.dat
HKCU\Software\<厂商>\
HKLM\SOFTWARE\WOW6432Node\<厂商>\
```

用 Procmon 过滤 `license|lic|auth|token|machine`，对比激活前后的文件差异。

### 导入表判断校验类型

| 导入 | 含义 |
|---|---|
| `ws2_32` / `wininet` / `winhttp` | 有网络请求 |
| `crypt32`（`CryptVerifySignatureW`） | CryptoAPI 验签 |
| `bcrypt`（`BCryptVerifySignature`） | CNG 验签 |
| `ncrypt` | 密钥存储（可能用 TPM/证书） |
| `advapi32` | 注册表存授权 |
| `setupapi` | 硬件指纹采集 |
| `IsDebuggerPresent` / `NtQueryInformationProcess` | 反调试 |

### 加壳识别

| 区段/特征 | 壳 |
|---|---|
| `.vmp0` `.vmp1` | VMProtect |
| `.themida` `.winlice` `.tmd` `.enigma1` `.enigma2` | Themida / WinLicense / Enigma |
| `UPX0` `UPX1` + overlay `UPX!` | UPX（`upx -d` 直接脱） |

工具：pestudio、DIE（Detect It Easy）、`binwalk -E`。

### 字符串与常量

```bash
strings -a -n 6 target.exe > strings.txt
floss target.exe > floss.txt          # 能解 XOR/栈字符串
rabin2 -zz target.exe
```

关键字：`/api/ /verify /activate /license /auth /heartbeat /renew`、`card cdkey machine hwid sign nonce timestamp token expire`、`卡密 授权 激活 到期 无效 机器码`、`BEGIN PUBLIC KEY`。

密码学指纹：

| 算法 | 特征 hex |
|---|---|
| AES S-Box | `63 7C 77 7B F2 6B 6F C5 30 01 67 2B FE D7 AB 76` |
| SHA-256 初始值 | `67 E6 09 6A` / `6A09E667` |
| MD5 初始值 | `01 23 45 67 89 AB CD EF FE DC BA 98 76 54 32 10` |
| RSA 常用指数 | `01 00 01`（65537） |

---

## 三、定位校验点：五个锚点

1. **用户输入**：`GetWindowTextA/W`、`GetDlgItemTextA/W`、`WM_GETTEXT` → 顺着输入缓冲区找调用者。
2. **错误提示字符串**：搜「卡密错误/激活失败/Invalid license」，xref 反推判断分支。
3. **网络 API**：`InternetReadFile`、`HttpSendRequestW`、`WinHttpReadData`、`SSL_read`、`recv`。
4. **密码学 API**：`CryptVerifySignatureW`、`BCryptVerifySignature`、`EVP_DigestVerifyFinal`、`RSA_verify`。
5. **时间**：`GetLocalTime`、`GetSystemTimeAsFileTime`、`time()`，用于到期和试用判断。

### 四类典型模式

```asm
; A. 本地算法
call    check_card
test    al, al
jz      short fail          ; ← 关键跳转

; B. 网络响应比较
if (status == 200 && strstr(body, "\"code\":0")) ok();

; C. 签名验证
if (CryptVerifySignatureW(hKey, sig, sigLen, hash, NULL, 0)) ok();

; D. 全局授权标志
g_authorized = parse_license(...);
if (g_authorized) enable_features();
```

**定位成功分支的技巧：** 成功弹窗字符串 xref、灰掉的按钮（hook `EnableWindow` 看栈）、Cheat Engine 对授权字段下写入断点、对比真实激活后的行为。

---

## 四、Patch

| 场景 | 原始 | 改成 |
|---|---|---|
| `test al,al; jz fail` | `84 C0 74 xx` | `84 C0 EB xx`（jz→jmp） |
| 函数直返成功 | — | `B8 01 00 00 00 C3` |
| 跳过检查 | — | `90 90 90 90 ...` |

- IDA：`Edit > Patch program > Apply patches to input file`
- x64dbg：改内存 → `Patches` → `Patch file`

### 自校验的坑

程序若做 CRC/哈希自检，patch 后闪退。处理：找到自校验函数 patch 成恒真；或把期望哈希改成 patch 后的值；**假服务器方案可直接返回原文件哈希**。

---

## 五、Keygen 路线

### 卡密结构

先看规律：固定长度？分段？自定义字母表（去掉 0/O/1/I/l）？末尾 1~4 位是校验位？

**改一位看报错类型**（「格式错」/「校验错」/「已过期」/「机器码不符」）能直接暴露校验层次。

### 算法可行性

| 算法 | 可本地复现 | 说明 |
|---|---|---|
| 格式 + 校验位（CRC/Luhn/加权和） | ✅ | 最常见 |
| XOR / RC4 / AES / DES | ✅ | 密钥一定在客户端 |
| HMAC-SHA256 | ✅ | 密钥硬编码在客户端 |
| RSA / ECDSA 签名 | ❌ | 私钥在服务端，只能 patch 或换公钥 |
| RSA 加密用私钥 | ✅ | 客户端里有私钥，直接拿 |

**铁律：对称密钥一定在客户端里；非对称私钥永远不在。**

### 找密钥

1. 字符串扫描：16/24/32 字节可打印串、32/64 位 hex。
2. 运行时断点：`CryptDecrypt`、`BCryptDecrypt`、`EVP_DecryptInit` 参数直接看 key/IV。
3. 内存搜索：AES S-Box 附近反推 key schedule。
4. 密钥派生：`key = MD5(固定盐 + 机器码)` 这类要复现派生逻辑。

模板见 `scripts/templates/license/keygen_template.py`（CRC16/Luhn/自定义 Base32/RC4/AES/HMAC/机器码采集）。

### 硬件绑定

```powershell
Get-CimInstance Win32_Processor | Select-Object -ExpandProperty ProcessorId
Get-CimInstance Win32_BaseBoard | Select-Object -ExpandProperty SerialNumber
Get-CimInstance Win32_DiskDrive | Select-Object -ExpandProperty SerialNumber
Get-CimInstance Win32_ComputerSystemProduct | Select-Object -ExpandProperty UUID
Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Cryptography' MachineGuid
getmac /v
```

三条路：算法在本地 → 本地算卡密；算法在服务端 → 假服务器绑定；采集函数可 hook → 返回任意机器码。

---

## 六、本地伪造服务器

### 重定向

| 方案 | 适用 | 备注 |
|---|---|---|
| hosts | 走域名的 HTTP/HTTPS | 最简单；HTTPS 需信任自签 CA |
| `netsh interface portproxy` | 客户端硬编码 IP | 管理员；能劫持 IP 直连 |
| Proxifier / mitmproxy | 所有 TCP | 最灵活，可改包 |
| 路由劫持 | 可劫持 IP | 配置麻烦 |

```text
# C:\Windows\System32\drivers\etc\hosts
127.0.0.1  api.vendor.com
127.0.0.1  license.vendor.com
```

```powershell
# IP 直连场景
netsh interface portproxy add v4tov4 listenaddress=<真实IP> listenport=443 `
  connectaddress=127.0.0.1 connectport=8443
netsh interface portproxy show all
netsh interface portproxy delete v4tov4 listenaddress=<真实IP> listenport=443
```

### 协议还原

记录请求：路径、方法、header、body（卡密、机器码、timestamp、nonce、sign）。
记录响应：状态码、成功字段（`code`/`status`/`success`）、token、`expire_at`、`features`、`sign`。

用 curl 回放验证：

```powershell
curl.exe -k -X POST https://api.vendor.com/api/v1/license/verify ^
  -H "Content-Type: application/json" ^
  -d "{\"card_key\":\"TEST-0000\",\"machine_code\":\"ABC\"}"
```

### 起假服务器

模板：`scripts/templates/license/fake_license_server.py`（纯标准库，无需 Flask）

```powershell
python fake_license_server.py --port 80 --cards cards.json --dump
python fake_license_server.py --port 443 --cert server.crt --key server.key --cards cards.json
python fake_license_server.py --port 8443 --config config.json --cards cards.json
```

卡密库 `cards.json`：

```json
{
  "default_expire_days": 3650,
  "cards": {
    "TEST-1111-2222-3333": {"expire": "2035-01-01", "machine": "*", "features": ["pro"]},
    "BIND-4444-5555-6666": {"expire": "2035-01-01", "machine": "A1B2C3D4", "features": ["pro"]}
  }
}
```

### 自签证书

```powershell
openssl req -x509 -newkey rsa:2048 -nodes `
  -keyout server.key -out server.crt -days 3650 `
  -subj "/C=CN/CN=api.vendor.com" `
  -addext "subjectAltName=DNS:api.vendor.com,IP:127.0.0.1"
certutil -addstore -f Root server.crt
```

### 响应要点

1. 成功字段严格对齐真实响应（有的只认 `code:0`，有的只认 HTTP 200）。
2. `expire_at`、`server_time` 给未来合理值。
3. 机器码按请求回。
4. 心跳稳定应答，否则客户端降级/锁定。
5. 二次校验（config/feature/status）全部返回合理 JSON。

---

## 七、TLS 校验绕过

| 实现 | 函数 | 处理 |
|---|---|---|
| Windows Schannel | `CertVerifyCertificateChainPolicy` | hook 返回成功 |
| WinHTTP | `WinHttpSetOption` 的 `WINHTTP_OPTION_SECURITY_FLAGS` | 加忽略标志 |
| OpenSSL | `X509_verify_cert`、`SSL_get_verify_result` | hook 放行 |
| .NET | `ServerCertificateValidationCallback` | 注入/改配置 |
| Java/Android | `X509TrustManager.checkServerTrusted`、`TrustManagerImpl` | Frida hook |
| 证书固定 | 自写 hash 比较 | 定位后 patch |

WinHTTP 标志：`WINHTTP_OPTION_SECURITY_FLAGS = 31`，`IGNORE_UNKNOWN_CA = 0x100`，`IGNORE_CERT_CN_INVALID = 0x1000`，`IGNORE_CERT_DATE_INVALID = 0x2000`，`IGNORE_CERT_WRONG_USAGE = 0x200`。

模板：`scripts/templates/license/frida_license_hook.js`

```powershell
frida -l frida_license_hook.js -f target.exe
frida -l frida_license_hook.js -U -f com.vendor.app
```

> x86 目标必须用 32 位 frida，别拿 64 位去挂 32 位进程。

---

## 八、响应签名

| 破法 | 前提 | 做法 | 稳定度 |
|---|---|---|---|
| patch 验签点 | 能找到验签函数 | hook `CryptVerifySignatureW` / `BCryptVerifySignature` 恒真 | 高 |
| 替换公钥 | 内嵌公钥可改 | 换成自己的公钥，自己签响应 | 中 |
| 还原 HMAC 密钥 | 签名是 HMAC 且密钥硬编码 | 假服务器自己算 sign | 最高 |

判断：响应 `sign` 长度 —— RSA-2048 是 256 字节（base64 约 344 字符），HMAC-SHA256 是 32 字节（base64 44 字符）。

---

## 九、授权文件伪造

| 形态 | 处理 |
|---|---|
| 明文 JSON | 直接改字段 |
| Base64/hex 包 JSON | 解码 → 改 → 编码 |
| 加密二进制 | 找解密函数和 key |
| 带签名结构 | patch 验签或换公钥 |
| PFX/PKCS#7 容器 | 通常只能 patch 验签 |

流程：拿有效样本 → 断在解密后 dump 明文 → 识别字段（到期/机器码/功能位）→ 改 → 重新加密签名 → 替换 → 验证。

机器码不符：改字段，或 hook 采集函数返回文件里的机器码；若是哈希则只能 patch 验签。

---

## 十、反篡改与检测对抗

| 校验 | 对抗 |
|---|---|
| 文件 CRC/哈希 | patch 校验函数，或改期望值 |
| 内存段扫描 | 扫描时临时还原，或 patch 扫描函数 |
| 服务端下发哈希 | 假服务器返回原文件哈希 |
| `WinVerifyTrust` | hook 返回 0 |
| `IsDebuggerPresent` / PEB | ScyllaHide |
| `CheckRemoteDebuggerPresent` | ScyllaHide |
| `NtQueryInformationProcess` | ScyllaHide |
| 硬件断点检测 | 改用软件/内存断点 |
| 计时反调试（rdtsc） | 别单步 |
| 反虚拟机 | 真机，或改注册表/驱动名伪装 |

加壳程序：x64dbg 等解包完成 → 内存搜索/patch → Scylla dump + 修复 IAT，或写 loader 运行时打补丁。

---

## 十一、决策树

```text
启动
├─ 断网可用 → A 类
│   ├─ 有校验位/编码 → keygen
│   └─ 逻辑简单 → patch
└─ 断网不可用
    ├─ 明文 HTTP/JSON
    │   ├─ 无签名 → 假服务器
    │   └─ 有签名 → patch 验签 / 换公钥 / 还原 HMAC
    └─ HTTPS
        ├─ 证书校验可绕 → 继续
        └─ 固定/双向认证 → hook 校验函数
```

---

## 十二、踩坑清单

1. 客户端不认系统代理 → Proxifier 按进程强转。
2. hosts 不生效 → 可能用 DoH/自建 DNS/IP 直连，Wireshark 看真实 IP。
3. HTTPS 抓不到 → 内置 CA bundle 或证书固定。
4. 改响应仍失败 → 检查 `Content-Type`、`Content-Length`、gzip、chunked。
5. 签名长度不对 → base64/hex 搞混；RSA 签名长度=模长。
6. 时间校验 → 本地时间与 `server_time` 差值可能被检查。
7. 心跳间隔 → 假服务器挂了客户端可能锁定。
8. 缓存 → 成功结果可能缓存在本地，清缓存再测。
9. 位数不匹配 → Frida/注入器/CE 与目标位数一致。
10. 更新后地址变 → 域名/路径从配置或字符串动态读。
11. 多进程 → 校验可能在独立服务进程，按 PID 过滤抓包。
12. 别在虚拟机里测带反虚拟化检测的目标。

---

## 十三、模板速查

| 文件 | 用途 |
|---|---|
| `scripts/templates/license/fake_license_server.py` | 本地假授权服务器，HTTP/HTTPS，卡密库+到期+机器码绑定 |
| `scripts/templates/license/mitm_license_addon.py` | mitmproxy 插件，按 host/path 改写授权响应 |
| `scripts/templates/license/frida_license_hook.js` | TLS/验签/反调试/Java 信任链 hook |
| `scripts/templates/license/keygen_template.py` | CRC16/Luhn/Base32/RC4/AES/HMAC/机器码采集 |
| `scripts/templates/license/cards.json` | 卡密库示例 |
| `scripts/templates/license/config-example.json` | 响应模板示例 |

**验证顺序：** 先宽松模式跑通 → 协议对齐 → 收紧卡密库 → 处理 TLS/签名 → 处理自校验 → 四场景复测（重启/清缓存/断网/长时间运行）。

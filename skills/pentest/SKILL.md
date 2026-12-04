---
name: pentest
description: |
  渗透测试全流程助手——覆盖 Web/API、内网域、移动端、云环境的漏洞挖掘、工具调用与利用链。
  含信息收集、指纹识别、漏洞扫描、手工验证、漏洞利用、提权、横向移动、持久化与报告。
  触发词：渗透、渗透测试、红队、SRC、打点、漏洞挖掘、内网渗透、域渗透、提权、免杀、
  SQL注入、XSS、SSRF、文件上传、越权、反序列化、XXE、JWT、nmap、sqlmap、Burp、
  Metasploit、Cobalt Strike、Sliver、fscan、BloodHound、mimikatz、nuclei、ffuf、fofa。
---

# 渗透测试全流程指南

## 概述

渗透测试的本质：**在授权范围内，用攻击者视角证明"能被打穿到什么程度"。**

核心原则：**先摸清攻击面 → 找点 → 验证 → 打穿 → 报告。** 别一上来就堆工具，目标是"证明危害"，不是"跑完扫描器交差"。

## 何时使用

- 授权渗透测试、红队评估、SRC 挖洞
- 内网 / 域环境横向与提权
- Web / API / 移动端漏洞挖掘
- 漏洞验证与 PoC 编写、利用链设计
- 安全加固前的风险量化

## 渗透测试程度分级（先跟甲方对齐"打到哪一步"）

| 级别 | 名称 | 目标 | 典型动作 | 交付物 |
|---|---|---|---|---|
| L0 | 资产测绘 | 摸清攻击面 | 子域枚举、端口扫描、指纹识别 | 资产清单 |
| L1 | 自动化扫描 | 快速筛洞 | nuclei / xray / AWVS、目录爆破 | 漏洞列表（未验证） |
| L2 | 手工验证 | 确认可利用 | PoC 复现、Burp 手工测 | 已验证漏洞 + 证据 |
| L3 | 漏洞利用 | 拿下权限 | getshell、RCE、账号接管 | 权限证明 |
| L4 | 后渗透 | 扩大战果 | 提权、横向、凭据窃取、持久化 | 内网渗透路径 |
| L5 | 红队全链路 | 绕过检测拿目标 | 免杀、C2、社工、供应链 | 完整攻击链 + 蓝队建议 |

**实战判断：**
- "测一下网站" → L1~L2
- "内网也要看" → L3~L4
- "模拟真实攻击、评估蓝队" → L5
- SRC 挖洞 → L1~L2，盯**未授权/高危**，别碰生产数据

## 通用工作流

```
① 信息收集（被动 + 主动）
② 指纹识别（框架/中间件/组件/版本）
③ 漏洞扫描（自动化筛）
④ 手工验证（复现排除误报）
⑤ 漏洞利用（拿权限）
⑥ 权限提升（本地 → 系统/域管）
⑦ 横向移动（内网 / 域）
⑧ 持久化（按需）
⑨ 清理痕迹 + 报告
```

**为什么这个顺序：** 信息收集决定攻击面；指纹决定用哪套 payload；扫描降低漏测；手工验证保证不误报；利用证明危害；提权横向才是"打穿"的标志。

## 漏洞类型速查

### Web / API
| 类型 | 挖掘思路 | 工具 |
|---|---|---|
| SQL 注入 | 布尔/时间盲注、参数拼接、order by | sqlmap、Burp |
| XSS | 反射/存储/DOM，polyglot | Burp、XSStrike |
| SSRF | 参数打内网/元数据，DNSLog 回显 | Burp Collaborator |
| 文件上传 | 后缀/Content-Type/解析漏洞/竞争 | Burp、蚁剑 |
| 文件包含 | LFI/RFI、日志包含 getshell | Burp |
| 越权/IDOR | 水平/垂直越权，改 id/uid | Burp Autorize |
| 反序列化 | Java/PHP/Python/.NET 链 | ysoserial、phpggc、marshalsec |
| XXE | 外部实体读文件/SSRF | Burp |
| 逻辑漏洞 | 支付/优惠券/并发/密码重置 | Burp |
| 认证缺陷 | JWT 弱密钥、OAuth 配置、会话固定 | jwt_tool |
| 组件漏洞 | 指纹对 CVE | nuclei、searchsploit |
| 配置错误 | 目录遍历、默认口令、调试接口 | ffuf、dirsearch |

→ 详见 `references/web-pentest.md`

### 内网 / 域
| 类型 | 挖掘思路 | 工具 |
|---|---|---|
| 端口/服务 | 全端口扫描 | nmap、masscan、fscan |
| 口令喷洒 | 弱口令、默认口令、密码复用 | hydra、netexec、kerbrute |
| SMB/WinRM | 横向、psexec/wmiexec | netexec、impacket |
| Kerberos | Kerberoasting、AS-REP、委派 | impacket、Rubeus |
| 域信息 | BloodHound 路径分析 | BloodHound、SharpHound |
| 凭据 | mimikatz、lsass dump | mimikatz、procdump |
| 提权 | 内核/配置/服务/令牌 | winPEAS、LinPEAS、Potato |

→ 详见 `references/network-pentest.md`

### 移动端
jadx / apktool / Frida / objection，详见 `game-hacking`、`reverse-engineering` skill。

### 云
SSRF 打元数据（169.254.169.254）、S3 桶权限、K8s API、容器逃逸。

## 工具调用速查

| 阶段 | 工具 | 典型命令 |
|---|---|---|
| 子域枚举 | subfinder | `subfinder -d target.com -all` |
| 端口扫描 | nmap | `nmap -sS -sV -p- --min-rate 5000 target` |
| Web 扫描 | nuclei | `nuclei -u https://target -t cves/` |
| 目录爆破 | ffuf | `ffuf -u https://target/FUZZ -w dict.txt` |
| SQL 注入 | sqlmap | `sqlmap -u "url?id=1" --batch --dbs` |
| 代理转发 | chisel | `chisel server -p 8080 --reverse` |
| 内网扫描 | fscan | `fscan -h 192.168.1.0/24` |
| 横向 | netexec | `nxc smb 192.168.1.0/24 -u user -p pass` |

→ 完整命令与参数 `references/tools.md`

## 报告要点

- 漏洞标题 + 等级（CVSS）+ 复现步骤 + 影响 + 修复建议
- 附 PoC / 截图 / 原始请求包
- 按"可直接利用"排序，别拿误报凑数
- 高危漏洞前置，给管理层一段"业务影响"白话

## 协作方式

- 给目标 → 先出资产测绘方案
- 给漏洞点 → 给验证 PoC + 利用链
- 要工具 → 给具体命令和参数
- 要深度 → 先对齐 L0~L5，再决定投入

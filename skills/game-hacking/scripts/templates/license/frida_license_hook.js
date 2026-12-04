// frida_license_hook.js
// ---------------------------------------------------------------------------
// 授权逆向通用 Hook 合集：TLS 证书校验绕过、签名验证绕过、反调试、Java 层信任链
//
// 用法:
//   frida -l frida_license_hook.js -f target.exe
//   frida -l frida_license_hook.js target.exe
//   frida -l frida_license_hook.js -U -f com.vendor.app      (Android)
//
// 运行时想手动 hook 某个"返回真"的函数，在 Frida REPL 里:
//   hookTrue("target.exe", "IsLicensed")
//   hookTrue(null, "SomeExport")
// ---------------------------------------------------------------------------
'use strict';

const CONFIG = {
  tls: true,          // TLS 证书校验绕过
  signature: true,    // 签名验证绕过（谨慎：会影响所有验签）
  debugger: false,    // 反调试绕过（调试时再开）
  java: true,         // Android/Java 层信任链绕过
  dump: true,         // 打印 hook 过程
};

const LOG = (...a) => console.log('[license]', ...a);

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------
function findExport(modName, exp) {
  try {
    if (Module.findExportByName) {
      const p = Module.findExportByName(modName, exp);
      if (p) return p;
    }
  } catch (e) { /* ignore */ }
  try {
    return Module.getExportByName(modName, exp);
  } catch (e) {
    return null;
  }
}

function hook(name, modName, onEnter, onLeave) {
  const p = findExport(modName, name);
  if (!p) {
    if (CONFIG.dump) LOG('missing export:', modName || '<any>', name);
    return false;
  }
  try {
    const opts = {};
    if (onEnter) opts.onEnter = onEnter;
    if (onLeave) opts.onLeave = onLeave;
    Interceptor.attach(p, opts);
    LOG('hooked', (modName || '<any>'), name, p);
    return true;
  } catch (e) {
    LOG('hook failed', name, e);
    return false;
  }
}

function returnValue(name, modName, value) {
  return hook(name, modName, null, function () {
    this.retval.replace(value);
  });
}

// 让某个导出函数恒返回真（1）。运行时 REPL 可调
const G = (typeof globalThis !== 'undefined') ? globalThis : global;
G.hookTrue = function (modName, exp) {
  return returnValue(exp, modName, 1);
};

G.hookFalse = function (modName, exp) {
  return returnValue(exp, modName, 0);
};

function dumpModules(filter) {
  const names = Process.enumerateModules().map(m => m.name);
  const shown = filter ? names.filter(n => filter.test(n)) : names;
  LOG('modules(' + shown.length + '):', shown.slice(0, 60).join(', '));
}

// ---------------------------------------------------------------------------
// 1. TLS 证书校验绕过
// ---------------------------------------------------------------------------
function sslModules() {
  return Process.enumerateModules()
    .map(m => m.name)
    .filter(n => /ssl|crypto|eay|tls|gnutls|nss/i.test(n));
}

function bypassTls() {
  LOG('--- TLS bypass ---');

  // ---- Windows CryptoAPI / Schannel ----
  // BOOL CertVerifyCertificateChainPolicy(pszPolicyOID, pChainContext,
  //        pPolicyPara, pPolicyStatus)
  const cvp = findExport('crypt32.dll', 'CertVerifyCertificateChainPolicy');
  if (cvp) {
    Interceptor.attach(cvp, {
      onEnter(args) {
        this.statusPtr = args[3];
      },
      onLeave(retval) {
        retval.replace(1);
        // CERT_CHAIN_POLICY_STATUS.dwError 在偏移 4
        try { this.statusPtr.add(4).writeU32(0); } catch (e) {}
      },
    });
    LOG('hooked CertVerifyCertificateChainPolicy');
  }

  // ---- WinHTTP 忽略证书错误标志 ----
  // BOOL WinHttpSetOption(hInternet, dwOption, lpBuffer, dwBufferLength)
  const wso = findExport('winhttp.dll', 'WinHttpSetOption');
  if (wso) {
    const WINHTTP_OPTION_SECURITY_FLAGS = 31;
    const IGNORE_FLAGS = 0x00000100 | 0x00000200 | 0x00001000 | 0x00002000;
    Interceptor.attach(wso, {
      onEnter(args) {
        try {
          const opt = args[1].toInt32();
          if (opt === WINHTTP_OPTION_SECURITY_FLAGS) {
            const buf = args[2];
            const cur = buf.readU32();
            buf.writeU32(cur | IGNORE_FLAGS);
            LOG('WinHttpSetOption SECURITY_FLAGS -> 0x' + (cur | IGNORE_FLAGS).toString(16));
          }
        } catch (e) {}
      },
    });
    LOG('hooked WinHttpSetOption');
  }

  // ---- WinVerifyTrust（PE 签名校验）----
  hook('WinVerifyTrust', 'wintrust.dll', null, function () {
    this.retval.replace(0);
  });

  // ---- OpenSSL（桌面程序内嵌或 Android so）----
  const mods = sslModules();
  if (mods.length === 0) {
    if (CONFIG.dump) LOG('no openssl-like module found, dump all modules:');
    if (CONFIG.dump) dumpModules();
  }
  for (const m of mods) {
    // int X509_verify_cert(X509_STORE_CTX *ctx) -> 1 表示成功
    hook('X509_verify_cert', m, null, function () {
      this.retval.replace(1);
    });
    // long SSL_get_verify_result(const SSL *ssl) -> 0 = X509_V_OK
    hook('SSL_get_verify_result', m, null, function () {
      this.retval.replace(0);
    });
    // 只是观察一下 app 的校验模式
    hook('SSL_CTX_set_verify', m, function (args) {
      try { LOG('SSL_CTX_set_verify mode =', args[1].toInt32()); } catch (e) {}
    });
    hook('SSL_set_verify', m, function (args) {
      try { LOG('SSL_set_verify mode =', args[1].toInt32()); } catch (e) {}
    });
    // 证书固定常见落点：X509_check_host / X509_check_issued
    hook('X509_check_host', m, null, function () {
      this.retval.replace(1);
    });
  }
}

// ---------------------------------------------------------------------------
// 2. 签名验证绕过（RSA/ECDSA）
// ---------------------------------------------------------------------------
function bypassSignature() {
  LOG('--- signature bypass ---');
  // CryptoAPI: BOOL CryptVerifySignatureW(HCRYPTHASH, BYTE*, DWORD, HCRYPTKEY, LPCWSTR, DWORD)
  returnValue('CryptVerifySignatureW', 'crypt32.dll', 1);
  returnValue('CryptVerifySignatureA', 'crypt32.dll', 1);
  returnValue('CryptVerifyMessageSignature', 'crypt32.dll', 1);
  // CNG: NTSTATUS BCryptVerifySignature(...)，0 = STATUS_SUCCESS
  returnValue('BCryptVerifySignature', 'bcrypt.dll', 0);
  // 老 API
  returnValue('CryptVerifyDetachedMessageSignature', 'crypt32.dll', 1);
}

// ---------------------------------------------------------------------------
// 3. 反调试绕过
// ---------------------------------------------------------------------------
function bypassDebugger() {
  LOG('--- debugger bypass ---');
  returnValue('IsDebuggerPresent', 'kernel32.dll', 0);

  // BOOL CheckRemoteDebuggerPresent(HANDLE, PBOOL)
  hook('CheckRemoteDebuggerPresent', 'kernel32.dll',
    function (args) { this.outPtr = args[1]; },
    function () {
      try { if (this.outPtr && !this.outPtr.isNull()) this.outPtr.writeU32(0); } catch (e) {}
      this.retval.replace(1);
    });

  // NtQueryInformationProcess(ProcessDebugPort/ProcessDebugFlags/ProcessDebugObjectHandle)
  // 直接把 0x07 / 0x1F / 0x1E 的查询结果清零
  const nqip = findExport('ntdll.dll', 'NtQueryInformationProcess');
  if (nqip) {
    Interceptor.attach(nqip, {
      onEnter(args) {
        this.cls = args[1].toInt32();
        this.out = args[2];
      },
      onLeave(retval) {
        const c = this.cls;
        if ((c === 7 || c === 0x1E || c === 0x1F) && this.out && !this.out.isNull()) {
          try { this.out.writeU32(0); } catch (e) {}
          retval.replace(0);
        }
      },
    });
    LOG('hooked NtQueryInformationProcess');
  }
}

// ---------------------------------------------------------------------------
// 4. Java / Android 信任链
// ---------------------------------------------------------------------------
function bypassJava() {
  if (typeof Java === 'undefined' || !Java.available) return;
  LOG('--- Java trust chain ---');

  Java.perform(function () {
    // Conscrypt 默认实现
    try {
      const TMImpl = Java.use('com.android.org.conscrypt.TrustManagerImpl');
      TMImpl.verifyChain.implementation = function (untrustedChain) {
        return untrustedChain;
      };
      LOG('TrustManagerImpl.verifyChain bypassed');
    } catch (e) { LOG('TrustManagerImpl not available'); }

    // OkHttp 证书固定
    try {
      const Pinner = Java.use('okhttp3.CertificatePinner');
      Pinner.check.overload('java.lang.String', 'java.util.List').implementation = function () {
        return;
      };
      LOG('okhttp3 CertificatePinner.check bypassed');
    } catch (e) { LOG('okhttp3 CertificatePinner not available'); }

    // 自定义 X509TrustManager 实现（扫描已加载类）
    setTimeout(function () {
      try {
        const classes = Java.enumerateLoadedClassesSync();
        for (let ci = 0; ci < classes.length; ci++) {
          const name = classes[ci];
          if (!/TrustManager/i.test(name)) continue;
          try {
            const cls = Java.use(name);
            const methods = cls.class.getDeclaredMethods();
            for (let mi = 0; mi < methods.length; mi++) {
              if (methods[mi].getName() !== 'checkServerTrusted') continue;
              const m = cls['checkServerTrusted'];
              if (!m || !m.overloads) continue;
              for (let oi = 0; oi < m.overloads.length; oi++) {
                try {
                  m.overloads[oi].implementation = function () { return; };
                  LOG('hooked', name + '.checkServerTrusted');
                } catch (e) {}
              }
            }
          } catch (e) {}
        }
      } catch (e) { LOG('TrustManager scan failed:', e); }
    }, 3000);
  });
}

// ---------------------------------------------------------------------------
// 启动
// ---------------------------------------------------------------------------
setTimeout(function () {
  try {
    LOG('script loaded, arch =', Process.arch, 'pid =', Process.id);
    if (CONFIG.dump) dumpModules();
    if (CONFIG.tls) bypassTls();
    if (CONFIG.signature) bypassSignature();
    if (CONFIG.debugger) bypassDebugger();
    if (CONFIG.java) bypassJava();
    LOG('ready. helper: hookTrue(mod, exp) / hookFalse(mod, exp)');
  } catch (e) {
    LOG('init failed:', e);
  }
}, 0);

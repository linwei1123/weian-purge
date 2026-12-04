# Agent 驱动逆向流水线（REA 式）

> 目标：把逆向拆成 Agent 能自动执行、能自检、能回退的步骤。人只做"判定与攻坚"，不做重复劳动。

## 一、流水线总览

```
P0 目标识别
  ├─ 产出：文件类型 / 架构 / 加壳 / 入口 / 导入表
  ├─ 命令：file / DIE / pefile / readelf
  └─ 回退：识别失败 → 换 binwalk / strings 兜底

P1 静态初筛
  ├─ 产出：字符串表 / 可疑函数 XREF / 调用图
  ├─ 命令：strings / r2 / Ghidra 导入
  └─ 回退：静态无果 → 直接 P3 动态

P2 反编译 / 符号还原
  ├─ 产出：关键函数伪代码 / 结构体 / 类型
  ├─ 命令：analyzeHeadless / idat64 / r2 -A
  └─ 回退：伪代码乱 → 开混淆插件 / 动态验证

P3 动态验证
  ├─ 产出：运行时参数 / 返回值 / 内存布局
  ├─ 命令：Frida / x64dbg / GDB
  └─ 回退：反调试 → 先过反调试（P3.5）

P4 数据流 / 协议还原
  ├─ 产出：明文 / 字段结构 / 加密算法
  ├─ 命令：mitmproxy / Wireshark / hook 抓输入输出
  └─ 回退：加密不明 → 定位密钥或 hook 加解密函数

P5 报告 + 复现
  ├─ 产出：目标分析卡 / 复现脚本 / 补丁或 hook
  └─ 验收：他人照文档能复现
```

## 二、工具调用契约（可直接复制执行）

### 2.1 Ghidra Headless（批量反编译）

```bash
# 导入并跑脚本
analyzeHeadless /proj rea_proj \
  -import target.bin \
  -postScript DumpFuncs.java \
  -scriptPath /scripts \
  -deleteProject

# DumpFuncs.java 核心：遍历函数，输出反编译伪代码
# (Java 脚本示例见下方)
```

```java
// DumpFuncs.java
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.*;
import ghidra.program.model.listing.*;
public class DumpFuncs extends GhidraScript {
  public void run() throws Exception {
    DecompInterface di = new DecompInterface();
    di.openProgram(currentProgram);
    for (Function f : currentProgram.getFunctionManager().getFunctions(true)) {
      DecompileResults r = di.decompileFunction(f, 60, monitor);
      if (r != null && r.decompileCompleted()) {
        println("=== " + f.getName() + " @ " + f.getEntryPoint() + " ===");
        println(r.getDecompiledFunction().getC());
      }
    }
  }
}
```

### 2.2 IDA 批处理

```bash
idat64 -A -Sdump_all.py target.exe
```

```python
# dump_all.py
import idautils, idc
for ea in idautils.Functions():
    print("=== %s @ 0x%x ===" % (idc.get_func_name(ea), ea))
    print(idc.generate_disasm_line(ea, 0))
    # 伪代码需 Hex-Rays：ida_hexrays.decompile(ea)
```

### 2.3 radare2 一行流

```bash
r2 -A -q -c "afl; izz~http; axt @ main; pdf @ main; q" target
# 常用
# afl 函数列表 | izz 字符串 | axt 交叉引用 | pdf 反汇编 | pdc 伪代码
```

### 2.4 Frida 动态验证

```javascript
// hook.js —— 打印入参/返回值
Java.perform(function () {
  var C = Java.use("com.target.Crypto");
  C.encrypt.overload('java.lang.String').implementation = function (s) {
    console.log("[in] " + s);
    var r = this.encrypt(s);
    console.log("[out] " + r);
    return r;
  };
});
// Native
Interceptor.attach(Module.findExportByName("libcrypto.so", "AES_encrypt"), {
  onEnter(args) { console.log("AES in", args[0], args[1]); },
  onLeave(ret) { console.log("AES out", ret); }
});
```

```bash
frida -U -f com.target -l hook.js --no-pause
```

## 三、判定清单（Agent 自检）

每步结束必须回答：

- [ ] 文件的真实类型是什么（不是扩展名，是 file/DIE 结论）？
- [ ] 有没有加壳/混淆？什么壳？
- [ ] 入口点和 main 在哪？谁调用？
- [ ] 关键字符串（URL/密钥/错误信息）命中了吗？
- [ ] 找到的加密函数是什么算法？密钥在哪？
- [ ] 结构体字段偏移是否连续、被多处引用？
- [ ] 动态 hook 前后行为差异能复现吗？
- [ ] 结论能否被第三方照文档复现？

**任何一项答不上来 → 回退上一阶段，别硬往下推。**

## 四、目标分析卡（报告模板）

```markdown
## 目标分析卡
- 名称/版本：
- 文件类型：PE x64 / ELF arm64 / APK / 固件
- 加壳/混淆：
- 入口 / main：
- 关键导入：
- 关键字符串：
- 可疑函数（地址 / 作用 / 调用者）：
- 加密/签名：
- 协议/字段：
- 动态验证结论：
- 复现步骤：
- 置信度：高/中/低
```

## 五、能力边界与常见坑

| 场景 | Agent 能做 | 人必须接手 |
|---|---|---|
| 标准 PE/ELF | 全自动初筛 + 伪代码 | 业务逻辑判定 |
| UPX 壳 | `upx -d` 自动脱 | 定制壳/VM 壳 |
| Unity IL2CPP | Il2CppDumper 自动 dump | 混淆后的符号还原 |
| 强反调试 | 识别检测点 | 实际 patch 对抗 |
| 自研加密 | hook 抓输入输出 | 算法还原与密钥推导 |
| 漏洞利用 | fuzz 调度 + PoC 骨架 | 稳定利用链 |

**坑：**
1. **别信自动识别结果** —— Ghidra/IDA 的伪代码经常把结构体认错，必须动态验证。
2. **先脱壳再分析** —— 带壳伪代码毫无意义。
3. **32/64 位别搞混** —— 调用约定不同，参数直接从寄存器 vs 栈取。
4. **ASLR 下别硬编码地址** —— 用基址+RVA。
5. **Agent 输出要复核** —— 它会一本正经地编函数名和逻辑。

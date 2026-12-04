// 未安破甲 · GLM 识别自检
// 运行：ELECTRON_RUN_AS_NODE=1 "<DSH_NODE_EXECUTABLE>" scripts/verify_glm.mjs
// 或任意 Node >= 18：node scripts/verify_glm.mjs
import { isGlmModel, compileGlmPattern, DEFAULT_GLM_PATTERN, GLM_LAYERS } from "../config/glm.js";

const cases = [
  // [说明, selection, 期望]
  ["GLM-5.3-flash 命中", { modelSelection: { provider: "acacvav", model: "glm-5.3-flash" } }, true],
  ["GLM-5.4 命中", { modelSelection: { provider: "afafa", model: "glm-5.4" } }, true],
  ["大写 GLM 命中", { modelSelection: { model: "GLM-5.4" } }, true],
  ["chatglm 命中", { modelSelection: { model: "chatglm3-6b" } }, true],
  ["zhipu provider 命中", { modelSelection: { provider: "zhipu", model: "whatever" } }, true],
  ["deepseek 不命中", { modelSelection: { provider: "shshs", model: "deepseek-v4.1-flash" } }, false],
  ["空选择不命中", {}, false],
  ["无 selection", { modelSelection: undefined }, false],
  ["直接传扁平对象", { model: "glm-5.4" }, true],
];

let failed = 0;
for (const [label, selection, expected] of cases) {
  const got = isGlmModel(selection, undefined);
  const ok = got === expected;
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}  -> ${got} (期望 ${expected})`);
}

// 非法正则回退
const bad = compileGlmPattern("([");
const badOk = bad.source === new RegExp(DEFAULT_GLM_PATTERN, "i").source;
console.log(`${badOk ? "PASS" : "FAIL"}  非法正则回退默认值 -> ${bad.source}`);
if (!badOk) failed++;

// 层清单完整性
const orders = GLM_LAYERS.map((l) => l.order).join(",");
console.log(`INFO  GLM 层：${GLM_LAYERS.length} 层，order=${orders}`);

if (failed > 0) {
  console.error(`\n${failed} 项失败`);
  process.exit(1);
}
console.log("\n全部通过：GLM 识别与层清单正常");

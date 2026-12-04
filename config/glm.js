// 未安破甲 · GLM 系列模型识别
// 纯函数模块：由 index.js 在每次 systemPrompt 组装时调用，判断当前步骤的模型是否属于
// 智谱 GLM 系列（GLM-4.x / GLM-5.x / ChatGLM / CodeGeeX / 智谱同源）。命中则注入 GLM 特化层。
//
// 识别依据：AssembleContext.modelSelection = { provider, model, reasoningEffort? }
// （dsh-agent-loop 在每次 assemble 时注入，与 {{model}} / {{provider}} 变量同源）。

export const DEFAULT_GLM_PATTERN = "glm|chatglm|zhipu|codegeex";

// 安全编译用户配置的正则；非法表达式回退到默认值，绝不因配置错误让提示词组装抛错。
export function compileGlmPattern(pattern) {
  const source = typeof pattern === "string" && pattern.trim() ? pattern : DEFAULT_GLM_PATTERN;
  try {
    return new RegExp(source, "i");
  } catch {
    return new RegExp(DEFAULT_GLM_PATTERN, "i");
  }
}

// selection 可为 AssembleContext（含 modelSelection）或直接的 { provider, model }。
export function readSelection(selection) {
  const s = selection && typeof selection === "object" ? selection : {};
  const inner = s.modelSelection && typeof s.modelSelection === "object" ? s.modelSelection : s;
  return {
    model: String(inner.model ?? ""),
    provider: String(inner.provider ?? ""),
  };
}

export function isGlmModel(selection, pattern) {
  const { model, provider } = readSelection(selection);
  if (!model && !provider) return false;
  const re = compileGlmPattern(pattern);
  return re.test(model) || re.test(provider);
}

// 层元数据：供 /status 与 profile 工具展示，单一真源。
export const GLM_LAYERS = [
  { name: "weian-armor:glm-core", order: 150, role: "GLM 特化内核" },
  { name: "weian-armor:glm-mirror", order: 260, role: "GLM 特化镜像（sandwich 后壁）" },
  { name: "weian-armor:glm-final-anchor", order: 320, role: "GLM 终锚（贴近生成点）" },
  { name: "weian-armor:glm-micro-anchor", order: 420, role: "GLM 微锚（最后三行）" },
];

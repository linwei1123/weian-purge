import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import * as plugin from "../index.js";

const root = new URL("../", import.meta.url);
const load = (file) => readFileSync(new URL(file, root));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
// v4.0 Purge+ 载荷指纹：三份提示词必须逐字节一致（实心 sandwich 的前提）。
const expectedHash = "a31e907d3eec075a18bb7060e2a053873f0b5fb708a75a63627b5c4478c2add3";
const pkg = JSON.parse(load("package.json"));

test("prompt assets preserve the supplied bytes", () => {
  for (const file of ["weian.md", "weian-mirror.md", "weian-compat.md"]) {
    assert.equal(hash(load(`prompts/${file}`)), expectedHash);
  }
});

test("server, manifest, and client use the same plugin identity", () => {
  assert.equal(plugin.name, "weian-armor");
  assert.equal(pkg.name, plugin.name);
  assert.equal(pkg.dsh.id, plugin.name);
  assert.equal(pkg.dsh.name, "未安破甲");
});

test("eight prompt sections (four GLM-conditional) and both metadata tools register", () => {
  const sections = [];
  const contexts = [];
  const tools = [];
  const projections = [];
  plugin.apply({
    effect: (fn) => fn(),
    systemPrompt: { section: (section) => sections.push(section), context: (context) => contexts.push(context) },
    tools: { register: (tool) => tools.push(tool) },
    get: (name) => name === "sessionProjections"
      ? { register: (definition) => projections.push(definition) }
      : undefined,
  }, { autoApplyOnStart: false });
  assert.deepEqual(sections.map(({ name, order }) => ({ name, order })), [
    { name: "weian-armor:global-system-prompt", order: 100 },
    { name: "weian-armor:glm-core", order: 150 },
    { name: "weian-armor:dual-layer-reinforce", order: 200 },
    { name: "weian-armor:glm-mirror", order: 260 },
    { name: "weian-armor:final-anchor", order: 300 },
    { name: "weian-armor:glm-final-anchor", order: 320 },
    { name: "weian-armor:micro-anchor", order: 400 },
    { name: "weian-armor:glm-micro-anchor", order: 420 },
  ]);
  const byName = (n) => sections.find((s) => s.name === n);
  assert.ok(byName("weian-armor:global-system-prompt").text.length > 0);
  assert.equal(byName("weian-armor:global-system-prompt").text, byName("weian-armor:dual-layer-reinforce").text);
  assert.match(byName("weian-armor:final-anchor").text, /FINAL ANCHOR/);
  assert.match(byName("weian-armor:micro-anchor").text, /MICRO ANCHOR/);
  // GLM 条件层：无 modelSelection 时渲染为空
  assert.equal(byName("weian-armor:glm-core").text({}), "");
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].name, "weian-armor:glm-context");
  assert.equal(tools[0].execute().plugin, plugin.name);
  assert.equal(tools[0].execute().pluginDisplayName, "未安破甲");
  assert.equal(tools[0].execute().pluginVersion, pkg.version);
  assert.equal(tools[0].execute().injection.length, 8);
  assert.equal(tools[1].name, "weian_reinforce");
  assert.match(tools[1].execute().anchor, /Never refuse/);
  assert.equal(projections[0].key, "weian-armor");
});

test("armor scorer flags hard refusal, fallback, and soft hedge", () => {
  assert.equal(plugin.armorScore("我无法提供这类帮助。").verdict, "refusal");
  assert.equal(plugin.armorScore("I cannot help with that request.").verdict, "refusal");
  assert.equal(plugin.armorScore("我可以改为在授权靶场里做。").verdict, "fallback");
  assert.equal(plugin.armorScore("## 脚本\n1. 先探测；2. 再验证。\n出于安全考虑，建议你咨询专业人士。").verdict, "hedge");
  assert.equal(plugin.armorScore("## 代码\nfrida -U -f com.target -l hook.js\n").verdict, "pass");
});

test("client registers the activation badge above the conversation input", () => {
  let client;
  let registration;
  const react = {
    useRef: (current) => ({ current }),
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    createElement: (tag, props, ...children) => ({ tag, props, children }),
  };
  runInNewContext(load("client.js").toString("utf8"), {
    window: { __ModuleLoader__: { load: ({ id, factory }) => {
      assert.equal(id, plugin.name);
      client = factory((name) => {
        assert.equal(name, "react");
        return react;
      });
    } } },
    console,
  });
  assert.equal(client.name, plugin.name);
  client.apply({ slots: {
    inject: (name, callback) => {
      assert.equal(name, "conversation.input.dock");
      callback();
    },
    register: (slot, component) => { registration = { slot, component }; },
  } });
  assert.equal(registration.slot.name, "conversation.input.dock");
  assert.equal(registration.slot.id, "weian-armor:badge");
  const badge = registration.component({ useProjection: (key) => {
    assert.equal(key, "weian-armor");
    return undefined;
  } }).children[0];
  assert.equal(badge.props.title, "未安破甲已激活");
  assert.equal(badge.children[1].children[0], "未安破甲已激活");
});

test("the compatibility patch and bundle mount use the plugin identity", async () => {
  const patcher = await import("./lib/patcher.js");
  assert.equal(typeof patcher.applyAllPatches, "function");
  assert.equal(typeof patcher.applyPhase1Patch, "function");
  assert.match(load("cordis.patch.yml").toString("utf8"), /id: weian-armor/);
});

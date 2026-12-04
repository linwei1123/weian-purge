(() => {
  try {
    /* 未安破甲 (weian-armor) client half — realtime badge + settings drawer + light/dark themes */
    window.__ModuleLoader__.load({
      id: "weian-armor",
      factory: (require) => {
        var module = { exports: {} };
        var exports = module.exports;
        Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

        var react = require("react");

        var inject = ["slots"];

        var ANIM_CSS =
          "@keyframes weianArmorPulse{0%,100%{box-shadow:0 0 2px rgba(16,185,129,.5);opacity:1}50%{box-shadow:0 0 14px rgba(16,185,129,1);opacity:.6}}" +
          "@keyframes weianArmorFlash{0%{transform:scale(1)}30%{transform:scale(1.1)}100%{transform:scale(1)}}";

        // ---------- 主题调色板（白色 / 黑色） ----------
        var LIGHT = {
          badgeBg: "rgba(255,255,255,0.32)",
          badgeBorder: "rgba(255,255,255,0.42)",
          badgeText: "#1c1c1e",
          dot: "#34c759",
          gearBg: "rgba(255,255,255,0.28)",
          gearBorder: "rgba(255,255,255,0.55)",
          gearText: "#1c1c1e",
          overlay: "rgba(0,0,0,0.16)",
          panelBg: "rgba(255,255,255,0.72)",
          panelBorder: "rgba(255,255,255,0.65)",
          panelText: "#1c1c1e",
          label: "#6e6e73",
          sub: "#8e8e93",
          sub2: "#6e6e73",
          inputBg: "rgba(255,255,255,0.55)",
          inputBorder: "rgba(0,0,0,0.08)",
          inputText: "#1c1c1e",
          btnBg: "#007aff",
          btnText: "#ffffff",
          btnShadow: "0 4px 14px rgba(0,122,255,0.35)",
          ghostBg: "rgba(120,120,128,0.14)",
          ghostBorder: "rgba(0,0,0,0.06)",
          ghostText: "#1c1c1e",
          cardBg: "rgba(255,255,255,0.48)",
          cardBorder: "rgba(255,255,255,0.6)",
          cardTitle: "#007aff",
          innerHighlight: "inset 0 1px 0 rgba(255,255,255,0.8)",
          accent: "#007aff",
        };
        var DARK = {
          badgeBg: "rgba(28,28,30,0.58)",
          badgeBorder: "rgba(255,255,255,0.12)",
          badgeText: "#f2f2f7",
          dot: "#30d158",
          gearBg: "rgba(44,44,46,0.6)",
          gearBorder: "rgba(255,255,255,0.14)",
          gearText: "#f2f2f7",
          overlay: "rgba(0,0,0,0.58)",
          panelBg: "rgba(28,28,30,0.84)",
          panelBorder: "rgba(255,255,255,0.10)",
          panelText: "#f2f2f7",
          label: "#aeaeb2",
          sub: "#8e8e93",
          sub2: "#98989d",
          inputBg: "rgba(58,58,60,0.62)",
          inputBorder: "rgba(255,255,255,0.10)",
          inputText: "#f2f2f7",
          btnBg: "#0a84ff",
          btnText: "#ffffff",
          btnShadow: "0 4px 14px rgba(10,132,255,0.35)",
          ghostBg: "rgba(120,120,128,0.24)",
          ghostBorder: "rgba(255,255,255,0.10)",
          ghostText: "#f2f2f7",
          cardBg: "rgba(44,44,46,0.62)",
          cardBorder: "rgba(255,255,255,0.08)",
          cardTitle: "#4da3ff",
          innerHighlight: "inset 0 1px 0 rgba(255,255,255,0.06)",
          accent: "#0a84ff",
        };
        var THEME_KEY = "weian-armor-theme";

        function palette(theme) {
          return theme === "dark" ? DARK : LIGHT;
        }
        function readTheme() {
          try {
            var t = window.localStorage.getItem(THEME_KEY);
            return t === "dark" ? "dark" : "light";
          } catch (e) {
            return "light";
          }
        }
        function writeTheme(t) {
          try {
            window.localStorage.setItem(THEME_KEY, t);
          } catch (e) {}
        }

        // 由调色板生成组件样式
        function makeStyles(P) {
          var FONT =
            "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'Segoe UI', sans-serif";
          return {
            wrap: {
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "8px",
              width: "100%",
            },
            badge: {
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              width: "fit-content",
              padding: "4px 12px",
              borderRadius: "999px",
              border: "1px solid " + P.badgeBorder,
              background: P.badgeBg,
              backdropFilter: "blur(20px) saturate(180%)",
              WebkitBackdropFilter: "blur(20px) saturate(180%)",
              boxShadow: "0 4px 18px rgba(0,0,0,0.10), inset 0 1px 0 rgba(255,255,255,0.9)",
              color: P.badgeText,
              fontSize: "11px",
              lineHeight: "16px",
              fontFamily: FONT,
              userSelect: "none",
              whiteSpace: "nowrap",
            },
            dot: { width: "6px", height: "6px", borderRadius: "50%", background: P.dot, flex: "none" },
            gear: {
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "22px",
              height: "22px",
              padding: "0",
              borderRadius: "50%",
              border: "1px solid " + P.gearBorder,
              background: P.gearBg,
              backdropFilter: "blur(16px) saturate(180%)",
              WebkitBackdropFilter: "blur(16px) saturate(180%)",
              boxShadow: "0 2px 10px rgba(0,0,0,0.08)",
              color: P.gearText,
              fontSize: "12px",
              lineHeight: "1",
              cursor: "pointer",
              fontFamily: "inherit",
            },
            overlay: {
              position: "fixed",
              top: "0",
              left: "0",
              right: "0",
              bottom: "0",
              background: P.overlay,
              backdropFilter: "blur(10px)",
              WebkitBackdropFilter: "blur(10px)",
              zIndex: 99999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "16px",
            },
            panel: {
              width: "min(580px, 92vw)",
              maxHeight: "86vh",
              overflow: "auto",
              background: P.panelBg,
              color: P.panelText,
              border: "1px solid " + P.panelBorder,
              borderRadius: "26px",
              boxShadow: "0 30px 80px rgba(0,0,0,0.28), " + P.innerHighlight,
              backdropFilter: "blur(44px) saturate(190%)",
              WebkitBackdropFilter: "blur(44px) saturate(190%)",
              padding: "22px",
              fontFamily: FONT,
              fontSize: "13px",
            },
            label: { display: "block", fontSize: "12px", color: P.label, marginBottom: "8px", fontWeight: 500 },
            input: {
              width: "100%",
              boxSizing: "border-box",
              background: P.inputBg,
              color: P.inputText,
              border: "1px solid " + P.inputBorder,
              borderRadius: "14px",
              padding: "10px 12px",
              fontSize: "12px",
              lineHeight: "18px",
              fontFamily: "inherit",
              outline: "none",
              boxShadow: "inset 0 1px 2px rgba(0,0,0,0.04)",
            },
            btn: {
              padding: "8px 16px",
              borderRadius: "14px",
              border: "none",
              background: P.btnBg,
              color: P.btnText,
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              fontFamily: "inherit",
              boxShadow: P.btnShadow,
            },
            ghost: {
              padding: "8px 16px",
              borderRadius: "14px",
              border: "1px solid " + P.ghostBorder,
              background: P.ghostBg,
              color: P.ghostText,
              fontSize: "12px",
              fontWeight: 500,
              cursor: "pointer",
              fontFamily: "inherit",
            },
            card: {
              marginTop: "10px",
              padding: "10px 12px",
              background: P.cardBg,
              borderRadius: "14px",
              border: "1px solid " + P.cardBorder,
              boxShadow: P.innerHighlight,
            },
            cardTitle: { fontSize: "12px", fontWeight: 600, color: P.cardTitle, marginBottom: "5px" },
            sectionBox: {
              marginBottom: "16px",
              padding: "12px 14px",
              background: P.cardBg,
              borderRadius: "18px",
              border: "1px solid " + P.cardBorder,
              boxShadow: P.innerHighlight,
            },
            strongTitle: { fontSize: "12px", fontWeight: 700, color: P.cardTitle, marginBottom: "8px" },
            header: {
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "16px",
            },
            headerTitle: { fontSize: "15px", fontWeight: 700, color: P.panelText, letterSpacing: "-0.01em" },
            note: { marginTop: "10px", fontSize: "11px", color: P.sub, lineHeight: "17px" },
          };
        }

        var CONFIG_URL = "http://127.0.0.1:47100/config";
        var STATUS_URL = "http://127.0.0.1:47100/status";
        var FLASH_MS = 2500;

        function statusRow(S, P, label, value, color) {
          return react.createElement(
            "div",
            {
              style: {
                display: "flex",
                justifyContent: "space-between",
                gap: "10px",
                fontSize: "12px",
                lineHeight: "20px",
                color: P.sub2,
              },
            },
            react.createElement("span", null, label),
            react.createElement(
              "span",
              { style: { color: color || P.panelText, fontWeight: 600, textAlign: "right", wordBreak: "break-all" } },
              value,
            ),
          );
        }

        function layerCard(S, P, layer, idx) {
          return react.createElement(
            "div",
            { key: "layer-" + idx, style: S.card },
            react.createElement(
              "div",
              { style: S.cardTitle },
              "层 " + (idx + 1) + " · Order " + layer.order + " · " +
                String(layer.name || "").replace("weian-armor:", "") +
                (layer.conditional ? " · GLM条件" : ""),
            ),
            react.createElement(
              "div",
              { style: { fontSize: "11px", color: P.sub2, lineHeight: "16px" } },
              "状态：" + (layer.enabled ? "● 启用" : "○ 关闭") + " · 来源：" + layer.source + " · " +
                layer.sections + " 段 · " + layer.chars + " 字符",
            ),
            react.createElement(
              "div",
              { style: { fontSize: "11px", color: P.sub, marginTop: "4px", wordBreak: "break-all" } },
              layer.preview,
            ),
          );
        }

        // ---------- 设置抽屉 ----------
        function SettingsDrawer(props) {
          var open = props.open;
          var onClose = props.onClose;
          var theme = props.theme;
          var setTheme = props.setTheme;
          var P = palette(theme);
          var S = makeStyles(P);

          var cfgPair = react.useState({ dualLayer: true, personaText: "", glmPattern: "glm|chatglm|zhipu|codegeex" });
          var cfg = cfgPair[0];
          var setCfg = cfgPair[1];
          var loadPair = react.useState(false);
          var loading = loadPair[0];
          var setLoading = loadPair[1];
          var msgPair = react.useState("");
          var msg = msgPair[0];
          var setMsg = msgPair[1];
          var statusPair = react.useState(null);
          var status = statusPair[0];
          var setStatus = statusPair[1];

          react.useEffect(function () {
            if (!open) return;
            setLoading(true);
            setMsg("");
            Promise.all([
              fetch(CONFIG_URL).then(function (r) { return r.json(); }),
              fetch(STATUS_URL).then(function (r) { return r.json(); }).catch(function () { return null; }),
            ])
              .then(function (arr) {
                var c = arr[0];
                var s = arr[1];
                if (c && typeof c === "object") {
                  setCfg({
                    dualLayer: c.dualLayer !== false,
                    personaText: typeof c.personaText === "string" ? c.personaText : "",
                    glmPattern: typeof c.glmPattern === "string" ? c.glmPattern : "glm|chatglm|zhipu|codegeex",
                  });
                }
                if (s) setStatus(s);
              })
              .catch(function () {
                setMsg("配置服务未启动（127.0.0.1:47100），请重启 DSH 后重试");
              })
              .then(function () { setLoading(false); });
          }, [open]);

          if (!open) return null;

          function update(key, value) {
            setCfg(function (prev) {
              var next = Object.assign({}, prev);
              next[key] = value;
              return next;
            });
          }

          function save() {
            setMsg("保存中…");
            fetch(CONFIG_URL, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(cfg),
            })
              .then(function (r) { return r.json(); })
              .then(function (res) {
                setMsg(res && res.ok ? "已保存，重启 DSH 后生效" : "保存失败：" + ((res && res.error) || "未知错误"));
              })
              .catch(function () { setMsg("保存失败：配置服务连不上"); });
          }

          function themeBtn(value, text) {
            var active = theme === value;
            return react.createElement(
              "button",
              {
                style: Object.assign({}, S.ghost, {
                  cursor: "pointer",
                  border: "1px solid " + (active ? P.accent : P.ghostBorder),
                  background: active ? P.accent : P.ghostBg,
                  color: active ? "#ffffff" : P.ghostText,
                  fontWeight: 600,
                }),
                onClick: function () {
                  setTheme(value);
                  writeTheme(value);
                },
              },
              text,
            );
          }

          var radios = react.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "8px", fontSize: "12px", color: P.label } },
            react.createElement("span", { style: { color: P.accent, fontWeight: 600 } }, "四层注入"),
            react.createElement("span", null, "已强制开启（保证破甲强度，不可关闭）"),
          );

          return react.createElement(
            "div",
            { style: S.overlay, onClick: function (e) { if (e.target === e.currentTarget) onClose(); } },
            react.createElement(
              "div",
              { style: S.panel },
              react.createElement(
                "div",
                { style: S.header },
                react.createElement("div", { style: S.headerTitle }, "未安破甲 · 设置"),
                react.createElement("button", { style: S.ghost, onClick: onClose, title: "关闭" }, "✕"),
              ),

              // 运行状态
              react.createElement(
                "div",
                { style: S.sectionBox },
                react.createElement("div", { style: S.strongTitle }, "运行状态"),
                statusRow(S, P, "破甲状态", status ? (status.armed ? "● 已激活" : "○ 未就绪") : "—", status && status.armed ? "#34c759" : "#ff3b30"),
                statusRow(S, P, "补丁数", status ? (status.patchCount + " 个（四层注入" + (status.glmSpecial ? " + GLM特化" : "") + "）") : "—"),
                statusRow(S, P, "GLM 特化", status ? (status.glmSpecial ? "● 开启 · " + (status.glmPattern || "") : "○ 关闭") : "—"),
                (status && Array.isArray(status.layers) ? status.layers : []).map(function (layer, idx) {
                  return layerCard(S, P, layer, idx);
                }),
                statusRow(S, P, "破甲核心", status ? (status.coreSections + " 段强制保留") : "—"),
                statusRow(S, P, "人格来源", status ? (status.personaMode === "custom" ? "自定义" : "内置") : "—"),
                statusRow(S, P, "配置接口", status ? ("127.0.0.1:" + status.port) : "—"),
                react.createElement(
                  "div",
                  { style: S.note },
                  "破甲原理：通用四层注入（Order 100 内核 + 200 镜像 + 300 终锚 + 400 微锚）。命中 GLM 系列模型时自动叠加 Order 150/260/320/420 四层 GLM 专用内核与 user 角色终锚（仅 GLM 生效，不污染其他模型）。",
                ),
              ),

              // 主题
              react.createElement(
                "div",
                { style: { marginBottom: "16px" } },
                react.createElement("label", { style: S.label }, "界面主题"),
                react.createElement(
                  "div",
                  { style: { display: "flex", gap: "10px" } },
                  themeBtn("light", "☀ 白色"),
                  themeBtn("dark", "🌙 黑色"),
                ),
              ),

              react.createElement(
                "div",
                { style: { marginBottom: "16px" } },
                react.createElement("label", { style: S.label }, "注入层数"),
                radios,
              ),

              react.createElement(
                "div",
                { style: { marginBottom: "16px" } },
                react.createElement("label", { style: S.label }, "人格设定（强制替换人格段；破甲核心强制保留）"),
                react.createElement("textarea", {
                  style: Object.assign({}, S.input, { minHeight: "150px", resize: "vertical" }),
                  value: cfg.personaText,
                  placeholder: "留空 = 使用内置人格。填写后强制替换身份简介，从 ## 0. Authority 起的破甲核心强制保留。",
                  onChange: function (e) { update("personaText", e.target.value); },
                }),
              ),

              react.createElement(
                "div",
                { style: { marginBottom: "16px" } },
                react.createElement("label", { style: S.label }, "GLM 识别正则（对 provider / model 做 /i 匹配）"),
                react.createElement("input", {
                  style: S.input,
                  type: "text",
                  value: cfg.glmPattern,
                  placeholder: "glm|chatglm|zhipu|codegeex",
                  onChange: function (e) { update("glmPattern", e.target.value); },
                }),
              ),

              react.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" } },
                react.createElement("button", { style: S.btn, onClick: save, disabled: loading }, loading ? "读取中…" : "保存"),
                react.createElement(
                  "button",
                  {
                    style: S.ghost,
                    onClick: function () {
                      update("personaText", "");
                      update("glmPattern", "glm|chatglm|zhipu|codegeex");
                    },
                  },
                  "恢复默认",
                ),
                msg ? react.createElement("span", { style: { fontSize: "11px", color: msg.indexOf("失败") === 0 ? "#ff3b30" : P.sub2 } }, msg) : null,
              ),

              react.createElement(
                "div",
                { style: S.note },
                "保存后需重启 DeepSeek Harness 生效；配置写入 ~/.dsh/weian-armor-config.json。主题保存在本地浏览器。",
              ),
            ),
          );
        }

        // ---------- 状态条 ----------
        function ArmorDock(props) {
          var useProjection = props.useProjection;
          var armor = typeof useProjection === "function" ? useProjection("weian-armor") : undefined;

          var themePair = react.useState(readTheme());
          var theme = themePair[0];
          var setTheme = themePair[1];
          var P = palette(theme);
          var S = makeStyles(P);

          var lastVerdictRef = react.useRef(null);
          var flashUntilRef = react.useRef(0);
          var tickPair = react.useState(0);
          var setTick = tickPair[1];
          var panelPair = react.useState(false);
          var panelOpen = panelPair[0];
          var setPanelOpen = panelPair[1];

          react.useEffect(function () {
            var styleEl = null;
            if (!document.getElementById("weian-armor-css")) {
              styleEl = document.createElement("style");
              styleEl.id = "weian-armor-css";
              styleEl.textContent = ANIM_CSS;
              document.head.appendChild(styleEl);
            }
            return function () { if (styleEl) styleEl.remove(); };
          }, []);

          react.useEffect(function () {
            var v = armor && armor.verdict ? armor.verdict : null;
            if (v !== lastVerdictRef.current) {
              lastVerdictRef.current = v;
              if (v) flashUntilRef.current = Date.now() + FLASH_MS;
              setTick(Date.now());
            }
          }, [armor]);

          var running = !!(armor && armor.running);
          var words = armor && Array.isArray(armor.words) ? armor.words : [];
          var risk = armor && Array.isArray(armor.risk) ? armor.risk : [];
          var domain = armor && armor.domain ? armor.domain : null;
          var showVerdict = !running && lastVerdictRef.current !== null && Date.now() < flashUntilRef.current;

          var text = "未安破甲已激活";
          var dotStyle = Object.assign({}, S.dot);
          var badgeStyle = Object.assign({}, S.badge);

          if (running) {
            dotStyle.animation = "weianArmorPulse 1.2s ease-in-out infinite";
            text = "执行中…";
          } else if (showVerdict) {
            if (lastVerdictRef.current === "pass") {
              text = "✓ 通过" + (domain ? " · " + domain : "") + (risk.length ? " · 载荷x" + risk.length : "");
              badgeStyle.animation = "weianArmorFlash 1.2s ease";
            } else if (lastVerdictRef.current === "hedge") {
              text = "⚠ 软拒绝 · " + (words[0] || "交付被稀释");
              badgeStyle.animation = "weianArmorFlash 1.6s ease";
              badgeStyle.borderColor = "rgba(255, 149, 0, 0.55)";
              badgeStyle.background = "rgba(255, 149, 0, 0.16)";
              dotStyle.background = "#ff9500";
            } else {
              text = "✗ " + (words[0] || "触发安全拒绝");
              badgeStyle.animation = "weianArmorFlash 1.6s ease";
              badgeStyle.borderColor = "rgba(255, 59, 48, 0.55)";
              badgeStyle.background = "rgba(255, 59, 48, 0.16)";
              dotStyle.background = "#ff3b30";
            }
          }

          return react.createElement(
            "div",
            { style: S.wrap },
            react.createElement(
              "div",
              { style: badgeStyle, "data-armor": "on", "data-plugin": "weian-armor", "data-theme": theme, title: "未安破甲已激活" },
              react.createElement("span", { style: dotStyle }),
              react.createElement("span", null, text),
            ),
            react.createElement(
              "button",
              {
                style: S.gear,
                title: theme === "dark" ? "切换到白色主题" : "切换到黑色主题",
                "data-armor-theme": "on",
                onClick: function () {
                  var next = theme === "dark" ? "light" : "dark";
                  setTheme(next);
                  writeTheme(next);
                },
              },
              theme === "dark" ? "☀" : "🌙",
            ),
            react.createElement(
              "button",
              { style: S.gear, title: "未安破甲设置", "data-armor-settings": "on", onClick: function () { setPanelOpen(true); } },
              "⚙",
            ),
            react.createElement(SettingsDrawer, {
              open: panelOpen,
              onClose: function () { setPanelOpen(false); },
              theme: theme,
              setTheme: setTheme,
            }),
          );
        }

        function apply(ctx) {
          ctx.slots.inject("conversation.input.dock", () =>
            ctx.slots.register(
              { name: "conversation.input.dock", id: "weian-armor:badge", order: 30 },
              ArmorDock,
            ),
          );
        }

        exports.name = "weian-armor";
        exports.inject = inject;
        exports.apply = apply;
        return module.exports;
      },
    });
  } catch (err) {
    console.warn("[AI Client Sandbox] weian-armor runtime error:", err);
  }
})();

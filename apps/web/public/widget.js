/**
 * Workforce AI — embeddable web chat widget.
 *
 * Usage:
 *   <script async src="https://your-host/widget.js" data-widget="w_abc123…"></script>
 *
 * Renders a floating launcher + chat panel in the bottom-right. Talks to
 * /api/widget/<key>/config and /api/widget/<key>/chat on the origin that
 * served this script. Streams assistant responses.
 */
(function () {
  "use strict";
  var current = document.currentScript;
  if (!current) return;
  var key = current.getAttribute("data-widget");
  if (!key) return;
  var host = new URL(current.src).origin;

  var config = null;
  var open = false;
  var messages = [];
  var visitorId = (function () {
    try {
      var k = "wfai_vid_" + key;
      var v = localStorage.getItem(k);
      if (!v) {
        v = "v_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        localStorage.setItem(k, v);
      }
      return v;
    } catch (_) { return "v_anon"; }
  })();

  var root, launcher, panel, body, input, form, sendBtn;

  function el(tag, props, children) {
    var node = document.createElement(tag);
    if (props) for (var k in props) {
      if (k === "style") Object.assign(node.style, props[k]);
      else if (k.startsWith("on")) node.addEventListener(k.substring(2), props[k]);
      else node.setAttribute(k, props[k]);
    }
    (children || []).forEach(function (c) {
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }

  function mount() {
    var accent = config.accent_color || "#111827";
    root = el("div", { style: { all: "initial", position: "fixed", right: "20px", bottom: "20px", zIndex: "2147483000", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" } });

    // Launcher
    launcher = el("button",
      { style: {
          width: "56px", height: "56px", borderRadius: "28px", border: "none", cursor: "pointer",
          background: accent, color: "white", boxShadow: "0 6px 20px rgba(0,0,0,0.18)",
          display: "grid", placeItems: "center", fontSize: "22px",
        },
        "aria-label": "Open chat",
        onclick: toggle,
      },
      ["💬"]
    );

    // Panel
    panel = el("div",
      { style: {
          position: "absolute", right: "0", bottom: "70px",
          width: "360px", maxWidth: "calc(100vw - 32px)",
          height: "520px", maxHeight: "calc(100vh - 120px)",
          background: "white", color: "#111827",
          borderRadius: "16px", boxShadow: "0 20px 60px rgba(0,0,0,0.25)",
          display: "none", flexDirection: "column", overflow: "hidden",
        } }
    );

    var header = el("div",
      { style: { padding: "14px 16px", background: accent, color: "white", fontWeight: "600", display: "flex", justifyContent: "space-between", alignItems: "center" } },
      [
        el("span", null, [config.name || "AI Assistant"]),
        el("button",
          { style: { background: "transparent", border: "none", color: "white", fontSize: "18px", cursor: "pointer" }, onclick: toggle, "aria-label": "Close" },
          ["×"]
        ),
      ]
    );

    body = el("div", { style: { flex: "1", overflowY: "auto", padding: "12px 14px", fontSize: "14px", lineHeight: "1.4" } });

    input = el("input",
      { type: "text", placeholder: "Type a message…",
        style: { flex: "1", padding: "10px 12px", border: "1px solid #e5e7eb", borderRadius: "8px", fontSize: "14px", outline: "none" } }
    );
    sendBtn = el("button",
      { type: "submit", style: { padding: "10px 14px", background: accent, color: "white", border: "none", borderRadius: "8px", cursor: "pointer", fontSize: "14px" } },
      ["Send"]
    );
    form = el("form",
      { style: { padding: "12px 14px", borderTop: "1px solid #e5e7eb", display: "flex", gap: "8px" },
        onsubmit: function (e) { e.preventDefault(); send(); } },
      [input, sendBtn]
    );
    var footer = el("div",
      { style: { padding: "6px 14px 10px", fontSize: "11px", color: "#6b7280", textAlign: "center" } },
      ["Powered by Workforce AI"]
    );

    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(form);
    panel.appendChild(footer);

    root.appendChild(panel);
    root.appendChild(launcher);
    document.body.appendChild(root);

    pushMessage("assistant", config.welcome_message || "Hi! How can I help?");
  }

  function toggle() {
    open = !open;
    panel.style.display = open ? "flex" : "none";
    if (open) input.focus();
  }

  function pushMessage(role, text) {
    messages.push({ role: role, content: text });
    var wrap = el("div",
      { style: { display: "flex", justifyContent: role === "user" ? "flex-end" : "flex-start", margin: "6px 0" } }
    );
    var bubble = el("div",
      { style: {
          maxWidth: "80%", padding: "8px 12px", borderRadius: "12px",
          background: role === "user" ? (config.accent_color || "#111827") : "#f3f4f6",
          color: role === "user" ? "white" : "#111827",
          whiteSpace: "pre-wrap", wordWrap: "break-word",
        } },
      [text || ""]
    );
    wrap.appendChild(bubble);
    body.appendChild(wrap);
    body.scrollTop = body.scrollHeight;
    return bubble;
  }

  async function send() {
    var text = input.value.trim();
    if (!text) return;
    input.value = "";
    input.disabled = true; sendBtn.disabled = true;
    pushMessage("user", text);
    var assistantBubble = pushMessage("assistant", "");
    try {
      var res = await fetch(host + "/api/widget/" + key + "/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: messages, visitor_id: visitorId }),
      });
      if (!res.ok || !res.body) {
        var err = await res.json().catch(function () { return {}; });
        assistantBubble.textContent = err.error === "rate_limited"
          ? "You're sending messages too quickly. Try again in a bit."
          : "Sorry, something went wrong.";
        return;
      }
      var reader = res.body.getReader();
      var decoder = new TextDecoder();
      var acc = "";
      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        acc += decoder.decode(chunk.value, { stream: true });
        assistantBubble.textContent = acc;
        body.scrollTop = body.scrollHeight;
      }
      // Replace the empty assistant placeholder in messages with the full reply.
      messages[messages.length - 1] = { role: "assistant", content: acc };
    } catch (e) {
      assistantBubble.textContent = "Network error.";
    } finally {
      input.disabled = false; sendBtn.disabled = false;
      input.focus();
    }
  }

  async function init() {
    try {
      var r = await fetch(host + "/api/widget/" + key + "/config");
      if (!r.ok) return;
      config = await r.json();
      mount();
    } catch (_) { /* silent */ }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

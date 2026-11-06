import "server-only";
import { courseBackgrounds, prepareThemes } from "@courseforge/design";
import type { Course } from "@courseforge/schema";
import { mediaUrls, rewrite } from "../export";
import { playerFiles } from "../live-packages";

/*
 * The inline course preview for MCP Apps hosts (Claude, Claude Desktop, VS Code
 * Copilot, Goose…). `preview_course` points at this ui:// resource; the host
 * renders it in a sandboxed iframe. The app does the MCP Apps handshake
 * (ui/initialize), waits for the tool result, then asks for the course through
 * the app-only `get_course_preview` tool (so the full course never enters the
 * model's context) and boots the real export player from this server, as live
 * LMS packages do. Hosts without MCP Apps just get the tool's text.
 * Spec: modelcontextprotocol/ext-apps, specification 2026-01-26.
 */

export const PREVIEW_URI = "ui://courseforge/course-preview.html";
export const APP_MIME = "text/html;profile=mcp-app";

/** Where the app may load from: this server (player, pictures, fonts) and Google Fonts (brand kits). */
export function previewCsp(publicUrl: string) {
  const origin = new URL(publicUrl).origin;
  return { resourceDomains: [origin, "https://fonts.googleapis.com", "https://fonts.gstatic.com"], connectDomains: [origin], frameDomains: ["https://www.youtube-nocookie.com", "https://www.youtube.com", "https://player.vimeo.com"] };
}

/** What the app needs to play a course: media as absolute URLs, prepared themes and the player files. */
export async function previewPayload(course: Course, publicUrl: string) {
  const map = new Map([...mediaUrls(course)].map((u) => [u, publicUrl + u]));
  const c = rewrite(course, map) as Course;
  return { course: c, themes: prepareThemes(c.theme, courseBackgrounds(c)), player: await playerFiles() };
}

export function previewAppHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>CourseForge preview</title>
<style>
  html, body { margin: 0; }
  .cfp-msg { font: 0.95rem/1.5 system-ui, sans-serif; color: #3a3f4b; max-width: 30rem; margin: 0 auto; padding: 4rem 1.5rem; text-align: center; }
  .cfp-msg[role="alert"] { color: #9b1c1c; }
  .cfp-bar { position: fixed; inset-block-end: 12px; inset-inline-end: 12px; z-index: 2147483000; display: flex; gap: 4px; padding: 4px; border-radius: 999px; background: rgb(20 22 28 / 0.82); box-shadow: 0 6px 20px -6px rgb(0 0 0 / 0.4); }
  .cfp-bar button { font: 600 12.5px/1 system-ui, sans-serif; color: #fff; background: transparent; border: 0; border-radius: 999px; padding: 8px 12px; cursor: pointer; }
  .cfp-bar button:hover, .cfp-bar button:focus-visible { background: rgb(255 255 255 / 0.16); outline: none; }
  .cfp-bar button:focus-visible { box-shadow: 0 0 0 2px #fff; }
</style>
</head>
<body>
<div id="root"><p class="cfp-msg" role="status">Loading the course preview…</p></div>
<script>
(function () {
  var nextId = 1, pending = {}, host = {}, booted = false, args = null, mode = "inline";
  var INLINE_HEIGHT = 680;
  function send(msg) { window.parent.postMessage(msg, "*"); }
  function request(method, params) {
    var id = nextId++;
    send({ jsonrpc: "2.0", id: id, method: method, params: params || {} });
    return new Promise(function (resolve, reject) { pending[id] = { resolve: resolve, reject: reject }; });
  }
  function notify(method, params) { send({ jsonrpc: "2.0", method: method, params: params || {} }); }
  function show(text, alert) {
    var p = document.createElement("p");
    p.className = "cfp-msg";
    p.setAttribute("role", alert ? "alert" : "status");
    p.textContent = text;
    var root = document.getElementById("root");
    root.innerHTML = "";
    root.appendChild(p);
  }
  function size() { if (mode === "inline") notify("ui/notifications/size-changed", { width: document.documentElement.clientWidth, height: INLINE_HEIGHT }); }
  function textOf(result) { return ((result && result.content) || []).filter(function (c) { return c.type === "text"; }).map(function (c) { return c.text; }).join("\\n"); }

  function toolbar(editorUrl) {
    var modes = (host.hostContext && host.hostContext.availableDisplayModes) || [];
    var bar = document.createElement("div");
    bar.className = "cfp-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Preview");
    if (modes.indexOf("fullscreen") >= 0) {
      var full = document.createElement("button");
      full.type = "button";
      full.textContent = "Full screen";
      full.onclick = function () {
        request("ui/request-display-mode", { mode: mode === "fullscreen" ? "inline" : "fullscreen" }).then(function (r) {
          mode = (r && r.mode) || mode;
          full.textContent = mode === "fullscreen" ? "Exit full screen" : "Full screen";
          size();
        }, function () {});
      };
      bar.appendChild(full);
    }
    if (editorUrl) {
      var edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Open in editor";
      edit.onclick = function () { request("ui/open-link", { url: editorUrl }).catch(function () {}); };
      bar.appendChild(edit);
    }
    if (bar.childNodes.length) document.body.appendChild(bar);
  }

  function boot(info) {
    if (booted || !info || !info.course_id) return;
    booted = true;
    request("tools/call", { name: "get_course_preview", arguments: { course_id: info.course_id } }).then(function (r) {
      if (!r || r.isError || !r.structuredContent) throw new Error(textOf(r) || "The course couldn't be loaded.");
      var p = r.structuredContent;
      var data = document.createElement("script");
      data.id = "cf-course";
      data.type = "application/json";
      data.textContent = JSON.stringify({ course: p.course, themes: p.themes }).replace(/</g, "\\\\u003c");
      document.head.appendChild(data);
      if (info.lesson_id) location.hash = "#/lesson/" + info.lesson_id;
      var css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = p.player.css;
      css.onload = css.onerror = function () {
        document.getElementById("root").innerHTML = "";
        var js = document.createElement("script");
        js.src = p.player.js;
        js.onerror = function () { show("The player couldn't be loaded from " + new URL(p.player.js).host + ".", true); };
        document.body.appendChild(js);
        toolbar(info.editor_url);
      };
      document.head.appendChild(css);
    }).catch(function (e) { show((e && e.message) || "The course couldn't be loaded.", true); });
  }

  window.addEventListener("message", function (e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m || m.jsonrpc !== "2.0") return;
    if (m.id !== undefined && !m.method && pending[m.id]) {
      var h = pending[m.id];
      delete pending[m.id];
      if (m.error) h.reject(new Error(m.error.message || "Request failed")); else h.resolve(m.result);
      return;
    }
    switch (m.method) {
      case "ui/notifications/tool-input":
        args = (m.params && m.params.arguments) || null;
        break;
      case "ui/notifications/tool-result": {
        var r = m.params || {};
        if (r.isError) { show(textOf(r) || "The preview couldn't be made.", true); break; }
        boot(r.structuredContent || args);
        break;
      }
      case "ui/notifications/tool-cancelled":
        if (!booted) show("The preview was cancelled.");
        break;
      case "ui/notifications/host-context-changed":
        host.hostContext = Object.assign({}, host.hostContext, m.params);
        if (m.params && m.params.displayMode) { mode = m.params.displayMode; size(); }
        break;
      case "ui/resource-teardown":
        if (m.id !== undefined) send({ jsonrpc: "2.0", id: m.id, result: {} });
        break;
      default:
        if (m.id !== undefined && m.method) send({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
    }
  });

  request("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: "CourseForge preview", version: "1.0.0" },
    clientInfo: { name: "CourseForge preview", version: "1.0.0" },
    appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    capabilities: {}
  }).then(function (r) {
    host = r || {};
    if (host.hostContext && host.hostContext.displayMode) mode = host.hostContext.displayMode;
    notify("ui/notifications/initialized", {});
    size();
  }, function () { show("This preview needs an app that supports MCP Apps.", true); });
})();
</script>
</body>
</html>
`;
}

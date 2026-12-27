import { escapeAttr } from "./escape";
import { PUBLIC_URL } from "./public-url";

export const liveCourseUrl = (token: string) => `${PUBLIC_URL}/api/live/${token}/course`;
export const liveEventsUrl = (token: string) => `${PUBLIC_URL}/api/live/${token}/events`;

/**
 * The page that starts a published course from this server: it fetches the course for its token, then the player, and
 * says so plainly when it can't. Share links open it here; a live LMS package carries it into the LMS.
 */
export function loaderHtml({ title, token, config, kind, offline = "Check your internet connection, then try again.", elsewhere = false, nonce }: { title: string; token: string; config: object; kind: string; offline?: string; /** Opened from another site (an LMS). */ elsewhere?: boolean; /** The page has a content security policy (page-policy.ts), and this is its one-time nonce. */ nonce?: string }) {
  const lms = JSON.stringify(config).replace(/</g, "\\u003c");
  const src = JSON.stringify(liveCourseUrl(token));
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
${elsewhere ? "" : `    <meta name="robots" content="noindex" />\n`}${nonce ? `    <meta name="cf-code-frame" content="/code-frame.html" />\n` : ""}    <meta name="generator" content="Carmia (${escapeAttr(kind)})" />
    <title>${escapeAttr(title)}</title>
    <script id="cf-lms" type="application/json">${lms}</script>
    <style>
      :root { color-scheme: light dark; }
      .cf-live-msg { font: 1rem/1.5 system-ui, sans-serif; max-width: 34rem; margin: 18vh auto 0; padding: 0 1.5rem; }
      .cf-live-msg h1 { font-size: 1.375rem; margin: 0 0 0.5rem; }
      .cf-live-msg button { font: inherit; margin-top: 1rem; padding: 0.5rem 1.1rem; border-radius: 0.5rem; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; }
    </style>
  </head>
  <body>
    <div id="root"><p class="cf-live-msg" role="status">Loading the course…</p></div>
    <script${nonce ? ` nonce="${escapeAttr(nonce)}"` : ""}>
      (function () {
        var root = document.getElementById("root");
        function fail(message) {
          var box = document.createElement("div");
          box.className = "cf-live-msg";
          box.setAttribute("role", "alert");
          var h = document.createElement("h1");
          h.textContent = "This course couldn't load";
          var p = document.createElement("p");
          p.textContent = message;
          var b = document.createElement("button");
          b.type = "button";
          b.textContent = "Try again";
          b.onclick = function () { location.reload(); };
          box.appendChild(h); box.appendChild(p); box.appendChild(b);
          root.innerHTML = "";
          root.appendChild(box);
        }
        var offline = ${JSON.stringify(offline).replace(/</g, "\\u003c")};
        fetch(${src}, { cache: "no-store", credentials: "${elsewhere ? "omit" : "same-origin"}" })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw { shown: j && j.error }; return j; }); })
          .then(function (j) {
            var data = document.createElement("script");
            data.id = "cf-course";
            data.type = "application/json";
            data.textContent = JSON.stringify({ course: j.course, themes: j.themes, live: j.live }).replace(/</g, "\\\\u003c");
            document.head.appendChild(data);
            var css = document.createElement("link");
            css.rel = "stylesheet";
            css.href = j.player.css;
            css.onload = css.onerror = function () {
              var js = document.createElement("script");
              js.src = j.player.js;
              js.onerror = function () { fail(offline); };
              document.body.appendChild(js);
            };
            document.head.appendChild(css);
          })
          .catch(function (e) { fail((e && e.shown) || offline); });
      })();
    </script>
  </body>
</html>
`;
}

// Stand-in mail server (SMTP on :4625) and Slack webhook (HTTP on :4626) for notification tests.
//   node tests/mock-notify.mjs
// GET http://127.0.0.1:4626/__received → { mail: [{ to, raw }], slack: [body] }; POST /__reset clears.
import { createServer as tcp } from "node:net";
import { createServer as http } from "node:http";

const mail = [];
const slack = [];

tcp((sock) => {
  let to = [];
  let data = null;
  let buf = "";
  const say = (s) => sock.write(`${s}\r\n`);
  say("220 mock ESMTP");
  sock.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    for (;;) {
      if (data !== null) {
        const end = buf.indexOf("\r\n.\r\n");
        if (end < 0) return;
        data += buf.slice(0, end);
        buf = buf.slice(end + 5);
        mail.push({ to, raw: data });
        data = null;
        to = [];
        say("250 OK queued");
        continue;
      }
      const nl = buf.indexOf("\r\n");
      if (nl < 0) return;
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 2);
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === "EHLO" || cmd === "HELO") say("250 mock");
      else if (cmd === "MAIL") say("250 OK");
      else if (cmd === "RCPT") (to.push(line.replace(/^RCPT TO:\s*<?|>.*$/gi, "")), say("250 OK"));
      else if (cmd === "DATA") ((data = ""), say("354 go ahead"));
      else if (cmd === "QUIT") (say("221 bye"), sock.end());
      else say("250 OK");
    }
  });
  sock.on("error", () => {});
}).listen(4625, "127.0.0.1");

http((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.url === "/__received") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ mail, slack }));
    if (req.url === "/__reset") return ((mail.length = 0), (slack.length = 0), res.writeHead(204).end());
    if (req.method === "POST" && req.url?.startsWith("/hook")) {
      slack.push(JSON.parse(body || "{}"));
      return res.writeHead(200).end("ok");
    }
    res.writeHead(404).end();
  });
}).listen(4626, "127.0.0.1");

console.log("mock mail on :4625, mock Slack on :4626");

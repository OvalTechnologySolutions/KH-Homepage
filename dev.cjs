const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const localEnv = path.join(require("node:os").homedir(), ".config/kobehouse/local.env");
if (!process.env.UPLOAD_PASSWORD && fs.existsSync(localEnv)) process.loadEnvFile(localEnv);
const uploadSession = require("./api/upload-session");
const beats = require("./api/beats");
const local = !process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID
  ? require("./lib/local.cjs") : null;
const port = Number(process.env.PORT || 8080);
const types = new Map([
  ["/", "text/html"], ["/index.html", "text/html"], ["/app.js", "text/javascript"],
  ["/styles.css", "text/css"], ["/assets/kobehouse_bw.jpeg", "image/jpeg"]
]);

http.createServer(async (req, res) => {
  const route = req.url.split("?")[0];
  if (local) res.setHeader("X-KH-Storage", "local");
  if (local && route.startsWith("/local-media/")) return local(req, res, route);
  if (route === "/api/upload-session" || route === "/api/beats") {
    try {
      let body = "";
      for await (const chunk of req.setEncoding("utf8")) {
        body += chunk;
        if (body.length > 262144) return res.writeHead(413).end();
      }
      req.body = JSON.parse(body || "{}");
    } catch {
      return res.writeHead(400).end();
    }
    return route === "/api/beats" ? beats(req, res) : uploadSession(req, res);
  }
  if (!types.has(route)) return res.writeHead(404).end();
  res.setHeader("Content-Type", types.get(route));
  fs.createReadStream(path.join(__dirname, route === "/" ? "index.html" : route)).pipe(res);
}).listen(port, "127.0.0.1", () => console.log("http://localhost:" + port));

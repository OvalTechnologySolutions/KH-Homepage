const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const storage = require("../lib/storage");

test("Blob SDK scopes direct uploads and makes conditional catalog writes", async t => {
  let limits, writeHeaders;
  const api = http.createServer(async (req, res) => {
    if (req.url.startsWith("/catalog")) {
      const current = req.url.includes("download");
      res.setHeader("etag", current ? "v1" : "old");
      return res.end(current ? "[]" : "[{}]");
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/signed-token") {
      limits = JSON.parse(body);
      const delegationToken = Buffer.from(body).toString("base64url") + ".mock";
      return res.end(JSON.stringify({ delegationToken, clientSigningToken: "mock", validUntil: limits.validUntil }));
    }
    if (req.method === "PUT") writeHeaders = req.headers;
    const url = "http://127.0.0.1:" + api.address().port + "/catalog";
    res.end(JSON.stringify({ url, downloadUrl: url + "?download=1", etag: "v1" }));
  });
  await new Promise(resolve => api.listen(0, "127.0.0.1", resolve));
  t.after(() => api.close());
  process.env.VERCEL_BLOB_API_URL = "http://127.0.0.1:" + api.address().port;
  process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_example_test";
  const path = "kobehouse/media/test.mp3";
  const url = new URL(await storage.prepare(path, "audio/mpeg", 1024));
  assert.equal(url.searchParams.get("pathname"), path);
  assert.equal(url.href.includes(process.env.BLOB_READ_WRITE_TOKEN), false);
  assert.deepEqual(limits.operations, ["put"]);
  assert.deepEqual(limits.allowedContentTypes, ["audio/mpeg"]);
  assert.equal(limits.maximumSizeInBytes, 1024);
  assert.deepEqual(await storage.read(), { tracks: [], version: "v1" });
  await storage.write([], null);
  assert.equal(writeHeaders["x-allow-overwrite"], "0");
  await storage.write([], "v1");
  assert.equal(writeHeaders["x-if-match"], "v1");
});

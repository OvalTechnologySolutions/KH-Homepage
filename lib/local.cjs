// Loopback development only. Production functions always use Vercel Blob.
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
const { basename, join } = require("node:path");
const storage = require("./storage");
const root = process.env.KH_DATA_DIR || join(__dirname, "../.data");
fs.mkdirSync(root, { recursive: true });
const index = join(root, "catalog.json");
const grants = new Map();
const file = path => join(root, basename(path));
console.log("Local development storage only. Configure BLOB_READ_WRITE_TOKEN for Vercel Blob.");

function read() {
  return fs.existsSync(index) ? JSON.parse(fs.readFileSync(index, "utf8")) : { tracks: [], version: null };
}
storage.read = read;
storage.write = (tracks, version) => {
  if (version !== read().version) throw new Error("Another version already exists");
  fs.writeFileSync(index + ".tmp", JSON.stringify({ tracks, version: randomUUID() }));
  fs.renameSync(index + ".tmp", index);
};
storage.prepare = (path, type, size) => {
  const grant = randomUUID();
  grants.set(grant, { path, type, size, expires: Date.now() + 900000 });
  return "/local-media/" + grant;
};
storage.inspect = path => ({
  pathname: path, url: "/local-media/" + basename(path),
  size: fs.statSync(file(path)).size, contentType: fs.readFileSync(file(path) + ".type", "utf8")
});
storage.remove = async path => {
  fs.unlinkSync(file(path));
  fs.unlinkSync(file(path) + ".type");
};

module.exports = async (req, res, route) => {
  const key = route.slice("/local-media/".length);
  if (req.method === "PUT") {
    const grant = grants.get(key);
    grants.delete(key);
    if (!grant || grant.expires < Date.now() || req.headers["content-type"] !== grant.type ||
        Number(req.headers["content-length"]) !== grant.size) return res.writeHead(403).end();
    try {
      await require("node:stream/promises").pipeline(req, fs.createWriteStream(file(grant.path), {flags:"wx"}));
      fs.writeFileSync(file(grant.path) + ".type", grant.type);
      return res.writeHead(201).end();
    } catch { return res.writeHead(400).end(); }
  }
  if (!/^[a-f0-9-]{36}\.[a-z0-9]+$/.test(key) || !fs.existsSync(file(key) + ".type")) {
    return res.writeHead(404).end();
  }
  const { size, contentType } = storage.inspect(key);
  res.setHeader("Content-Type", contentType);
  res.setHeader("Accept-Ranges", "bytes");
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  const start = range ? Number(range[1]) : 0;
  const end = Math.min(size - 1, range?.[2] ? Number(range[2]) : size - 1);
  if (start > end) return res.writeHead(416).end();
  if (range) {
    res.statusCode = 206;
    res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  res.setHeader("Content-Length", end - start + 1);
  fs.createReadStream(file(key), { start, end }).pipe(res);
};

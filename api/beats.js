const { BlobPreconditionFailedError } = require("@vercel/blob");
const { randomUUID } = require("node:crypto");
const { valid } = require("../lib/session");
const storage = require("../lib/storage");

const formats = {
  "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
  "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/ogg": "ogg",
  "audio/flac": "flac", "audio/x-flac": "flac", "audio/webm": "webm",
  "image/png": "png", "image/gif": "gif", "image/jpeg": "jpg", "image/webp": "webp",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/x-m4v": "m4v"
};
const maxBytes = 250 * 1024 * 1024;
function check(condition) {
  if (!condition) throw new TypeError("Invalid beat data");
}
function price(value) {
  check(Number.isFinite(value) && value >= 0);
  return value;
}

async function media(path, kind) {
  check(typeof path === "string" && /^kobehouse\/media\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(path));
  const file = await storage.inspect(path);
  check(file.pathname === path && file.size > 0 && file.size <= maxBytes &&
    Object.hasOwn(formats, file.contentType) && (kind === "cover" ? !file.contentType.startsWith("audio/") : file.contentType.startsWith(kind)));
  return { path, url: file.url, type: file.contentType };
}

module.exports = async function beats(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const reply = (code, data) => {
    res.setHeader("Content-Type", "application/json");
    res.statusCode = code;
    res.end(JSON.stringify(data));
  };
  if (req.method !== "GET" && req.method !== "POST") return reply(405, {});
  if (req.method === "POST" && !valid(req.headers.authorization?.replace(/^Bearer /, ""))) {
    return reply(401, { error: "Unlock uploads again." });
  }
  const body = req.body || {};
  try {
    if (req.method === "GET") return reply(200, (await storage.read()).tracks);
    if (body.action === "prepare") {
      const { type, size } = body;
      check(typeof type === "string" && Object.hasOwn(formats, type));
      check(Number.isInteger(size) && size > 0 && size <= maxBytes);
      const path = "kobehouse/media/" + randomUUID() + "." + formats[type];
      return reply(200, { path, url: await storage.prepare(path, type, size) });
    }

    const { tracks, version } = await storage.read();
    const obsolete = [];
    let result;
    if (body.action === "publish") {
      check(Array.isArray(body.records) && body.records.length > 0 && body.records.length <= 100);
      result = await Promise.all(body.records.map(async record => {
        check(record && typeof record.name === "string" && record.name.length > 0 && record.name.length <= 512);
        return {
          id: randomUUID(), name: record.name, price: price(record.price),
          audio: await media(record.audio, "audio/"),
          cover: record.cover ? await media(record.cover, "cover") : null
        };
      }));
      tracks.push(...result);
    } else {
      const index = tracks.findIndex(track => track.id === body.id);
      if (index < 0) return reply(404, { error: "Beat no longer available. Refresh the store." });
      result = tracks[index];
      if (body.action === "price") result.price = price(body.price);
      else if (body.action === "cover") {
        obsolete.push(result.cover);
        result.cover = await media(body.cover, "cover");
      } else if (body.action === "remove") {
        obsolete.push(result.audio, result.cover);
        tracks.splice(index, 1);
      } else return reply(400, {});
    }
    await storage.write(tracks, version);
    for (const file of obsolete) {
      if (file && !tracks.some(t => t.audio.path === file.path || t.cover?.path === file.path)) {
        await storage.remove(file.path).catch(() => console.warn("Media cleanup failed", file.path));
      }
    }
    return reply(200, result);
  } catch (err) {
    if (err.message === "Invalid beat data") return reply(400, { error: "Unsupported file, size or beat details." });
    if (err instanceof BlobPreconditionFailedError || /already exists/.test(err.message)) {
      return reply(409, { error: "Another edit was saved. Refresh and retry." });
    }
    console.error("Beat storage request failed", err.name);
    return reply(503, { error: "Shared storage unavailable. Try again later." });
  }
};

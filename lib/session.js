const { createHash, createHmac, randomBytes, timingSafeEqual } = require("node:crypto");

function matches(a, b) {
  const digest = value => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

function sign(id) {
  return createHmac("sha256", process.env.UPLOAD_PASSWORD).update("upload:" + id).digest("base64url");
}

function login(password) {
  if (!process.env.UPLOAD_PASSWORD || typeof password !== "string" ||
      !matches(password, process.env.UPLOAD_PASSWORD)) return null;
  const id = (Date.now() + 24 * 3600_000) + "-" + randomBytes(16).toString("hex");
  return id + "." + sign(id);
}

function valid(token) {
  if (!process.env.UPLOAD_PASSWORD || typeof token !== "string") return false;
  const [id] = token.split(".");
  return /^\d+-[\da-f]{32}$/.test(id) && Number(id.split("-")[0]) > Date.now()
    && matches(token, id + "." + sign(id));
}

module.exports = { login, valid };

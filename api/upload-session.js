const { login, valid } = require("../lib/session");

// Vercel Node function. A signed ticket works across serverless instances.
module.exports = function uploadSession(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  const reply = (code, data = {}) => {
    res.statusCode = code;
    res.end(JSON.stringify(data));
  };
  if (req.method !== "POST") return reply(405);
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") return reply(415);
  const secret = process.env.UPLOAD_PASSWORD;
  if (!secret) return reply(503);
  const { password, token } = req.body || {};
  const ticket = token === undefined ? login(password) : valid(token) && token;
  return ticket ? reply(200, { token: ticket }) : reply(401);
};

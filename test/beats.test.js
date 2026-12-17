const test = require("node:test");
const assert = require("node:assert/strict");
const beats = require("../api/beats");
const { login } = require("../lib/session");
const storage = require("../lib/storage");
process.env.UPLOAD_PASSWORD = "unit test";
const token = login("unit test");

async function call(body, ticket = token) {
  const req = { body, method: body ? "POST" : "GET", headers: { authorization: "Bearer " + ticket } };
  const res = { setHeader() {}, end(json) { this.data = JSON.parse(json); } };
  await beats(req, res);
  return res;
}

test("all writes require a valid ticket", async () => {
  for (const action of ["prepare", "publish", "price", "cover", "remove"]) {
    assert.equal((await call({action}, token + "bad")).statusCode, 401);
  }
  assert.equal((await call({ action: "prepare", type: "text/html", size: 50 })).statusCode, 400);
  assert.equal((await call({ action: "prepare", type: "audio/mpeg", size: 300000000 })).statusCode, 400);
});

test("publish atomically, edit, and delete only unreferenced media", async t => {
  let tracks = [];
  const deleted = [];
  t.mock.method(storage, "read", async () => ({ tracks: structuredClone(tracks), version: "v1" }));
  t.mock.method(storage, "write", async (data, version) => {
    assert.equal(version, "v1");
    tracks = data;
  });
  t.mock.method(storage, "prepare", async path => "/signed/" + path);
  t.mock.method(storage, "inspect", async pathname => ({
    pathname, url: "/" + pathname, size: 50,
    contentType: pathname.endsWith(".png") ? "image/png" : "audio/mpeg"
  }));
  t.mock.method(storage, "remove", async path => deleted.push(path));
  const prepare = async type => (await call({ action: "prepare", type, size: 50 })).data.path;
  const cover = await prepare("image/png");
  const records = await Promise.all(["a", "b"].map(async name => ({
    name, price: 20, audio: await prepare("audio/mpeg"), cover
  })));
  assert.equal((await call({ action: "publish", records: [records[0], {...records[1], audio: cover}] })).statusCode, 400);
  assert.equal(tracks.length, 0);
  const [a,b] = (await call({ action: "publish", records })).data;
  await call({ action: "price", id: a.id, price: 35 });
  assert.equal((await call(null, "")).data[0].price, 35);
  await call({ action: "remove", id: a.id });
  assert.deepEqual(deleted, [a.audio.path]);
  await call({ action: "cover", id: b.id, cover: await prepare("image/png") });
  assert.deepEqual(deleted, [a.audio.path, cover]);
});

test("a conflicting catalog edit never removes media", async t => {
  const { BlobPreconditionFailedError } = require("@vercel/blob");
  t.mock.method(storage, "read", async () => ({
    tracks: [{id:"beat", audio:{path:"song"}}], version:"old"
  }));
  t.mock.method(storage, "write", async () => { throw new BlobPreconditionFailedError(); });
  const remove = t.mock.method(storage, "remove", async () => {});
  assert.equal((await call({ action:"remove", id:"beat" })).statusCode, 409);
  assert.equal(remove.mock.callCount(), 0);
});

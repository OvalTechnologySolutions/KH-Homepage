const blob = require("@vercel/blob");
const catalog = "kobehouse/catalog.json";

exports.read = async () => {
  // Public CDN cache invalidation can lag behind Blob metadata. Arbitrary
  // query parameters do not bypass it. Never edit a stale catalog.
  for (const delay of [0, 250, 500, 1000, 2000, 3000, 4000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    let metadata;
    try {
      metadata = await blob.head(catalog);
    } catch (err) {
      if (err instanceof blob.BlobNotFoundError) return { tracks: [], version: null };
      throw err;
    }
    for (const url of [metadata.url, metadata.downloadUrl]) {
      const result = await fetch(url, { cache: "no-store" });
      if (result.ok && result.headers.get("etag") === metadata.etag) {
        return { tracks: await result.json(), version: metadata.etag };
      }
      await result.body?.cancel();
    }
  }
  throw new Error("Catalog update is still propagating");
};

exports.write = async (tracks, version) => {
  // Do not overwrite a different editor's changes or race another first upload.
  return blob.put(catalog, JSON.stringify(tracks), {
    access: "public", contentType: "application/json", addRandomSuffix: false,
    ...(version ? { ifMatch: version } : { allowOverwrite: false })
  });
};

exports.prepare = async (pathname, type, size) => {
  const limits = { pathname, validUntil: Date.now() + 900000,
    allowedContentTypes: [type], maximumSizeInBytes: size };
  const grant = await blob.issueSignedToken({ ...limits, operations: ["put"] });
  const { presignedUrl } = await blob.presignUrl(grant, {
    ...limits, operation: "put", access: "public", addRandomSuffix: false, allowOverwrite: false
  });
  return presignedUrl;
};

exports.inspect = path => blob.head(path);
exports.remove = path => blob.del(path);

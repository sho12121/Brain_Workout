import * as storage from "../cloud/blob-store.js";

const bundled = { version: "bundled", url: "/models/digits.onnx" };
const noStore = { "Cache-Control": "no-store" };

export function createModelHandler({ store = storage, configured = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) } = {}) {
  return async function model(request) {
    if (request.method !== "GET") return new Response(null, { status: 405, headers: noStore });
    const version = new URL(request.url).searchParams.get("v");
    try {
      const active = configured() ? (await store.readJson(storage.activeModelPath))?.value : null;
      if (version === null) {
        return Response.json(active ? { version: active.version, url: `/api/model?v=${active.version}` } : bundled,
          { headers: noStore });
      }
      if (!active || active.version !== version) return new Response(null, { status: 404, headers: noStore });
      const resource = await store.blob(storage.artifactPath(version, "digits.onnx"));
      if (!resource) return new Response(null, { status: 404, headers: noStore });
      return new Response(resource.stream, { headers: {
        "Content-Type": "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
      } });
    } catch (error) {
      console.error("Model delivery failed", error.name);
      return new Response(null, { status: 503, headers: noStore });
    }
  };
}

export default { fetch: createModelHandler() };

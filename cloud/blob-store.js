import { BlobPreconditionFailedError, del, get, list, put } from "@vercel/blob";

export const activeModelPath = "handwriting/active-model.json";
const lockPath = "handwriting/active-job.json";
export const jobsPrefix = "handwriting/jobs/";
export const jobPath = (id) => jobsPrefix + id + ".json";
export const artifactPath = (id, file) => `handwriting/artifacts/${id}/${file}`;

export async function blob(path) {
  const response = await get(path, { access: "private", useCache: false });
  return response?.statusCode === 200 ? response : null;
}

export async function readJson(path) {
  const entry = await blob(path);
  if (!entry) return null;
  return { value: await new Response(entry.stream).json(), etag: entry.blob.etag };
}

export async function writeBlob(path, body, options = {}) {
  return put(path, body, { access: "private", addRandomSuffix: false, ...options });
}

export async function writeJson(path, value, options = {}) {
  return writeBlob(path, JSON.stringify(value), { contentType: "application/json", ...options });
}

export async function recentJobs() {
  const { blobs } = await list({ prefix: jobsPrefix, limit: 12 });
  const records = await Promise.all(blobs.map(({ pathname }) => readJson(pathname)));
  return records.filter(Boolean).map(({ value }) => value);
}

export async function reserveJob(job) {
  const previous = await readJson(lockPath);
  if (previous?.value.expiresAt > Date.now()) return false;
  try {
    await writeJson(lockPath, { id: job.id, expiresAt: job.expiresAt }, previous
      ? { allowOverwrite: true, ifMatch: previous.etag } : {});
    return true;
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError || (await readJson(lockPath))?.value.expiresAt > Date.now()) {
      return false;
    }
    throw error;
  }
}

export async function releaseJob(id) {
  const record = await readJson(lockPath);
  if (record?.value.id !== id) return;
  try {
    await del(lockPath, { ifMatch: record.etag });
  } catch (error) {
    if (!(error instanceof BlobPreconditionFailedError)) throw error;
  }
}

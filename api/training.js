import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { BlobError } from "@vercel/blob";
import * as storage from "../cloud/blob-store.js";
import { launchJob } from "../cloud/launch-job.js";
import { maxUploadBytes, validateSamples } from "../cloud/dataset.js";

const jobId = /^[0-9]{13}-[0-9a-f]{32}$/;
const adminKey = /^[A-Za-z0-9]{8}$/;
const digest = (value) => createHash("sha256").update(value).digest();
const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const missingStore = () => json({ error: "クラウド学習の保存先が未設定です。VercelのStorageで非公開Blobをこのプロジェクトに接続してください。" }, 503);

function currentStatus(job) {
  if (["queued", "running"].includes(job.status) && job.expiresAt <= Date.now()) {
    return { ...job, status: "failed", message: "追加学習が時間内に完了しませんでした。" };
  }
  return job;
}

export function createTrainingHandler({
  store = storage,
  launch = launchJob,
  token = () => process.env.TRAINING_ADMIN_TOKEN,
  configured = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN),
  seedHashes = async () => JSON.parse(await readFile(new URL("../cloud/base-sample-hashes.json", import.meta.url), "utf8")),
} = {}) {
  async function start(request) {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > maxUploadBytes) return json({ error: "JSONは4 MB以下にしてください。" }, 413);
    let dataset;
    try {
      dataset = validateSamples(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    } catch (error) {
      return json({ error: error instanceof SyntaxError || error instanceof TypeError
        ? "JSONを読み取れませんでした。" : error.message }, 400);
    }
    const active = await store.readJson(storage.activeModelPath);
    const baseVersion = active?.value.version || "bundled";
    const alreadyUsed = baseVersion === "bundled" ? await seedHashes()
      : (await store.readJson(storage.artifactPath(baseVersion, "hashes.json")))?.value;
    if (!Array.isArray(alreadyUsed)) throw new Error("Sample history missing");
    const known = new Set(alreadyUsed);
    const uploadedCount = dataset.samples.length;
    dataset.samples = dataset.samples.filter((sample) => {
      const hash = digest(Buffer.from(sample.pixels, "base64")).toString("hex");
      if (known.has(hash)) return false;
      known.add(hash);
      return true;
    });
    if (!dataset.samples.length) return json({ error: "採用済みモデルで使った画像と同じです。新しく書いた数字を含むJSONを選んでください。" }, 400);
    const now = Date.now();
    const id = `${String(9999999999999 - now).padStart(13, "0")}-${randomUUID().replaceAll("-", "")}`;
    const job = {
      id, baseVersion, status: "queued", sampleCount: dataset.samples.length, skipped: uploadedCount - dataset.samples.length,
      createdAt: new Date(now).toISOString(), expiresAt: now + 11 * 60 * 1000,
    };
    if (!await store.reserveJob(job)) return json({ error: "別の追加学習が進行中です。" }, 409);
    try {
      await store.writeJson(storage.jobPath(id), job);
      await store.writeJson(storage.artifactPath(id, "samples.json"), dataset);
      await launch(job, dataset, [...known].sort());
      return json({ job }, 202);
    } catch (error) {
      console.error("Training job startup failed", error.name);
      const failed = { ...job, status: "failed", message: "学習環境を開始できませんでした。", finishedAt: new Date().toISOString() };
      await Promise.allSettled([
        store.writeJson(storage.jobPath(id), failed, { allowOverwrite: true }),
        store.releaseJob(id),
      ]);
      return json({ error: failed.message, job: failed }, 502);
    }
  }

  async function adopt(id) {
    const active = await store.readJson(storage.activeModelPath);
    if (active?.value.version === id) return json({ active: active.value });
    const job = (await store.readJson(storage.jobPath(id)))?.value;
    if (!job) return json({ error: "学習ジョブが見つかりません。" }, 404);
    if (job.status !== "ready" || job.baseVersion !== (active?.value.version || "bundled")) {
      return json({ error: "現在のモデルを基にした、学習完了済みの候補を選んでください。" }, 409);
    }
    const next = { version: id, activatedAt: new Date().toISOString() };
    try {
      await store.writeJson(storage.activeModelPath, next, active ? { allowOverwrite: true, ifMatch: active.etag } : {});
    } catch (error) {
      const latest = await store.readJson(storage.activeModelPath);
      if (latest?.value.version === id) return json({ active: latest.value });
      if (latest?.etag !== active?.etag) return json({ error: "別のモデルが先に採用されました。画面を更新してください。" }, 409);
      throw error;
    }
    return json({ active: next });
  }

  return async function training(request) {
    const secret = token();
    if (!adminKey.test(secret || "")) {
      return json({ error: "管理キーの設定が正しくありません。VercelのTRAINING_ADMIN_TOKENを半角英数字8文字にしてください。" }, 503);
    }
    if (!configured()) return missingStore();
    const supplied = request.headers.get("Authorization") || "";
    if (!timingSafeEqual(digest(supplied), digest(`Bearer ${secret}`))) {
      return json({ error: "管理キーが正しくありません。" }, 401);
    }
    const id = new URL(request.url).searchParams.get("id");
    if (id !== null && !jobId.test(id)) return json({ error: "ジョブIDが無効です。" }, 400);
    try {
      if (request.method === "POST" && id === null) return await start(request);
      if (request.method === "PATCH" && id) return await adopt(id);
      if (request.method === "GET") {
        const active = (await store.readJson(storage.activeModelPath))?.value || { version: "bundled" };
        if (!id) return json({ active, jobs: (await store.recentJobs()).map(currentStatus) });
        const job = (await store.readJson(storage.jobPath(id)))?.value;
        return job ? json({ active, job: currentStatus(job) }) : json({ error: "学習ジョブが見つかりません。" }, 404);
      }
      return json({ error: "この操作はサポートされていません。" }, 405);
    } catch (error) {
      console.error("Training API request failed", error.name);
      if (error instanceof BlobError) {
        return json({ error: "Blobストアに接続できません。VercelのStorageで、このプロジェクトに非公開Blobを接続してください。" }, 503);
      }
      return json({ error: "クラウド学習に接続できませんでした。" }, 502);
    }
  };
}

export default { fetch: createTrainingHandler() };

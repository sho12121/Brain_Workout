import { getVercelOidcToken } from "@vercel/oidc";
import { readFile } from "node:fs/promises";
import { artifactPath, blob } from "./blob-store.js";

const sourceFiles = [
  ["train.py", new URL("../train.py", import.meta.url)],
  ["train-job.py", new URL("./train-job.py", import.meta.url)],
  ["worker.mjs", new URL("./generated/worker.mjs", import.meta.url)],
];

async function readBase(version) {
  if (version === "bundled") return readFile(new URL("./base-digits.pt", import.meta.url));
  const resource = await blob(artifactPath(version, "digits.pt"));
  if (!resource) throw new Error("Base checkpoint missing");
  return new Uint8Array(await new Response(resource.stream).arrayBuffer());
}

export async function launchJob(job, dataset, hashes) {
  const { Sandbox } = await import("./generated/sandbox-sdk.mjs");
  let blobEnvironment;
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    blobEnvironment = { BLOB_READ_WRITE_TOKEN: process.env.BLOB_READ_WRITE_TOKEN };
  } else if (process.env.BLOB_STORE_ID) {
    blobEnvironment = {
      BLOB_STORE_ID: process.env.BLOB_STORE_ID,
      VERCEL_OIDC_TOKEN: await getVercelOidcToken(),
    };
  } else {
    throw new Error("Blob credential missing");
  }
  const [base, ...files] = await Promise.all([
    readBase(job.baseVersion),
    ...sourceFiles.map(async ([path, source]) => ({ path, content: await readFile(source) })),
  ]);
  const sandbox = await Sandbox.create({
    image: "vercel/sandbox/node:24",
    resources: { vcpus: 2 },
    timeout: 10 * 60 * 1000,
    persistent: false,
  });
  try {
    await sandbox.writeFiles([
      ...files,
      { path: "base.pt", content: base },
      { path: "job.json", content: JSON.stringify(job) },
      { path: "samples.json", content: JSON.stringify(dataset) },
      { path: "hashes.json", content: JSON.stringify(hashes) },
    ]);
    await sandbox.runCommand({
      cmd: "node", args: ["worker.mjs"], detached: true,
      env: blobEnvironment,
    });
  } catch (error) {
    await sandbox.stop().catch(() => {});
    throw error;
  }
}

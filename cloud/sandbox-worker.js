import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { artifactPath, jobPath, releaseJob, writeBlob, writeJson } from "./blob-store.js";

const { BLOB_READ_WRITE_TOKEN: blobToken, VERCEL_OIDC_TOKEN: oidcToken,
  BLOB_STORE_ID: storeId, ...commandEnvironment } = process.env;
if (!blobToken && !(oidcToken && storeId)) throw new Error("Blob credential missing");
const job = JSON.parse(await readFile("job.json", "utf8"));

function run(command, args) {
  return new Promise((resolve, reject) => {
    const process = spawn(command, args, { stdio: "inherit", env: commandEnvironment });
    process.once("error", reject);
    process.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`Exit code ${code}`)));
  });
}

const putJob = (update) => writeJson(jobPath(job.id), { ...job, ...update }, { allowOverwrite: true });
const uv = ".tools/uv";
let stage = "学習環境の準備";
try {
  await putJob({ status: "running", stage });
  await run("bash", ["-o", "pipefail", "-ec",
    'curl --fail --silent --show-error --location https://astral.sh/uv/0.13.10/install.sh | env UV_UNMANAGED_INSTALL="$PWD/.tools" sh']);
  await run(uv, ["venv", "--python", "3.12", ".venv"]);
  await run(uv, ["pip", "install", "--python", ".venv/bin/python", "--index-url",
    "https://download.pytorch.org/whl/cpu", "torch==2.5.1+cpu", "torchvision==0.20.1+cpu"]);
  await run(uv, ["pip", "install", "--python", ".venv/bin/python", "onnx==1.17.0"]);
  stage = "追加学習と検証";
  await putJob({ status: "running", stage });
  await run(".venv/bin/python", ["-u", "train-job.py"]);
  stage = "学習結果の保存";
  const report = JSON.parse(await readFile("report.json", "utf8"));
  await Promise.all(["digits.onnx", "digits.pt", "hashes.json"].map(async (file) => {
    await writeBlob(artifactPath(job.id, file), await readFile(file));
  }));
  await putJob({ status: "ready", report, finishedAt: new Date().toISOString() });
} catch (error) {
  console.error(stage, error.name);
  await putJob({ status: "failed", message: `${stage}で失敗しました。`, finishedAt: new Date().toISOString() });
  process.exitCode = 1;
} finally {
  await releaseJob(job.id);
}

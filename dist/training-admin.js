const byId = (id) => document.getElementById(id);
const login = byId("admin-login");
const status = byId("admin-status");
const panel = byId("admin-panel");
const upload = byId("upload-samples");
const fileInput = byId("sample-file");
const submit = byId("submit-upload");
const refresh = byId("refresh-jobs");
const jobsView = byId("training-jobs");
const jobs = new Map();
const loginButton = login.querySelector("button");
let key;
let activeVersion = "bundled";
let pollTimer;
let busy = false;

async function api(method = "GET", id, body) {
  const url = new URL("./api/training", location.href);
  if (id) url.searchParams.set("id", id);
  const headers = { Authorization: `Bearer ${key}` };
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(url, { method, headers, body, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || (response.status === 404
      ? "クラウド追加学習はVercelにデプロイ後に使えます。" : "クラウド学習に接続できませんでした。"));
  }
  return payload;
}

function describe(score) {
  return score?.total ? `${score.correct}/${score.total}（${(score.correct * 100 / score.total).toFixed(1)}%）` : "対象なし";
}

function text(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}

function reportTable(report, heading) {
  const table = document.createElement("table");
  table.append(text("caption", heading));
  const header = document.createElement("tr");
  header.append(...["桁数", "学習前", "学習後"].map((label) => text("th", label)));
  table.append(header);
  for (const [index, label] of ["1桁", "2桁"].entries()) {
    const row = document.createElement("tr");
    row.append(text("th", label), text("td", describe(report.before[index])), text("td", describe(report.after[index])));
    table.append(row);
  }
  return table;
}

const timestamp = (date) => new Date(date).toLocaleString("ja-JP");
const pending = (job) => job.status === "queued" || job.status === "running";

function render() {
  byId("active-model").textContent = activeVersion === "bundled" ? "使用中のモデルは配布時のモデルです。"
    : `使用中のモデル ${activeVersion}`;
  const entries = [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  submit.disabled = busy || entries.some(pending);
  refresh.disabled = busy;
  loginButton.disabled = busy;
  jobsView.replaceChildren();
  if (!entries.length) jobsView.append(text("p", "学習ジョブはまだありません。"));
  for (const job of entries) {
    const item = document.createElement("article");
    item.className = "admin-job";
    const state = job.id === activeVersion ? "採用済み"
      : { queued: "準備中", running: job.stage || "学習中", ready: "学習完了", failed: "失敗" }[job.status];
    item.append(text("h3", state), text("p", `${timestamp(job.createdAt)} · 新規 ${job.sampleCount}件${job.skipped ? ` · 重複除外 ${job.skipped}件` : ""}`));
    if (job.message) item.append(text("p", job.message));
    if (job.report) {
      if (job.report.heldOut) item.append(reportTable(job.report.heldOut, "保留した手書き画像（検証用モデル）"));
      else item.append(text("p", "保留できるだけの手書き画像がありませんでした。"));
      item.append(reportTable(job.report.synthetic, "MNIST由来の評価画像（採用候補）"));
    }
    if (job.status === "ready" && job.baseVersion === activeVersion && job.id !== activeVersion) {
      const adopt = text("button", "このモデルを採用");
      adopt.type = "button";
      adopt.className = "button primary";
      adopt.disabled = busy;
      adopt.addEventListener("click", () => act(async () => {
        const updated = await api("PATCH", job.id);
        activeVersion = updated.active.version;
        status.textContent = "モデルを採用しました。練習室の再読み込み後に使えます。";
      }));
      item.append(adopt);
    }
    jobsView.append(item);
  }
}

function schedulePoll() {
  clearTimeout(pollTimer);
  if (panel.hidden || busy) return;
  const job = [...jobs.values()].find(pending);
  if (!job) return;
  pollTimer = setTimeout(() => act(async () => {
    const remote = await api("GET", job.id);
    activeVersion = remote.active.version;
    jobs.set(remote.job.id, remote.job);
  }), 5000);
}

async function act(task) {
  if (busy) return;
  busy = true;
  status.textContent = "";
  schedulePoll();
  render();
  try {
    await task();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = false;
    render();
    schedulePoll();
  }
}

async function loadJobs() {
  const remote = await api();
  jobs.clear();
  for (const job of remote.jobs) jobs.set(job.id, job);
  activeVersion = remote.active.version;
}

login.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = byId("admin-key");
  act(async () => {
    key = input.value.trim();
    await loadJobs();
    input.value = "";
    login.hidden = true;
    panel.hidden = false;
  });
});
upload.addEventListener("submit", (event) => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;
  if (file.size > 4_000_000) {
    status.textContent = "JSONは4 MB以下にしてください。";
    return;
  }
  act(async () => {
    const { job } = await api("POST", undefined, file);
    jobs.set(job.id, job);
    upload.reset();
    status.textContent = "学習を開始しました。この画面を閉じてもサーバーで処理を続けます。";
  });
});
refresh.addEventListener("click", () => act(loadJobs));

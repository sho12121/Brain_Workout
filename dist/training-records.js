export const trainingNames = {
  sprint20: "計算20問", sprint100: "計算100問", recall: "答えのバトン", sum: "まとめ足し",
  multiples: "倍数ジャッジ", shapes: "図形リレー", sequence: "ひかりの順番", focus: "集中チャレンジ",
};

const storageKey = "noutore.training.v1";
const stampKey = "noutore.stamps.v1";
let temporaryStamp;

function history() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(data) ? data.filter((run) => run && Object.hasOwn(trainingNames, run.id)
      && typeof run.day === "string" && Number.isFinite(run.elapsed) && Number.isInteger(run.correct)
      && Number.isInteger(run.total)) : [];
  } catch {
    return [];
  }
}

export function startingSettings(id) {
  const last = history().findLast((run) => run.id === id);
  const step = last?.endStep ?? last?.nextStep ?? last?.nextLevel ?? 1;
  const pace = last?.endPace ?? (last ? (last.correct / Math.max(1, last.total) >= .8 ? "速"
    : last.correct / Math.max(1, last.total) <= .4 ? "ゆっくり" : "ふつう") : "ふつう");
  return { step: Math.max(1, Math.min(8, Number.isInteger(step) ? step : 1)), pace };
}

function dayKey(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

function stampDays() {
  try {
    const dates = JSON.parse(localStorage.getItem(stampKey) || "[]");
    return new Set(Array.isArray(dates) ? dates.filter((date) => typeof date === "string") : []);
  } catch {
    return new Set();
  }
}

export function stampedToday() {
  const today = dayKey();
  return temporaryStamp === today || stampDays().has(today);
}

export function stampToday() {
  const today = dayKey();
  const dates = stampDays();
  dates.add(today);
  temporaryStamp = today;
  try {
    localStorage.setItem(stampKey, JSON.stringify([...dates]));
    return true;
  } catch {
    return false;
  }
}

export function formatTime(milliseconds) {
  const tenths = Math.floor(milliseconds / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
  return minutes ? `${minutes}分${seconds}秒` : `${Number(seconds).toFixed(1)}秒`;
}

export function saveRun(run) {
  const previous = history();
  const current = { ...run, day: dayKey() };
  let saved = true;
  try {
    localStorage.setItem(storageKey, JSON.stringify([...previous, current]));
  } catch {
    saved = false;
  }
  return { current, previous: previous.filter((entry) => entry.id === run.id), saved };
}

function metricFor(id) {
  if (id === "focus") return { label: "連続正解数", value: (run) => run.correct, format: (value) => `${value}問` };
  if (["sprint20", "sprint100", "sum"].includes(id)) return {
    label: "所要時間", value: (run) => Math.floor(run.elapsed / 100), format: (value) => formatTime(value * 100),
    lowerIsBetter: true,
  };
  return { label: "正解率", value: (run) => Math.round(100 * run.correct / run.total),
    format: (value) => `${value}%`, ceiling: 100 };
}

function renderBars(bars, entries, metric, current, baseline) {
  const values = entries.map(metric.value);
  const ceiling = metric.ceiling || Math.max(1, ...values);
  bars.replaceChildren(...entries.map((run, index) => {
    const item = document.createElement("li");
    const value = values[index];
    if (run === current) item.className = "chart-current";
    if (run === baseline) item.className = "chart-baseline";
    const meter = document.createElement("span");
    meter.className = "chart-meter";
    meter.style.setProperty("--bar", `${value / ceiling * 100}%`);
    meter.setAttribute("aria-hidden", "true");
    const date = document.createElement("span");
    date.textContent = run === current ? "今回" : run === baseline ? "比較対象" : run.day.slice(5).replace("-", "/");
    const score = document.createElement("strong");
    score.textContent = metric.format(value);
    item.append(date, meter, score);
    return item;
  }));
}

function renderTrend(panel, runs, id) {
  const metric = metricFor(id);
  panel.querySelector("#record-chart-unit").textContent = `${metric.label} · 直近10回`;
  renderBars(panel.querySelector("#record-chart"), runs.filter((run) => run.id === id).slice(-10), metric);
}

export function renderRunResult(panel, { current, saved }) {
  const find = (id) => panel.querySelector("#" + id);
  const accuracy = Math.round(current.correct / Math.max(1, current.total) * 100);
  find("result-accuracy-value").textContent = `${accuracy}%`;
  find("result-accuracy-gauge").style.setProperty("--accuracy", `${accuracy}%`);
  const memory = Number.isInteger(current.startStep) && Number.isInteger(current.endStep);
  const paceOrder = { "ゆっくり": 0, "ふつう": 1, "速": 2, "かなり速": 3, "最速": 4 };
  const before = memory ? current.startStep : paceOrder[current.startPace] ?? 1;
  const after = memory ? current.endStep : paceOrder[current.endPace] ?? 1;
  const direction = after > before ? "up" : after < before ? "down" : "hold";
  const title = memory ? { up: "ステップアップ！", hold: "ステップ据え置き", down: "ステップダウン" }
    : { up: "テンポアップ！", hold: "テンポ据え置き", down: "テンポダウン" };
  const stepLabel = (step) => current.id === "sequence" ? `位置${step + 2}個` : `${step}バック`;
  const next = memory ? `${stepLabel(current.endStep)}（${current.endPace}）` : `${current.endPace}のテンポ`;
  const step = find("result-step");
  step.dataset.direction = direction;
  step.classList.remove("is-revealed");
  void step.offsetWidth;
  step.classList.add("is-revealed");
  find("result-step-icon").textContent = direction === "up" ? "↑" : direction === "down" ? "↓" : "→";
  const ceiling = memory ? current.startStep === 8 && accuracy >= 90
    : current.startPace === "最速" && accuracy >= 90;
  const resultTitle = ceiling ? (memory ? "最高ステップを維持" : "最速テンポを維持") : title[direction];
  find("result-step-title").textContent = resultTitle;
  find("result-step-before").textContent = memory
    ? `今回 ${stepLabel(current.startStep)}（${current.startPace}）` : `今回 ${current.startPace}`;
  const nextValue = document.createElement("strong");
  nextValue.textContent = next;
  find("result-step-detail").replaceChildren("次回 ", nextValue);
  const levels = memory
    ? Array.from({ length: 8 }, (_, index) => ({ label: current.id === "sequence" ? `位置${index + 3}個` : `${index + 1}バック`, value: index + 1 }))
    : Object.entries(paceOrder).map(([label, value]) => ({ label, value }));
  find("result-levels").replaceChildren(...levels.map(({ label, value }) => {
    const item = document.createElement("li");
    item.textContent = label;
    if (value === after) { item.className = "current"; item.setAttribute("aria-current", "step"); }
    return item;
  }));
  find("session-detail").textContent = saved ? "" : "今回の記録は保存できませんでした。";
  const encouragement = direction === "up" ? "よくできました！"
    : direction === "down" ? "次は落ち着いていきましょう。" : "今日もよく頑張りました。";
  return `お疲れさまでした。正解率${accuracy}パーセント。${resultTitle} ${encouragement}`;
}

export function renderRecords(panel) {
  const runs = history();
  const practiceDays = new Set(runs.map((run) => run.day));
  const stamps = stampDays();
  if (temporaryStamp) stamps.add(temporaryStamp);
  const days = new Set([...practiceDays, ...stamps]);
  const today = new Date();
  let streak = 0;
  const current = new Date(today);
  if (!days.has(dayKey(current))) current.setDate(current.getDate() - 1);
  while (days.has(dayKey(current))) {
    streak++;
    current.setDate(current.getDate() - 1);
  }
  panel.querySelector("#record-days").textContent = `${days.size}日`;
  panel.querySelector("#record-streak").textContent = `${streak}日`;
  panel.querySelector("#record-total").textContent = `${runs.length}回`;

  const calendar = panel.querySelector("#record-calendar");
  const month = new Date(today.getFullYear(), today.getMonth(), 1);
  panel.querySelector("#record-month").textContent = `${month.getFullYear()}年${month.getMonth() + 1}月`;
  calendar.replaceChildren();
  for (const weekday of ["日", "月", "火", "水", "木", "金", "土"]) {
    const label = document.createElement("span");
    label.className = "calendar-heading";
    label.textContent = weekday;
    calendar.append(label);
  }
  for (let i = 0; i < month.getDay(); i++) calendar.append(document.createElement("span"));
  while (month.getMonth() === today.getMonth()) {
    const cell = document.createElement("span");
    const key = dayKey(month);
    const practiced = practiceDays.has(key);
    cell.className = practiced ? "calendar-day practiced" : "calendar-day";
    if (stamps.has(key)) cell.classList.add("stamped");
    if (key === dayKey(today)) cell.classList.add("today");
    cell.textContent = month.getDate();
    cell.setAttribute("aria-label", `${month.getDate()}日${stamps.has(key) ? "、スタンプあり" : ""}${practiced ? "、練習済み" : ""}`);
    calendar.append(cell);
    month.setDate(month.getDate() + 1);
  }

  const achievements = [
    ["はじめの一歩", runs.length > 0],
    ["練習3日達成", practiceDays.size >= 3],
    ["4種目に挑戦", new Set(runs.map((run) => run.id)).size >= 4],
    ["計算100問完走", runs.some((run) => run.id === "sprint100")],
    ["記憶ステップ3", runs.some((run) => (run.maxStep || run.nextLevel || 1) >= 3)],
  ];
  const awards = panel.querySelector("#record-awards");
  awards.replaceChildren(...achievements.map(([name, earned]) => {
    const item = document.createElement("li");
    item.textContent = `${name} · ${earned ? "獲得" : "未獲得"}`;
    if (earned) item.className = "earned";
    return item;
  }));

  const recent = panel.querySelector("#record-recent");
  recent.replaceChildren();
  for (const run of runs.slice(-10).reverse()) {
    const row = document.createElement("li");
    for (const value of [trainingNames[run.id], run.day,
      `${run.correct}/${run.total}正解 · ${formatTime(run.elapsed)}`]) {
      const cell = document.createElement("span");
      cell.textContent = value;
      row.append(cell);
    }
    recent.append(row);
  }
  panel.querySelector("#record-empty").hidden = runs.length > 0;
  const bests = panel.querySelector("#record-bests");
  bests.replaceChildren();
  for (const [id, name] of Object.entries(trainingNames)) {
    const entries = runs.filter((run) => run.id === id);
    if (!entries.length) continue;
    const best = entries.reduce((leader, run) => {
      if (id === "focus") return run.correct > leader.correct ? run : leader;
      const accuracy = run.correct / run.total;
      const leadingAccuracy = leader.correct / leader.total;
      return accuracy > leadingAccuracy || (accuracy === leadingAccuracy && run.elapsed < leader.elapsed)
        ? run : leader;
    });
    const item = document.createElement("li");
    item.textContent = `${name} · ${best.maxStep ? `最高ステップ${best.maxStep} · ` : ""}${best.correct}/${best.total}正解 · ${formatTime(best.elapsed)}`;
    bests.append(item);
  }
  panel.querySelector("#record-bests-box").hidden = !bests.childElementCount;
  const chartSelect = panel.querySelector("#record-chart-kind");
  const selected = chartSelect.value || runs.at(-1)?.id;
  const available = new Set(runs.map((run) => run.id));
  chartSelect.replaceChildren(...Object.entries(trainingNames).filter(([id]) => available.has(id)).map(([id, name]) => {
    return new Option(name, id, false, id === selected);
  }));
  panel.querySelector("#record-chart-box").hidden = !runs.length;
  if (runs.length) renderTrend(panel, runs, chartSelect.value);
  chartSelect.onchange = () => renderTrend(panel, runs, chartSelect.value);
}

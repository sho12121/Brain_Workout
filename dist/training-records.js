export const trainingNames = {
  sprint20: "計算20問", speed30: "スピード足し引き30", sprint100: "計算100問", recall: "答えのバトン", sum: "まとめ足し",
  multiples: "倍数ジャッジ", shapes: "図形リレー", sequence: "ひかりの順番", focus: "集中チャレンジ",
};

const stepMaximums = { recall: 8, shapes: 8, sequence: 8, sum: 6 };
export const stepMaximumFor = (id) => stepMaximums[id] || 0;
export function stepLabelFor(id, step) {
  return id === "sequence" ? `位置${step + 2}個` : id === "sum" ? `${step + 2}項` : `${step}バック`;
}

const storageKey = "noutore.training.v1";
const stampKey = "noutore.stamps.v1";
let temporaryStamp;
let recordMonthOffset = 0;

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

export function lastTrainingRun(id) {
  return history().findLast((run) => run.id === id);
}

export function startingSettings(id) {
  const last = history().findLast((run) => run.id === id);
  const step = last?.endStep ?? last?.nextStep ?? last?.nextLevel ?? 1;
  const pace = last?.endPace ?? (last ? (last.correct / Math.max(1, last.total) >= .8 ? "速"
    : last.correct / Math.max(1, last.total) <= .4 ? "ゆっくり" : "ふつう") : "ふつう");
  return { step: Math.max(1, Math.min(stepMaximumFor(id) || 8, Number.isInteger(step) ? step : 1)), pace };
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

function renderLineChart(container, entries, id) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const width = Math.max(360, entries.length * 64 + 80);
  svg.setAttribute("viewBox", `0 0 ${width} 240`);
  svg.style.width = `${width}px`;
  svg.style.maxWidth = "none";
  svg.setAttribute("aria-hidden", "true");
  const paceOrder = ["ゆっくり", "ふつう", "速", "かなり速", "最速"];
  const stepMaximum = stepMaximumFor(id);
  const values = stepMaximum ? entries.map((run) => Math.max(1, Math.min(stepMaximum, run.endStep ?? run.startStep ?? 1)))
    : entries.map((run) => Math.max(0, paceOrder.indexOf(run.endPace || run.startPace)));
  const low = stepMaximum ? 1 : 0;
  const high = stepMaximum || 4;
  const point = (value, index) => ({ x: 82 + index * (width - 112) / Math.max(1, entries.length - 1),
    y: 185 - (value - low) * 144 / (high - low) });
  const make = (tag, attributes) => {
    const element = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    svg.append(element);
    return element;
  };
  const axisLevels = stepMaximum ? Array.from({ length: stepMaximum }, (_, index) =>
    [index + 1, stepLabelFor(id, index + 1)]) : [[0, "遅"], [2, "普"], [4, "速"]];
  for (const [value, caption] of axisLevels) {
    const y = point(value, 0).y;
    make("line", { x1: 82, y1: y, x2: width - 30, y2: y, fill: "none", class: "chart-grid-line" });
    const label = make("text", { x: 72, y: y + 5, "text-anchor": "end",
      class: stepMaximum ? "chart-axis-label chart-step-label" : "chart-axis-label chart-speed-label" });
    label.textContent = caption;
  }
  make("line", { x1: 82, y1: 25, x2: 82, y2: 185, fill: "none", class: "chart-axis-line" });
  make("line", { x1: 82, y1: 185, x2: width - 20, y2: 185, fill: "none", class: "chart-axis-line" });
  if (entries.length) {
    const path = make("polyline", { points: values.map((value, index) => {
      const { x, y } = point(value, index);
      return `${x},${y}`;
    }).join(" "), fill: "none", stroke: "#16756a", "stroke-width": 3, class: "chart-trend-line" });
    path.setAttribute("vector-effect", "non-scaling-stroke");
    values.forEach((value, index) => {
      const { x, y } = point(value, index);
      make("circle", { cx: x, cy: y, r: 4, fill: "#fff", stroke: "#16756a", "stroke-width": 2.5, class: "chart-trend-point" });
    });
    entries.forEach((entry, index) => {
      const label = make("text", { x: point(values[index], index).x, y: 195,
        "text-anchor": "middle", class: "chart-axis-label chart-date-label" });
      label.setAttribute("y", "215");
      label.textContent = entry.day.slice(5).replace("-", "/");
    });
  }
  container.replaceChildren(svg);
  container.setAttribute("aria-label", `${stepMaximum ? "ステップ" : "練習の速さ"}の推移。${entries.map((run, index) =>
    `${run.day} ${stepMaximum ? stepLabelFor(id, values[index]) : paceOrder[values[index]]}`).join("、")}`);
}

function renderTrend(panel, runs, id) {
  const entries = runs.filter((run) => run.id === id).slice(-10);
  const chart = panel.querySelector("#record-chart");
  const empty = panel.querySelector("#record-chart-empty");
  chart.hidden = !entries.length;
  empty.hidden = !!entries.length;
  empty.textContent = `${trainingNames[id]}の記録はまだありません。`;
  if (entries.length) renderLineChart(chart, entries, id);
}

export function renderRunResult(panel, { current, saved }) {
  const find = (id) => panel.querySelector("#" + id);
  const accuracy = Math.round(current.correct / Math.max(1, current.total) * 100);
  find("result-accuracy-value").textContent = current.total ? `${accuracy}%` : "—";
  find("result-accuracy-gauge").style.setProperty("--accuracy", `${accuracy}%`);
  const memory = Number.isInteger(current.startStep) && Number.isInteger(current.endStep);
  const paceOrder = { "ゆっくり": 0, "ふつう": 1, "速": 2, "かなり速": 3, "最速": 4 };
  const before = memory ? current.startStep : paceOrder[current.startPace] ?? 1;
  const after = memory ? current.endStep : paceOrder[current.endPace] ?? 1;
  const direction = after > before ? "up" : after < before ? "down" : "hold";
  const title = memory ? { up: "ステップアップ！", hold: "ステップ据え置き", down: "ステップダウン" }
    : { up: "テンポアップ！", hold: "テンポ据え置き", down: "テンポダウン" };
  const stepLabel = (step) => stepLabelFor(current.id, step);
  const next = memory ? `${stepLabel(current.endStep)}（${current.endPace}）` : `${current.endPace}のテンポ`;
  const step = find("result-step");
  step.dataset.direction = direction;
  step.classList.remove("is-revealed");
  void step.offsetWidth;
  step.classList.add("is-revealed");
  find("result-step-icon").textContent = direction === "up" ? "↑" : direction === "down" ? "↓" : "→";
  const maximumStep = stepMaximumFor(current.id) || 8;
  const ceiling = (current.startPace === "最速" || (memory && current.startStep === maximumStep)) && accuracy >= 90;
  const floor = (current.startPace === "ゆっくり" || (memory && current.startStep === 1
    && current.endPace === current.startPace)) && accuracy < 70;
  const resultTitle = ceiling ? (current.startPace === "最速" ? "最速テンポを維持" : "最高ステップを維持")
    : floor ? (current.startPace === "ゆっくり" ? "ゆっくりテンポを維持" : "最初のステップを維持") : title[direction];
  find("result-step-title").textContent = resultTitle;
  find("result-step-before").textContent = memory
    ? `今回 ${stepLabel(current.startStep)}（${current.startPace}）` : `今回 ${current.startPace}`;
  const nextValue = document.createElement("strong");
  nextValue.textContent = next;
  find("result-step-detail").replaceChildren("次回 ", nextValue);
  const levels = memory
    ? Array.from({ length: maximumStep }, (_, index) => ({ label: stepLabel(index + 1), value: index + 1 }))
    : Object.entries(paceOrder).map(([label, value]) => ({ label, value }));
  find("result-levels").replaceChildren(...levels.map(({ label, value }) => {
    const item = document.createElement("li");
    item.textContent = label;
    if (value === after) { item.className = "current"; item.setAttribute("aria-current", "step"); }
    return item;
  }));
  const condition = find("result-next-condition");
  const score = current.total ? current.correct / current.total : NaN;
  const waitingForUp = score >= .9 && after === before && current.startPace !== "最速" && (!memory || before < maximumStep);
  const waitingForDown = score < .7 && after === before && current.startPace !== "ゆっくり" && (!memory || before > 1);
  condition.hidden = !waitingForUp && !waitingForDown;
  condition.dataset.direction = waitingForUp ? "up" : "down";
  condition.textContent = waitingForUp
    ? `もう一度続けて90%以上なら${memory ? "ステップ" : "テンポ"}アップ`
    : waitingForDown ? `次回も70%未満なら${memory ? "ステップ" : "テンポ"}ダウン` : "";
  find("session-detail").textContent = saved ? "" : "今回の記録は保存できませんでした。";
  const encouragement = direction === "up" ? "よくできました！"
    : direction === "down" ? "次は落ち着いていきましょう。" : "今日もよく頑張りました。";
  return current.total ? `お疲れさまでした。正解率${accuracy}パーセント。${resultTitle} ${condition.hidden ? "" : condition.textContent + "。"} ${encouragement}`
    : "お疲れさまでした。今回は手書きを採点できませんでした。次はゆっくり試しましょう。";
}

export function renderRecords(panel) {
  const runs = history();
  const practiceDays = new Set(runs.map((run) => run.day));
  const stamps = stampDays();
  if (temporaryStamp) stamps.add(temporaryStamp);
  const today = new Date();

  const calendar = panel.querySelector("#record-calendar");
  const drawCalendar = () => {
    const month = new Date(today.getFullYear(), today.getMonth() + recordMonthOffset, 1);
    const displayedMonth = month.getMonth();
    panel.querySelector("#record-month").textContent = `${month.getFullYear()}年${displayedMonth + 1}月`;
    panel.querySelector("#record-next-month").disabled = recordMonthOffset >= 0;
    calendar.replaceChildren();
    for (const weekday of ["日", "月", "火", "水", "木", "金", "土"]) {
      const label = document.createElement("span");
      label.className = "calendar-heading";
      label.textContent = weekday;
      calendar.append(label);
    }
    for (let i = 0; i < month.getDay(); i++) calendar.append(document.createElement("span"));
    while (month.getMonth() === displayedMonth) {
      const cell = document.createElement("span");
      const key = dayKey(month);
      const attended = stamps.has(key) || practiceDays.has(key);
      cell.className = attended ? "calendar-day stamped" : "calendar-day";
      if (key === dayKey(today)) cell.classList.add("today");
      cell.textContent = month.getDate();
      cell.setAttribute("aria-label", `${month.getDate()}日${attended ? "、出席" : ""}`);
      calendar.append(cell);
      month.setDate(month.getDate() + 1);
    }
  };
  drawCalendar();
  panel.querySelector("#record-prev-month").onclick = () => { recordMonthOffset--; drawCalendar(); };
  panel.querySelector("#record-next-month").onclick = () => { if (recordMonthOffset < 0) recordMonthOffset++; drawCalendar(); };
  const tabs = panel.querySelector("#record-mode-tabs");
  const ids = Object.keys(trainingNames).filter((id) => id !== "sprint100");
  let selected = tabs.querySelector('[aria-selected="true"]')?.dataset.mode || runs.at(-1)?.id;
  if (!ids.includes(selected)) selected = ids[0];
  const chooseMode = (id) => {
    selected = id;
    for (const tab of tabs.children) {
      tab.setAttribute("aria-selected", String(tab.dataset.mode === id));
      tab.tabIndex = tab.dataset.mode === id ? 0 : -1;
    }
    renderTrend(panel, runs, id);
    const activeTab = [...tabs.children].find((tab) => tab.dataset.mode === id);
    if (activeTab) tabs.scrollTo({ left: activeTab.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - activeTab.clientWidth) / 2, behavior: "smooth" });
  };
  tabs.replaceChildren(...ids.map((id) => {
    const button = document.createElement("button");
    button.type = "button";
    button.role = "tab";
    button.dataset.mode = id;
    button.textContent = trainingNames[id] || id;
    button.addEventListener("click", () => chooseMode(id));
    return button;
  }));
  const nextMode = panel.querySelector("#record-next-mode");
  nextMode.hidden = ids.length < 2;
  nextMode.onclick = () => chooseMode(ids[(ids.indexOf(selected) + 1) % ids.length]);
  chooseMode(selected);
}

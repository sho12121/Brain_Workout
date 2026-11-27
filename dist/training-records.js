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

export function nextLevel(id) {
  const level = history().findLast((run) => run.id === id)?.nextLevel;
  return Number.isInteger(level) && level >= 1 && level <= 4 ? level : 1;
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
    if (run.level) date.textContent += ` Lv.${run.level}`;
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

export function renderRunResult(panel, { current, previous, saved }) {
  const find = (id) => panel.querySelector("#" + id);
  const metric = metricFor(current.id);
  const comparable = previous.filter((run) => run.level === current.level);
  const baseline = comparable.at(-1);
  const currentValue = metric.value(current);
  const difference = baseline ? currentValue - metric.value(baseline) : 0;
  const improved = metric.lowerIsBetter ? difference < 0 : difference > 0;
  const entries = previous.slice(-5);
  if (baseline && !entries.includes(baseline)) entries.unshift(baseline);
  entries.push(current);
  renderBars(find("session-chart"), entries, metric, current, baseline);
  find("session-chart-unit").textContent = `${metric.label}${metric.lowerIsBetter ? "（短いほど速い）" : ""}`;
  find("session-score").textContent = current.id === "focus" ? `${current.correct}問連続正解`
    : `${current.correct} / ${current.total} 正解`;
  find("session-elapsed").textContent = formatTime(current.elapsed);
  find("session-detail").textContent = [
    current.reason || "",
    current.level ? `今回 Lv.${current.level} · 次回 Lv.${current.nextLevel}` : "",
    saved ? "" : "このブラウザでは今回の記録を保存できませんでした。",
  ].filter(Boolean).join(" · ");

  let note;
  let encouragement;
  if (!baseline) {
    note = previous.length ? "このレベルでの最初の記録です。" : "この種目の最初の記録です。";
    encouragement = "ここからがスタートです。次も、自分のペースでいきましょう。";
  } else if (difference === 0) {
    note = `比較対象と同じ${metric.format(currentValue)}でした。`;
    encouragement = "前の記録を保てましたね。今日も練習を続けられたことが大切です。";
  } else {
    const delta = metric.lowerIsBetter ? metric.format(Math.abs(difference))
      : current.id === "focus" ? `${Math.abs(difference)}問` : `${Math.abs(difference)}ポイント`;
    note = `比較対象より${delta}${metric.lowerIsBetter ? (improved ? "短縮" : "増加") : (improved ? "アップ" : "ダウン")}。`;
    const best = improved && comparable.every((run) => metric.lowerIsBetter
      ? currentValue < metric.value(run) : currentValue > metric.value(run));
    encouragement = improved ? `${note} ${best ? "自己ベストです！" : "練習の成果が出ましたね。"} よくできました！`
      : "結果には波があります。今日もしっかり取り組めましたね。次も一問ずついきましょう。";
  }
  find("session-comparison").textContent = note;
  const score = current.id === "focus" ? `${current.correct}問連続正解` : `${current.total}問中${current.correct}問正解`;
  return `お疲れさまでした。今回の記録は、${score}、${formatTime(current.elapsed)}です。${encouragement}`;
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
    ["記憶レベル3", runs.some((run) => (run.nextLevel || 1) >= 3)],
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
      if ((run.level || 1) !== (leader.level || 1)) return (run.level || 1) > (leader.level || 1) ? run : leader;
      const accuracy = run.correct / run.total;
      const leadingAccuracy = leader.correct / leader.total;
      return accuracy > leadingAccuracy || (accuracy === leadingAccuracy && run.elapsed < leader.elapsed)
        ? run : leader;
    });
    const item = document.createElement("li");
    item.textContent = `${name} · ${best.level ? `Lv.${best.level} · ` : ""}${best.correct}/${best.total}正解 · ${formatTime(best.elapsed)}`;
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

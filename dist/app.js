import { playCorrectSound, prepareCorrectSound, stopCorrectSound } from "./practice-audio.js";
import { nextSessionPace, nextSessionStep, paceDelayFromStart, questionSeconds } from "./adaptive-pace.js?v=3";
import { pendingRecognitionTargets, recordRecognitionMiss, resolveRecognitionMiss } from "./recognition-priority.js";
import { createTapTraining } from "./tap-training.js?v=9";
import { lastTrainingRun, renderRecords, renderRunResult, saveRun, stampedToday, stampToday, startingSettings, stepMaximumFor, trainingNames } from "./training-records.js?v=9";
import { createTeacherDialogue } from "./teacher-dialogue.js";

const byId = (id) => document.getElementById(id);
const pad = byId("pad");
const ink = pad.getContext("2d", { willReadFrequently: true });
const clearButton = byId("clear");
const submitButton = byId("submit");
const navigation = Object.fromEntries(["checkin", "training", "records", "recognition", "collection"]
  .map((name) => [name, byId(name + "-mode")]));
const recognitionStatus = byId("recognition-status");
const collectionStatus = byId("collection-status");
const result = byId("result");
const skip = byId("skip");
const sendSamplesButton = byId("send-samples-button");
const practiceBox = byId("practice-box");
const practiceStatus = byId("practice-feedback");
const questionSlot = byId("question");
const questionLane = byId("question-lane");
const previousQuestion = byId("previous-question");
const upcomingQuestion = byId("upcoming-question");
const soundToggle = byId("sound-toggle");
const trainingPanel = byId("training-panel");
const recordsPanel = byId("records-panel");
const checkinPanel = byId("checkin-panel");
const sessionPanel = byId("session-panel");
const pauseButton = byId("pause-training");
const pauseDialog = byId("pause-dialog");
const warmupButton = byId("memory-next");
const passAnswer = byId("pass-answer");
const width = 80;
const height = 48;
const padding = 4;
const inferenceStartPause = 90;
const correctAnswerPause = 300;
const retryAnswerPause = 500;
const nextQuestionPause = 180;
const normalized = document.createElement("canvas");
normalized.width = width;
normalized.height = height;
const imageContext = normalized.getContext("2d", { willReadFrequently: true });
imageContext.imageSmoothingQuality = "high";

function setInkStyle() {
  ink.lineWidth = 19;
  ink.strokeStyle = ink.fillStyle = "#162f58";
  ink.lineCap = ink.lineJoin = "round";
}
setInkStyle();

let pointer = null;
let previousPoint;
let hasInk = false;
let mode;
let busy = false;
let model;
let modelFailed = false;
let soundEnabled = true;
let inferenceQueue = Promise.resolve();
let database;
let sampleCount = 0;
let collectionAdminKey = "";
let prompt;
let deck = [];
let priorityPrompt = false;
const deferredPriority = new Set();
let questions = [];
let questionIndex = 0;
let practiceId = "sprint20";
let correctAnswers = 0;
let practiceStep = 1;
let practiceStartStep = 1;
let practicePace = "ふつう";
let recallCards = [];
let practiceOutcomes = [];
let firstAttemptCorrect;
let misreadRecorded = false;
let warmup = [];
let warmupIndex = 0;
let startedAt = null;
let elapsedPractice = 0;
let lastTraining;
let selectedTraining;
let recognitionTimer;
let advanceTimer;
let padRevision = 0;
let pausedPractice;
const questionTime = byId("question-time");
let questionDeadline = 0;
let questionRemaining = 0;
let questionFrame;
let checkingAnswer = false;
let awaitingDeadlineRecognition = false;

const practiceTeacher = createTeacherDialogue(byId("practice-coach"), () => soundEnabled);
const trainingTeacher = createTeacherDialogue(byId("training-coach"), () => soundEnabled);
const checkinTeacher = createTeacherDialogue(byId("checkin-coach"), () => soundEnabled);
const sessionTeacher = createTeacherDialogue(byId("session-coach"), () => soundEnabled);
const tapTraining = createTapTraining(trainingPanel, {
  prepare: () => { if (soundEnabled) prepareCorrectSound(); },
  play: () => { if (soundEnabled) playCorrectSound(); },
}, trainingTeacher, finishTraining);
const writingModes = new Set([...trainingPanel.querySelectorAll("[data-write]")].map((button) => button.dataset.write));
const menuPages = [...document.querySelectorAll("[data-menu-page]")];
const menuPageNames = ["鬼トレ", "補助トレーニング", "その他"];
const menuCards = menuPages.map((page) => [...page.querySelectorAll(".training-card")]);
let menuCategoryIndex = 0;
let menuPageIndex = 0;

function showMenuPage(index, direction = 0) {
  const cards = menuCards[menuCategoryIndex];
  const nextIndex = Math.max(0, Math.min(cards.length - 1, index));
  if (direction && nextIndex === menuPageIndex) return;
  menuPageIndex = nextIndex;
  menuPages.forEach((page, pageIndex) => {
    page.hidden = pageIndex !== menuCategoryIndex;
    page.classList.remove("menu-enter-left", "menu-enter-right");
  });
  const current = menuPages[menuCategoryIndex];
  cards.forEach((card, cardIndex) => { card.hidden = cardIndex !== menuPageIndex; });
  if (direction) {
    void current.offsetWidth;
    current.classList.add(direction > 0 ? "menu-enter-right" : "menu-enter-left");
  }
  byId("menu-page-number").textContent = `${String(menuPageIndex + 1).padStart(2, "0")} / ${String(cards.length).padStart(2, "0")}`;
  byId("menu-sheet").setAttribute("aria-label", `${menuPageNames[menuCategoryIndex]}：${cards[menuPageIndex].querySelector("strong").textContent}`);
  const previous = cards[menuPageIndex - 1]?.querySelector("strong").textContent || "";
  const next = cards[menuPageIndex + 1]?.querySelector("strong").textContent || "";
  byId("menu-prev").disabled = !previous;
  byId("menu-next").disabled = !next;
  byId("menu-prev-label").textContent = previous;
  byId("menu-next-label").textContent = next;
  byId("menu-prev").setAttribute("aria-label", previous ? `前の種目、${previous}` : "前の種目はありません");
  byId("menu-next").setAttribute("aria-label", next ? `次の種目、${next}` : "次の種目はありません");
}

function showMenuCategories() {
  byId("menu-categories").hidden = false;
  byId("menu-category-back").closest(".menu-carousel").hidden = true;
  document.querySelector(".menu-swipe-hint").hidden = true;
}

document.querySelectorAll("[data-category]").forEach((button) => button.addEventListener("click", () => {
  menuCategoryIndex = Number(button.dataset.category);
  menuPageIndex = -1;
  byId("menu-categories").hidden = true;
  byId("menu-category-back").closest(".menu-carousel").hidden = false;
  document.querySelector(".menu-swipe-hint").hidden = false;
  showMenuPage(0, 1);
}));
byId("menu-category-back").addEventListener("click", showMenuCategories);

byId("menu-prev").addEventListener("click", () => showMenuPage(menuPageIndex - 1, -1));
byId("menu-next").addEventListener("click", () => showMenuPage(menuPageIndex + 1, 1));
let menuSwipeStart;
byId("menu-sheet").addEventListener("pointerdown", (event) => {
  menuSwipeStart = event.pointerType === "touch" ? { x: event.clientX, y: event.clientY } : undefined;
});
byId("menu-sheet").addEventListener("pointerup", (event) => {
  if (!menuSwipeStart || event.pointerType !== "touch") return;
  const dx = event.clientX - menuSwipeStart.x;
  const dy = event.clientY - menuSwipeStart.y;
  menuSwipeStart = undefined;
  if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    showMenuPage(menuPageIndex + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  }
});
byId("menu-sheet").addEventListener("pointercancel", () => { menuSwipeStart = undefined; });
showMenuCategories();

for (const button of document.querySelectorAll("button")) {
  let start;
  button.addEventListener("touchstart", ({ touches }) => {
    start = touches.length === 1 ? touches[0] : null;
  }, { passive: true });
  button.addEventListener("touchend", (event) => {
    if (!start || event.changedTouches.length !== 1) return;
    const end = event.changedTouches[0];
    const isTap = end.identifier === start.identifier
      && Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) < 10
      && button.contains(document.elementFromPoint(end.clientX, end.clientY));
    start = null;
    if (isTap && !button.disabled && event.cancelable) {
      event.preventDefault();
      button.click();
    }
  }, { passive: false });
}

soundToggle.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundToggle.setAttribute("aria-pressed", String(soundEnabled));
  soundToggle.textContent = soundEnabled ? "サウンドオン" : "サウンドオフ";
  if (soundEnabled) prepareCorrectSound();
  else {
    stopCorrectSound();
    practiceTeacher.mute();
    trainingTeacher.mute();
    checkinTeacher.mute();
    sessionTeacher.mute();
  }
});

function updateButtons() {
  clearButton.disabled = !hasInk || busy;
  submitButton.disabled = !hasInk || pointer !== null || busy || !(mode === "collection" ? database : model);
  sendSamplesButton.disabled = !sampleCount || busy || !collectionAdminKey;
  skip.disabled = busy;
  for (const button of Object.values(navigation)) button.disabled = busy;
  byId("count").textContent = sampleCount + "枚";
}

function invalidateReading() {
  padRevision++;
  clearTimeout(recognitionTimer);
}

function endStroke() {
  if (pointer === null) return;
  const previousPointer = pointer;
  pointer = null;
  if (pad.hasPointerCapture(previousPointer)) pad.releasePointerCapture(previousPointer);
}

function clearPad() {
  invalidateReading();
  clearTimeout(advanceTimer);
  advanceTimer = undefined;
  endStroke();
  ink.clearRect(0, 0, pad.width, pad.height);
  hasInk = false;
  byId("pad-hint").hidden = false;
  result.textContent = "—";
  resetReadingFeedback();
  updateButtons();
}

function resetReadingFeedback() {
  if (model) recognitionStatus.textContent = mode === "practice"
    ? "手書きすると、ここに読み取った数字が表示されます。"
    : "書いたら「認識する」を押してください。";
  showPracticeFeedback(modelFailed ? "認識モデルを読み込めませんでした。ページを再読み込みしてください。"
    : model ? "" : "モデルを読み込んでいます。");
}

function position(event) {
  const bounds = pad.getBoundingClientRect();
  return [
    (event.clientX - bounds.left) * pad.width / bounds.width,
    (event.clientY - bounds.top) * pad.height / bounds.height,
  ];
}

pad.addEventListener("pointerdown", (event) => {
  if (busy || pauseDialog.open || advanceTimer !== undefined || pointer !== null || event.button !== 0) return;
  if (mode === "practice" && questionDeadline && performance.now() >= questionDeadline) {
    tickQuestionTimer();
    return;
  }
  if (awaitingDeadlineRecognition) return;
  event.preventDefault();
  if (mode === "practice") {
    checkingAnswer = false;
    if (soundEnabled) prepareCorrectSound();
  }
  invalidateReading();
  pointer = event.pointerId;
  pad.setPointerCapture(pointer);
  previousPoint = position(event);
  ink.beginPath();
  ink.arc(...previousPoint, ink.lineWidth / 2, 0, 2 * Math.PI);
  ink.fill();
  if (!hasInk && mode === "collection" && database) collectionStatus.textContent = "";
  result.textContent = "—";
  resetReadingFeedback();
  hasInk = true;
  byId("pad-hint").hidden = true;
  updateButtons();
});
pad.addEventListener("contextmenu", (event) => event.preventDefault());
for (const name of ["touchstart", "touchmove"]) {
  pad.addEventListener(name, (event) => event.preventDefault(), { passive: false });
}
for (const name of ["selectstart", "contextmenu", "dragstart"]) {
  document.addEventListener(name, (event) => {
    if (isPlaying()) event.preventDefault();
  });
}
document.addEventListener("selectionchange", () => {
  if (isPlaying()) window.getSelection()?.removeAllRanges();
});

pad.addEventListener("pointermove", (event) => {
  if (pointer !== event.pointerId) return;
  const point = position(event);
  ink.beginPath();
  ink.moveTo(...previousPoint);
  ink.lineTo(...point);
  ink.stroke();
  previousPoint = point;
});

for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
  pad.addEventListener(name, (event) => {
    if (pointer !== event.pointerId) return;
    pointer = null;
    if (name === "pointerup" && mode === "practice" && soundEnabled) prepareCorrectSound();
    updateButtons();
    schedulePracticeRecognition();
  });
}
clearButton.addEventListener("click", () => {
  if (awaitingDeadlineRecognition) {
    timeoutPractice();
    return;
  }
  clearPad();
  if (mode === "practice") checkingAnswer = false;
});

function normalizedPixels() {
  const source = ink.getImageData(0, 0, pad.width, pad.height).data;
  let xMin = pad.width;
  let yMin = pad.height;
  let xMax = -1;
  let yMax = -1;
  for (let y = 0; y < pad.height; y++) {
    for (let x = 0; x < pad.width; x++) {
      if (source[(y * pad.width + x) * 4 + 3]) {
        xMin = Math.min(xMin, x);
        xMax = Math.max(xMax, x);
        yMin = Math.min(yMin, y);
        yMax = Math.max(yMax, y);
      }
    }
  }
  if (xMax < 0) return null;
  const sourceWidth = xMax - xMin + 1;
  const sourceHeight = yMax - yMin + 1;
  const scale = Math.min((width - 2 * padding) / sourceWidth, (height - 2 * padding) / sourceHeight);
  const fittedWidth = Math.max(1, Math.round(sourceWidth * scale));
  const fittedHeight = Math.max(1, Math.round(sourceHeight * scale));
  imageContext.clearRect(0, 0, width, height);
  imageContext.drawImage(pad, xMin, yMin, sourceWidth, sourceHeight,
    Math.floor((width - fittedWidth) / 2), Math.floor((height - fittedHeight) / 2), fittedWidth, fittedHeight);
  const rgba = imageContext.getImageData(0, 0, width, height).data;
  return Uint8Array.from({ length: width * height }, (_, index) => rgba[index * 4 + 3]);
}

function shuffle(values) {
  for (let index = values.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [values[index], values[other]] = [values[other], values[index]];
  }
  return values;
}

function nextPrompt() {
  const pending = Object.entries(pendingRecognitionTargets())
    .filter(([label]) => !deferredPriority.has(Number(label)))
    .sort((left, right) => right[1] - left[1] || Number(left[0]) - Number(right[0]));
  const preferred = pending.find(([label]) => Number(label) !== prompt) || pending[0];
  if (preferred) {
    prompt = Number(preferred[0]);
    priorityPrompt = true;
    byId("prompt").textContent = String(prompt);
    byId("priority-note").dataset.priority = "true";
    byId("priority-note").textContent = `読み取りが苦手だった数字を優先中 · あと${preferred[1]}枚`;
    return;
  }
  priorityPrompt = false;
  byId("priority-note").dataset.priority = "false";
  byId("priority-note").textContent = "通常の出題";
  if (deck.length === 1 && deck[0] === prompt) deck = [];
  if (deck.length === 0) {
    const singles = Array.from({ length: 10 }, (_, index) => index);
    const doubles = shuffle(Array.from({ length: 90 }, (_, index) => index + 10));
    deck = shuffle([...singles, ...doubles.slice(0, 10)]);
  }
  if (deck.at(-1) === prompt) [deck[0], deck[deck.length - 1]] = [deck.at(-1), deck[0]];
  prompt = deck.pop();
  byId("prompt").textContent = String(prompt);
}

function makeQuestions(count) {
  const choices = { "＋": [], "−": [], "×": [], "÷": [] };
  for (let left = 0; left <= 9; left++) {
    for (let right = 0; right <= 9; right++) {
      const add = (operator, answer) => choices[operator].push({ left, right, operator, answer });
      add("＋", left + right);
      if (left >= right) add("−", left - right);
      add("×", left * right);
      if (right > 0 && left % right === 0) add("÷", left / right);
    }
  }
  return shuffle(Object.values(choices).flatMap((group) => shuffle(group).slice(0, count / 4)));
}

function makeSpeedQuestions() {
  const addition = [], subtraction = [];
  for (let left = 0; left <= 9; left++) for (let right = 0; right <= 9; right++) {
    addition.push({ left, right, operator: "＋", answer: left + right });
    if (left >= right) subtraction.push({ left, right, operator: "−", answer: left - right });
  }
  return shuffle([...shuffle(addition).slice(0, 15), ...shuffle(subtraction).slice(0, 15)]);
}

function makeSums(termCount) {
  return Array.from({ length: 15 }, () => {
    const numbers = Array.from({ length: termCount }, () => 1 + Math.floor(Math.random() * 9));
    return { text: `${numbers.join(" ＋ ")} ＝ ?`, answer: numbers.reduce((sum, value) => sum + value, 0) };
  });
}

function practiceQuestionSeconds(id, pace, step) {
  return questionSeconds(pace) + (id === "sum" ? 3 + (step - 1) : 0);
}

function equationElement(question, answer = "?") {
  const line = document.createElement("span");
  line.className = "equation-line";
  line.append(document.createTextNode(`${question.left} ${question.operator} ${question.right} ＝ `));
  const answerCell = document.createElement("span");
  answerCell.className = "equation-answer";
  answerCell.textContent = String(answer);
  line.append(answerCell);
  return line;
}

function renderQuestion(animate = false) {
  const remembering = warmupIndex < warmup.length;
  const question = remembering ? warmup[warmupIndex] : questions[questionIndex];
  if (remembering || !question) stopQuestionTimer();
  else startQuestionTimer(practiceQuestionSeconds(practiceId, practicePace, practiceStep) * 1000);
  const recall = practiceId === "recall";
  if (recall && !remembering && question) {
    question.answer = recallCards[warmup.length + questionIndex - practiceStep].answer;
  }
  questionSlot.dataset.variant = practiceId;
  byId("progress").max = questions.length;
  byId("progress").value = questionIndex;
  byId("question-count").textContent = remembering ? `記憶 ${warmupIndex + 1} / ${warmup.length}`
    : `${Math.min(questionIndex + 1, questions.length)} / ${questions.length} 問`;
  byId("memory-note").hidden = !recall || !question;
  byId("memory-note").textContent = remembering ? "答えを覚えてください。"
    : `${practiceStep}問前の答えを書いてください。`;
  byId("memory-warmup").hidden = !remembering;
  passAnswer.hidden = !recall || remembering || !question;
  passAnswer.textContent = "パス";

  const conveyor = practiceId === "sprint20" || practiceId === "speed30";
  questionLane.classList.toggle("conveyor", conveyor);
  if (conveyor) {
    const previous = questions[questionIndex - 1];
    const upcoming = questions[questionIndex + 1];
    previousQuestion.hidden = !previous;
    upcomingQuestion.hidden = !upcoming || !question;
    previousQuestion.replaceChildren(...(previous ? [equationElement(previous, previous.answer)] : []));
    upcomingQuestion.replaceChildren(...(upcoming && question ? [equationElement(upcoming)] : []));
    questionSlot.replaceChildren(question ? equationElement(question) : document.createTextNode(`${questions.length}問クリア！`));
    questionSlot.classList.toggle("question-finished", !question);
    questionLane.classList.remove("conveyor-rise");
    if (animate && questionIndex > 0 && question) {
      void questionLane.offsetWidth;
      questionLane.classList.add("conveyor-rise");
    }
    practiceBox.classList.toggle("practice-complete", !question);
    byId("answer-area").hidden = !question;
    return;
  }
  previousQuestion.hidden = upcomingQuestion.hidden = true;
  questionLane.classList.remove("conveyor-rise");
  questionSlot.classList.remove("question-finished");

  const outgoing = animate && questionSlot.lastElementChild;
  questionSlot.replaceChildren();
  if (outgoing) {
    outgoing.className = "question-out";
    outgoing.setAttribute("aria-hidden", "true");
    questionSlot.append(outgoing);
    outgoing.addEventListener("animationend", () => outgoing.remove(), { once: true });
  }
  const next = document.createElement("span");
  if (animate) next.className = "question-in";
  if (!question) next.classList.add("question-finished");
  next.textContent = question
    ? question.text || `${question.left} ${question.operator} ${question.right} ＝ ?`
    : recall ? "記憶練習完了！" : `${questions.length}問クリア！`;
  questionSlot.append(next);
  practiceBox.classList.toggle("practice-complete", !question);
  byId("answer-area").hidden = remembering || !question;
}

function beginPractice(id = practiceId, { speak = true } = {}) {
  clearPad();
  practiceId = id;
  document.body.dataset.practice = id;
  correctAnswers = 0;
  practiceOutcomes = [];
  firstAttemptCorrect = undefined;
  misreadRecorded = false;
  awaitingDeadlineRecognition = false;
  const settings = startingSettings(id);
  practiceStep = practiceStartStep = settings.step;
  practicePace = settings.pace;
  recallCards = [];
  questionIndex = 0;
  warmup = [];
  warmupIndex = 0;
  startedAt = null;
  elapsedPractice = 0;
  if (id === "recall") {
    recallCards = makeQuestions(20).slice(0, 12 + practiceStep);
    warmup = recallCards.slice(0, practiceStep);
    questions = recallCards.slice(practiceStep).map((card) => ({ ...card }));
  } else {
    questions = id === "sum" ? makeSums(practiceStep + 2) : id === "speed30" ? makeSpeedQuestions() : makeQuestions(20);
  }
  practiceTeacher.say(id === "recall" ? "まずは答えを覚えるところから。焦らずに始めましょう。"
    : "一問ずつ、リズムをつかんでいきましょう。", { speak });
  if (mode === "practice") updatePracticeHeading();
  renderQuestion(true);
}

function updatePracticeHeading() {
  byId("title").textContent = practiceId === "sprint20" ? "手書きで計算練習" : trainingNames[practiceId];
  const instructions = {
    sprint20: "四則演算（＋−÷×）を20問。答えを書くと自動で読み取ります。",
    speed30: "足し算と引き算を30問。時間内に書くと自動で読み取ります。",
    recall: `計算をしながら、少し前の答えを思い出します。現在は${practiceStep}問前です。`,
    sum: `${practiceStep + 2}項の数字をすべて足して、合計を書いてください。`,
  };
  byId("helper").textContent = instructions[practiceId];
}

function startPracticeClock() {
  startedAt ??= performance.now();
}

function pausePracticeClock() {
  if (startedAt === null) return;
  elapsedPractice += performance.now() - startedAt;
  startedAt = null;
}

function stopQuestionTimer() {
  cancelAnimationFrame(questionFrame);
  questionDeadline = 0;
  questionTime.hidden = true;
  pausePracticeClock();
}

function startQuestionTimer(milliseconds = questionRemaining) {
  cancelAnimationFrame(questionFrame);
  questionRemaining = milliseconds;
  questionTime.max = practiceQuestionSeconds(practiceId, practicePace, practiceStep);
  questionTime.value = milliseconds / 1000;
  questionTime.hidden = false;
  if (!model || pauseDialog.open) return;
  startPracticeClock();
  questionDeadline = performance.now() + milliseconds;
  questionFrame = requestAnimationFrame(tickQuestionTimer);
}

function tickQuestionTimer() {
  if (!questionDeadline || mode !== "practice" || pauseDialog.open) return;
  questionRemaining = Math.max(0, questionDeadline - performance.now());
  questionTime.value = questionRemaining / 1000;
  if (questionRemaining <= 0) {
    cancelAnimationFrame(questionFrame);
    questionDeadline = 0;
    if (checkingAnswer && pointer === null && hasInk) {
      awaitingDeadlineRecognition = true;
      pausePracticeClock();
    } else timeoutPractice();
  } else questionFrame = requestAnimationFrame(tickQuestionTimer);
}

function timeoutPractice() {
  awaitingDeadlineRecognition = false;
  advancePractice(false);
  if (mode === "practice") showPracticeFeedback("時間切れ。次の問題へ進みます。", "retry");
}

function holdQuestionTimer() {
  if (questionDeadline) questionRemaining = Math.max(0, questionDeadline - performance.now());
  cancelAnimationFrame(questionFrame);
  questionDeadline = 0;
  pausePracticeClock();
}

function advancePractice(correct) {
  stopQuestionTimer();
  checkingAnswer = false;
  awaitingDeadlineRecognition = false;
  if (firstAttemptCorrect === undefined) {
    firstAttemptCorrect = correct;
    practiceOutcomes.push(correct);
  }
  if (firstAttemptCorrect) correctAnswers++;
  firstAttemptCorrect = undefined;
  misreadRecorded = false;
  clearPad();
  questionIndex++;
  if (questionIndex === questions.length) {
    pausePracticeClock();
    const total = questions.length;
    const accuracy = correctAnswers / total;
    const previous = lastTrainingRun(practiceId);
    const hasStep = stepMaximumFor(practiceId) > 0;
    const endStep = hasStep ? ((practicePace === "最速" && accuracy >= .9)
      || (practicePace === "ゆっくり" && accuracy < .7)
      ? practiceStep : nextSessionStep(accuracy, practiceStep, previous, stepMaximumFor(practiceId))) : undefined;
    finishTraining({ id: practiceId, elapsed: Math.round(elapsedPractice), correct: correctAnswers,
      total, startStep: hasStep ? practiceStartStep : undefined,
      endStep,
      maxStep: hasStep ? practiceStep : undefined,
      startPace: practicePace, endPace: endStep !== undefined && endStep !== practiceStep
        ? practicePace : nextSessionPace(accuracy, practicePace, previous) });
    return;
  }
  if (questionIndex === Math.floor(questions.length / 2)) {
    practiceTeacher.say(`${questionIndex}問まで進みました。残りも一問ずついきましょう。`);
  }
  renderQuestion(true);
}

function showPracticeFeedback(message, tone = "") {
  practiceStatus.textContent = message;
  practiceStatus.dataset.tone = tone;
}

function schedulePracticeRecognition() {
  if (mode !== "practice" || pauseDialog.open || warmupIndex < warmup.length || !model || !hasInk
    || pointer !== null || !questions[questionIndex]) return;
  if (questionDeadline && performance.now() >= questionDeadline) {
    tickQuestionTimer();
    return;
  }
  clearTimeout(recognitionTimer);
  checkingAnswer = true;
  const stoppedAt = performance.now();
  recognitionTimer = setTimeout(() => readPracticeAnswer(stoppedAt), inferenceStartPause);
}

async function readPracticeAnswer(stoppedAt) {
  const pixels = normalizedPixels();
  if (!pixels) {
    checkingAnswer = false;
    if (awaitingDeadlineRecognition) timeoutPractice();
    return;
  }
  const revision = padRevision;
  const question = questions[questionIndex];
  try {
    const prediction = await recognize(pixels);
    if (revision !== padRevision) return;
    const correct = prediction.value === String(question.answer);
    const pause = correct ? paceDelayFromStart(practiceOutcomes, correctAnswerPause, practicePace)
      : paceDelayFromStart(practiceOutcomes, retryAnswerPause, practicePace);
    recognitionTimer = setTimeout(() => showPracticePrediction(prediction.value, correct, prediction.confident),
      Math.max(0, stoppedAt + pause - performance.now()));
  } catch (error) {
    if (revision !== padRevision) return;
    console.error(error);
    if (awaitingDeadlineRecognition) { timeoutPractice(); return; }
    showPracticeFeedback("読み取れませんでした。時間内に消して書き直してください。", "retry");
    checkingAnswer = false;
  }
}

function showPracticePrediction(value, correct, confident) {
  if (awaitingDeadlineRecognition && !correct) { timeoutPractice(); return; }
  result.textContent = value;
  recognitionStatus.textContent = "数字を読み取りました。";
  if (!correct) {
    if (!misreadRecorded) {
      recordRecognitionMiss(questions[questionIndex].answer);
      misreadRecorded = true;
    }
    showPracticeFeedback(confident
      ? `${value} と読み取りました。時間内に「消す」で書き直してください。`
      : "判定が曖昧です。時間内に「消す」で書き直してください。", "retry");
    checkingAnswer = false;
    return;
  }
  checkingAnswer = false;
  stopQuestionTimer();
  showPracticeFeedback(`正解！ ${value}`, "correct");
  if (practiceId === "sprint20" || practiceId === "speed30") {
    const answerCell = questionSlot.querySelector(".equation-answer");
    if (answerCell) {
      answerCell.textContent = value;
      answerCell.classList.add("answered");
    }
  }
  if (soundEnabled) playCorrectSound();
  advanceTimer = setTimeout(() => advancePractice(true), paceDelayFromStart(practiceOutcomes, nextQuestionPause, practicePace));
}

function renderCheckin({ justStamped = false, saved = true } = {}) {
  const stamped = stampedToday();
  byId("checkin-date").textContent = new Intl.DateTimeFormat("ja-JP", { dateStyle: "full" }).format(new Date());
  byId("stamp-today").disabled = stamped;
  byId("stamp-today").textContent = stamped ? "出席済み" : "スタンプを押す";
  byId("stamp-today").classList.toggle("stamped", stamped);
  byId("checkin-feedback").textContent = saved ? "" : "今日のスタンプは、このページを開いている間だけ残ります。";
  byId("checkin-continue").hidden = byId("checkin-coach").hidden = !stamped;
  if (stamped) checkinTeacher.say(justStamped ? "今日も来てくれましたね。気になる種目から、一つ始めてみましょう。"
    : "おかえりなさい。今日はもう出席できています。自分のペースで練習しましょう。", { speak: justStamped });
  updateButtons();
}

function finishTraining(run) {
  if (!isPlaying()) return;
  const result = saveRun(run);
  lastTraining = run.id;
  switchMode("session", { leaveGame: true });
  byId("helper").textContent = trainingNames[run.id];
  const message = renderRunResult(sessionPanel, result);
  byId("title").focus();
  sessionTeacher.say(message);
}

function startTraining(id) {
  if (!trainingNames[id] || isPlaying()) return;
  if (mode !== "training") switchMode("training");
  if (mode !== "training") return;
  selectedTraining = id;
  const { step, pace } = startingSettings(id);
  byId("intro-name").textContent = trainingNames[id];
  byId("intro-prefix").textContent = id === "sum" ? "現在の項数は"
    : ["recall", "shapes", "sequence"].includes(id) ? "現在のステップは" : "現在のテンポは";
  byId("intro-step").textContent = id === "sequence" ? `位置${step + 2}個（${pace}）`
    : id === "sum" ? `${step + 2}項（${pace}）`
      : ["recall", "shapes"].includes(id) ? `${step}バック（${pace}）` : pace;
  const descriptions = {
    sprint20: "四則演算（＋−÷×）を20問。答えを下の枠に書きます。", speed30: "足し算・引き算の答えを時間内に書きます。30問続けましょう。",
    recall: "計算の答えを覚え、少し後で下の枠に書きます。", sum: "同じ項数の足し算を15問。項数は結果に応じて次回変わります。",
    multiples: "出た数字が倍数なら「はい」、違えば「いいえ」を押します。", shapes: "図形を覚え、少し前と同じなら「はい」、違えば「いいえ」を押します。",
    sequence: "光る場所を順番に覚え、光り終わったら同じ順で押します。", focus: "画面の問いを読み、時間内に「はい」「いいえ」で答えます。",
  };
  byId("intro-description").textContent = descriptions[id] + (id === "sequence"
    ? " 光り終わってから入力時間が始まります。"
    : ` 1問の制限時間は約${practiceQuestionSeconds(id, pace, step)}秒です。`);
  byId("training-menu").hidden = true;
  byId("training-intro").hidden = false;
  byId("intro-start").focus({ preventScroll: true });
}

function beginSelectedTraining() {
  const id = selectedTraining;
  if (!id || mode !== "training") return;
  byId("training-intro").hidden = true;
  if (writingModes.has(id)) {
    switchMode("practice", { writeId: id });
  } else {
    switchMode("tap", { tapId: id });
    if (mode === "tap") tapTraining.start(id, startingSettings(id));
  }
  byId("title").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function isPlaying() {
  return mode === "practice" || mode === "tap";
}

function protectActiveRun(event) {
  event.preventDefault();
  event.returnValue = "";
}

function switchMode(newMode, { writeId, tapId, leaveGame = false } = {}) {
  if (isPlaying() && !leaveGame) return;
  if (["practice", "training", "tap"].includes(newMode) && !stampedToday()) newMode = "checkin";
  if (newMode === "collection" && !collectionAdminKey) newMode = "collection-login";
  if (mode === newMode) {
    if (mode === "checkin" && !stampedToday()) renderCheckin();
    return;
  }
  const oldMode = mode;
  if (mode === "collection" && newMode !== "collection") collectionAdminKey = "";
  if (mode === "practice") {
    stopQuestionTimer();
    checkingAnswer = false;
    pausePracticeClock();
    practiceTeacher.stop();
  }
  if (mode === "tap") tapTraining.showMenu();
  if (mode === "checkin") checkinTeacher.stop();
  if (mode === "session") sessionTeacher.stop();
  if (newMode !== "session") stopCorrectSound();
  mode = newMode;
  document.body.dataset.scene = mode;
  const scene = document.querySelector(".game-scene");
  scene.classList.remove("scene-enter");
  void scene.offsetWidth;
  scene.classList.add("scene-enter");
  const journeyStep = mode === "checkin" ? "checkin" : mode === "session" || mode === "records" ? "session" : "training";
  document.querySelectorAll("[data-journey]").forEach((item) => {
    if (item.dataset.journey === journeyStep) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  pauseButton.hidden = byId("play-indicator").hidden = !isPlaying();
  navigation.training.hidden = !["records", "recognition", "collection", "collection-login"].includes(mode);
  if (isPlaying()) window.addEventListener("beforeunload", protectActiveRun);
  else window.removeEventListener("beforeunload", protectActiveRun);
  const practicing = mode === "practice";
  const collecting = mode === "collection";
  const writing = practicing || collecting || mode === "recognition";
  byId("handwriting-workspace").hidden = !writing;
  byId("collection-login-panel").hidden = mode !== "collection-login";
  checkinPanel.hidden = mode !== "checkin";
  sessionPanel.hidden = mode !== "session";
  trainingPanel.hidden = mode !== "training" && mode !== "tap";
  recordsPanel.hidden = mode !== "records";
  if (mode === "training") {
    byId("training-intro").hidden = true;
    byId("training-menu").hidden = false;
    byId("menu-date").textContent = new Intl.DateTimeFormat("ja-JP", {
      month: "long", day: "numeric", weekday: "long",
    }).format(new Date());
    showMenuCategories();
  }
  if (mode === "records") renderRecords(recordsPanel);
  document.body.classList.toggle("collection", collecting);
  submitButton.hidden = practicing;
  practiceBox.hidden = practiceStatus.hidden = !practicing;
  byId("practice-coach").hidden = !practicing;
  byId("result-box").hidden = collecting;
  byId("collection-box").hidden = !collecting;
  const titles = { recognition: "手書きの数字を読む", collection: "学習データを集める", "collection-login": "学習データを集める",
    training: "練習メニュー", tap: trainingNames[tapId], records: "練習記録", checkin: "今日の日記", session: "お疲れさまでした" };
  const helpers = {
    recognition: "1つの枠に、0〜99の数字を書いてください。",
    collection: "表示された数字を1つの枠に書いて、正解付きで保存します。",
    "collection-login": "管理キーを入力してから手書き画面を開きます。",
    training: "計算・記憶・判断から、今日の練習を選びます。",
    tap: "",
    records: "完了した練習の成績と日付を、このブラウザに記録します。",
    checkin: "スタンプを押してから、練習を始めましょう。",
    session: "",
  };
  if (practicing) updatePracticeHeading();
  else {
    byId("title").textContent = titles[mode];
    byId("helper").textContent = helpers[mode];
  }
  if (mode === "collection-login") byId("collection-admin-key").focus({ preventScroll: true });
  submitButton.textContent = collecting ? "保存して次へ" : "認識する";
  if (collecting) {
    deferredPriority.clear();
    nextPrompt();
  }
  clearPad();
  const padHeight = practicing ? 278 : 360;
  if (pad.height !== padHeight) {
    pad.height = padHeight;
    setInkStyle();
  }
  if (practicing && (writeId || questionIndex >= questions.length)) beginPractice(writeId || practiceId);
  else if (practicing) renderQuestion();
  else byId("answer-area").hidden = false;
  if (mode === "checkin") renderCheckin();
}

function openPause() {
  if (!isPlaying() || pauseDialog.open) return;
  stopCorrectSound();
  if (mode === "practice") {
    pausedPractice = { clockRunning: startedAt !== null, accepted: advanceTimer !== undefined };
    holdQuestionTimer();
    pausePracticeClock();
    invalidateReading();
    clearTimeout(advanceTimer);
    advanceTimer = undefined;
    endStroke();
    practiceTeacher.stop();
  } else {
    tapTraining.pause();
  }
  pauseDialog.showModal();
}

pauseButton.addEventListener("click", openPause);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !isPlaying() || pauseDialog.open) return;
  event.preventDefault();
  openPause();
});
function resumeGame() {
  if (!pauseDialog.open) return;
  pauseDialog.close();
  if (mode === "practice" && pausedPractice) {
    if (pausedPractice.clockRunning) startPracticeClock();
    if (pausedPractice.accepted) {
      advanceTimer = setTimeout(() => advancePractice(true), paceDelayFromStart(practiceOutcomes, nextQuestionPause, practicePace));
    }
    else {
      if (!awaitingDeadlineRecognition) startQuestionTimer(questionRemaining);
      schedulePracticeRecognition();
    }
    pausedPractice = undefined;
  } else if (mode === "tap") {
    tapTraining.resume();
  }
  pauseButton.focus();
}

byId("resume-training").addEventListener("click", resumeGame);
pauseDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  resumeGame();
});
byId("quit-training").addEventListener("click", () => {
  if (!pauseDialog.open) return;
  pauseDialog.close();
  pausedPractice = undefined;
  switchMode("training", { leaveGame: true });
  byId("title").focus();
});

for (const [name, button] of Object.entries(navigation)) button.addEventListener("click", () => {
  switchMode(name);
});
byId("collection-login").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (mode !== "collection-login") return;
  const input = byId("collection-admin-key");
  const key = input.value.trim();
  if (!/^[A-Za-z0-9]{8}$/.test(key)) return;
  collectionAdminKey = key;
  input.value = "";
  byId("collection-login-status").textContent = "";
  switchMode("collection");
});
trainingPanel.querySelectorAll("[data-write]").forEach((button) => button.addEventListener("click", () => startTraining(button.dataset.write)));
trainingPanel.querySelectorAll("[data-tap]").forEach((button) => button.addEventListener("click", () => startTraining(button.dataset.tap)));
byId("stamp-today").addEventListener("click", () => {
  if (stampedToday()) return;
  renderCheckin({ justStamped: true, saved: stampToday() });
  const stamp = byId("stamp-today");
  stamp.classList.remove("stamp-impact");
  void stamp.offsetWidth;
  stamp.classList.add("stamp-impact");
  stamp.addEventListener("animationend", () => stamp.classList.remove("stamp-impact"), { once: true });
  byId("checkin-continue").focus();
});
byId("checkin-continue").addEventListener("click", () => {
  switchMode("training");
  byId("title").focus();
});
byId("session-retry").addEventListener("click", () => startTraining(lastTraining));
byId("intro-start").addEventListener("click", beginSelectedTraining);
byId("intro-back").addEventListener("click", () => {
  selectedTraining = undefined;
  byId("training-intro").hidden = true;
  byId("training-menu").hidden = false;
});
byId("session-training").addEventListener("click", () => switchMode("training"));
warmupButton.addEventListener("click", () => {
  if (pauseDialog.open || warmupIndex >= warmup.length) return;
  startPracticeClock();
  warmupIndex++;
  renderQuestion(true);
});
passAnswer.addEventListener("click", () => {
  if (pauseDialog.open || advanceTimer !== undefined || !questions[questionIndex]) return;
  advancePractice(false);
});
skip.addEventListener("click", () => {
  if (mode === "collection" && priorityPrompt) deferredPriority.add(prompt);
  clearPad();
  if (database) collectionStatus.textContent = "";
  nextPrompt();
});

function sampleRequest(mode, action) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("samples", mode);
    const request = action(transaction.objectStore("samples"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction aborted"));
  });
}

async function openDatabase() {
  try {
    database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("handwritten-digit-samples", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("samples", { autoIncrement: true });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
      request.onblocked = () => {
        collectionStatus.textContent = "別のタブでこのアプリを閉じると保存を開始できます。";
      };
    });
    sampleCount = await sampleRequest("readonly", (store) => store.count());
    if (!busy && !sampleCount) collectionStatus.textContent = "画像はこのブラウザに保存されます。";
  } catch (error) {
    database = null;
    console.error(error);
    collectionStatus.textContent = "保存領域を開けませんでした。ブラウザの設定を確認してください。";
  }
  updateButtons();
}

function bestDigit(scores) {
  const max = Math.max(...scores);
  return {
    digit: scores.indexOf(max),
    score: 1 / scores.reduce((sum, value) => sum + Math.exp(value - max), 0),
  };
}

async function recognize(pixels) {
  const tensor = new model.Tensor("float32", Float32Array.from(pixels, (value) => value / 255),
    [1, 1, height, width]);
  const pending = inferenceQueue.then(() => model.session.run({ image: tensor }));
  inferenceQueue = pending.catch(() => {});
  const scores = await pending;
  const first = bestDigit(scores.first.data);
  const second = bestDigit(scores.second.data);
  return {
    value: String(first.digit) + (second.digit === 10 ? "" : String(second.digit)),
    confident: Math.min(first.score, second.score) >= 0.8,
  };
}

async function activeModelUrl() {
  const endpoint = new URL("./api/model", import.meta.url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
    if (!response.ok) return null;
    const manifest = await response.json();
    if (typeof manifest.url === "string" && /^\/api\/model\?v=[0-9]{13}-[0-9a-f]{32}$/.test(manifest.url)) {
      return new URL(manifest.url, endpoint).href;
    }
  } catch {
    // Bundled deployments and temporary service failures use the included model.
  } finally {
    clearTimeout(timeout);
  }
  return null;
}

async function loadModel() {
  try {
    const [ort, activeUrl] = await Promise.all([import("./vendor/ort.wasm.min.mjs"), activeModelUrl()]);
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = new URL("./vendor/", import.meta.url).href;
    const openSession = (url) => ort.InferenceSession.create(url, { executionProviders: ["wasm"] });
    const bundledUrl = new URL("./models/digits.onnx", import.meta.url).href;
    const session = activeUrl ? await openSession(activeUrl).catch(() => openSession(bundledUrl)) : await openSession(bundledUrl);
    model = { session, Tensor: ort.Tensor };
    resetReadingFeedback();
    if (mode === "practice" && questionRemaining > 0 && !questionDeadline && !checkingAnswer) startQuestionTimer(questionRemaining);
    schedulePracticeRecognition();
  } catch (error) {
    console.error(error);
    modelFailed = true;
    recognitionStatus.textContent = "認識モデルを読み込めませんでした。ページを再読み込みしてください。";
    resetReadingFeedback();
  }
  updateButtons();
}

submitButton.addEventListener("click", async () => {
  const pixels = normalizedPixels();
  if (!pixels) return;
  busy = true;
  updateButtons();
  try {
    if (mode === "collection") {
      const label = prompt;
      await sampleRequest("readwrite", (store) => store.add({
        label, pixels: btoa(String.fromCharCode(...pixels)),
      }));
      resolveRecognitionMiss(label);
      deferredPriority.delete(label);
      sampleCount = await sampleRequest("readonly", (store) => store.count());
      clearPad();
      nextPrompt();
      collectionStatus.textContent = label + " を保存しました。";
    } else {
      recognitionStatus.textContent = "数字を読み取っています。";
      const prediction = await recognize(pixels);
      result.textContent = prediction.value;
      recognitionStatus.textContent = !prediction.confident
        ? "判定が曖昧です。結果を確認し、必要なら書き直してください。" : "数字を読み取りました。";
    }
  } catch (error) {
    console.error(error);
    (mode === "collection" ? collectionStatus : recognitionStatus).textContent = mode === "collection"
      ? "保存できませんでした。もう一度お試しください。" : "認識に失敗しました。もう一度お試しください。";
  } finally {
    busy = false;
    updateButtons();
  }
});

sendSamplesButton.addEventListener("click", async () => {
  if (busy || !sampleCount || !database || !collectionAdminKey || mode !== "collection") return;
  busy = true;
  updateButtons();
  try {
    const samples = await sampleRequest("readonly", (store) => store.getAll());
    const selected = samples.slice(-750);
    const response = await fetch("./api/training", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${collectionAdminKey}` },
      body: JSON.stringify({ version: 1, width, height, samples: selected }),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401) {
      collectionStatus.textContent = "管理キーが正しくありません。もう一度入力してください。";
      collectionAdminKey = "";
      switchMode("collection-login");
      byId("collection-login-status").textContent = "管理キーが正しくありません。もう一度入力してください。";
      return;
    }
    if (!response.ok) throw new Error(payload.error || "クラウド学習に接続できませんでした。");
    collectionStatus.textContent = `${selected.length}枚を送りました。追加学習を開始しました。進み具合を確認してください。`;
  } catch (error) {
    console.error(error);
    collectionStatus.textContent = error.message || "送信に失敗しました。もう一度お試しください。";
  } finally {
    busy = false;
    updateButtons();
  }
});

switchMode("checkin");
openDatabase();
loadModel();

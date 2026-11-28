import { focusSeconds, nextSessionPace, nextSessionStep, paceDelayFromStart, questionSeconds } from "./adaptive-pace.js?v=3";
import { lastTrainingRun, stepMaximumFor, trainingNames } from "./training-records.js?v=9";

const symbols = ["●", "▲", "■", "◆", "✦", "⬟"];
const pick = (values) => values[Math.floor(Math.random() * values.length)];

export function createTapTraining(panel, sound, teacher, onComplete) {
  const get = (id) => panel.querySelector("#" + id);
  const menu = get("training-menu");
  const game = get("training-game");
  const status = get("training-message");
  const rule = get("training-rule");
  const stimulus = get("training-stimulus");
  const count = get("training-count");
  const choices = get("training-choices");
  const yes = get("training-yes");
  const no = get("training-no");
  const ready = get("training-ready");
  const tileBoard = get("training-tiles");
  const sequencePhase = get("sequence-phase");
  const tiles = [...tileBoard.querySelectorAll("button")];
  const focusMeter = get("focus-time");
  let run;
  let timer;
  let frame;
  let pending;

  function cancelTiming() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    pending = undefined;
  }

  function later(action, delay) {
    pending = { action, due: performance.now() + delay };
    timer = setTimeout(() => {
      pending = undefined;
      action();
    }, delay);
  }

  function pause() {
    if (!run || run.pausedAt !== undefined) return;
    run.pausedAt = performance.now();
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    teacher.stop();
  }

  function resume() {
    if (run?.pausedAt === undefined) return;
    const timeAway = performance.now() - run.pausedAt;
    run.pausedAt = undefined;
    if (run.started !== null) run.started += timeAway;
    if (pending) later(pending.action, Math.max(0, pending.due + timeAway - performance.now()));
    if (run.phase === "answer" || run.phase === "tap") {
      run.deadline += timeAway;
      frame = requestAnimationFrame(tickFocus);
    }
  }

  function showMenu() {
    cancelTiming();
    teacher.stop();
    run = undefined;
    menu.hidden = false;
    game.hidden = true;
  }

  function start(id, settings = { step: 1, pace: "ふつう" }) {
    cancelTiming();
    sound.prepare();
    const adaptive = stepMaximumFor(id) > 0;
    run = { id, step: adaptive ? settings.step : undefined, startStep: adaptive ? settings.step : undefined,
      maxStep: adaptive ? settings.step : undefined, startPace: settings.pace,
      outcomes: [], index: 0, correct: 0, started: null, phase: "ready" };
    run.total = id === "sequence" ? 5 : 12;
    run.items = [];
    menu.hidden = true;
    game.hidden = false;
    status.textContent = "";
    status.classList.remove("answer-correct", "answer-miss", "sequence-correct", "sequence-miss");
    sequencePhase.hidden = true;
    count.textContent = "";
    ready.hidden = choices.hidden = tileBoard.hidden = focusMeter.hidden = true;
    stimulus.hidden = false;
    teacher.say("一問ずつ、落ち着いて進めましょう。");
    stimulus.textContent = trainingNames[id];
    if (id === "sequence") {
      rule.textContent = "光った場所を順番にタッチしてください。";
      showReady("はじめる");
    } else if (id === "shapes") {
      rule.textContent = `${run.step}つ前の図形と同じかを答えます。まず覚えるところから始めましょう。`;
      showShape();
    } else if (id === "focus") {
      rule.textContent = `各問${focusSeconds([], run.startPace)}秒。間違うか時間切れになるまで、2種類の判定を交互に続けます。`;
      showReady("はじめる");
    } else {
      showMultiple();
    }
  }

  function showReady(label) {
    ready.hidden = false;
    ready.textContent = label;
  }

  function showChoices(noLabel, yesLabel) {
    ready.hidden = true;
    choices.hidden = false;
    no.textContent = noLabel;
    yes.textContent = yesLabel;
    no.disabled = yes.disabled = false;
    run.phase = "answer";
    if (run.started === null) run.started = performance.now();
    startTapTimer();
  }

  function startTapTimer(seconds = questionSeconds(run.startPace)) {
    cancelAnimationFrame(frame);
    focusMeter.hidden = false;
    focusMeter.max = seconds;
    focusMeter.value = seconds;
    run.deadline = performance.now() + seconds * 1000;
    frame = requestAnimationFrame(tickFocus);
  }

  function showMultiple() {
    const divisors = [2, 3, 4, 5, 6, 7, 8, 9];
    const divisor = pick(divisors.filter((value) => value !== run.divisor));
    run.divisor = divisor;
    run.answer = Math.random() < 0.5;
    const possible = Array.from({ length: 90 }, (_, i) => i + 10);
    const number = pick(possible.filter((value) => (value % divisor === 0) === run.answer));
    displayRound();
    rule.textContent = `${divisor}の倍数ですか？`;
    stimulus.textContent = number;
    showChoices("いいえ", "はい");
  }

  function showShape() {
    const earlier = run.items.at(-run.step);
    const symbol = earlier && Math.random() < 0.45 ? earlier : pick(symbols.filter((entry) => entry !== earlier));
    run.items.push(symbol);
    stimulus.textContent = symbol;
    status.textContent = "";
    status.classList.remove("answer-correct", "answer-miss", "sequence-correct", "sequence-miss");
    if (!earlier) {
      count.textContent = `記憶 ${run.items.length} / ${run.step}`;
      run.phase = "remember";
      showReady("覚えた");
      return;
    }
    displayRound();
    rule.textContent = `ステップ ${run.step} · ${run.step}つ前と同じ図形ですか？`;
    run.answer = symbol === earlier;
    showChoices("違う", "同じ");
  }

  function displayRound() {
    count.textContent = run.id === "focus" ? `${run.correct}問連続正解` : `${run.index + 1} / ${run.total} 問`;
    status.textContent = "";
    status.classList.remove("answer-correct", "answer-miss", "sequence-correct", "sequence-miss");
  }

  function showFocus() {
    displayRound();
    const evenRule = run.index % 2 === 0;
    const number = 1 + Math.floor(Math.random() * 9);
    run.answer = evenRule ? number % 2 === 0 : number > 5;
    rule.textContent = evenRule ? "偶数ですか？" : "5より大きいですか？";
    stimulus.textContent = number;
    focusMeter.hidden = false;
    showChoices("いいえ", "はい");
    focusMeter.max = focusSeconds(run.outcomes, run.startPace);
  }

  function tickFocus(now) {
    const remaining = run.deadline - now;
    focusMeter.value = Math.max(0, remaining / 1000);
    if (remaining <= 0) {
      if (run.id === "focus") showFocusMiss("時間切れ");
      else if (run.id === "sequence") completeSequence(false, "時間切れ。次の並びに進みます。");
      else answer(null);
    }
    else frame = requestAnimationFrame(tickFocus);
  }

  function answer(value) {
    if (run?.phase !== "answer" || run.pausedAt !== undefined) return;
    if (performance.now() >= run.deadline) {
      if (run.id === "focus") { showFocusMiss("時間切れ"); return; }
      value = null;
    }
    run.phase = "feedback";
    no.disabled = yes.disabled = true;
    cancelAnimationFrame(frame);
    const correct = value === run.answer;
    run.outcomes.push(correct);
    if (correct) {
      run.correct++;
      sound.play();
    }
    run.index++;
    if (run.id === "focus" && !correct) {
      showFocusMiss(value === null ? "時間切れ" : "判定が違いました");
      return;
    }
    status.textContent = correct ? "正解！" : "ミス";
    status.classList.add(correct ? "answer-correct" : "answer-miss");
    if (!correct) rule.textContent = value === null ? "時間切れ。次の問題へ進みます。"
      : `正解は「${run.answer ? yes.textContent : no.textContent}」でした。`;
    if (run.index === 5) teacher.say("ここまで集中できています。次の一問に意識を向けましょう。");
    later(() => {
      if (run.id === "focus") showFocus();
      else if (run.index === run.total) finish();
      else if (run.id === "shapes") showShape();
      else showMultiple();
    }, Math.max(1000, paceDelayFromStart(run.outcomes, run.id === "focus" ? 760 : 850, run.startPace)));
  }

  function showFocusMiss(reason) {
    cancelAnimationFrame(frame);
    run.phase = "feedback";
    no.disabled = yes.disabled = true;
    status.textContent = "ミス";
    status.classList.add("answer-miss");
    rule.textContent = reason;
    later(() => finish(reason), 1000);
  }

  function showSequence() {
    displayRound();
    focusMeter.hidden = true;
    status.classList.remove("sequence-correct", "sequence-miss");
    sequencePhase.hidden = false;
    sequencePhase.dataset.phase = "watch";
    sequencePhase.textContent = "見て覚える · まだ押さない";
    ready.hidden = true;
    stimulus.hidden = true;
    tileBoard.hidden = false;
    rule.textContent = "光った位置を覚えてください。";
    run.phase = "watch";
    tileBoard.inert = true;
    tileBoard.dataset.phase = "watch";
    run.items = [];
    run.entered = 0;
    const length = 2 + run.step;
    for (let i = 0; i < length; i++) {
      const last = run.items.at(-1);
      run.items.push(pick(tiles.map((_, index) => index).filter((index) => index !== last)));
    }
    tiles.forEach((tile) => { tile.disabled = true; tile.classList.remove("lit", "pressed"); });
    function flash(index) {
      if (index === run.items.length) {
        rule.textContent = `光った順に ${length}か所を押してください。`;
        run.phase = "tap";
        sequencePhase.dataset.phase = "tap";
        sequencePhase.textContent = "あなたの番！ 光った順に押す";
        tileBoard.dataset.phase = "tap";
        tileBoard.inert = false;
        if (run.started === null) run.started = performance.now();
        tiles.forEach((tile) => { tile.disabled = false; });
        startTapTimer(questionSeconds(run.startPace) + run.items.length * .6);
        return;
      }
      const tile = tiles[run.items[index]];
      tile.classList.add("lit");
      status.textContent = `${tile.getAttribute("aria-label")}が光りました。`;
      later(() => {
        tile.classList.remove("lit");
        status.textContent = "";
        later(() => flash(index + 1), paceDelayFromStart(run.outcomes, 160, run.startPace, 90));
      }, paceDelayFromStart(run.outcomes, 400, run.startPace, 230));
    }
    later(() => flash(0), 400);
  }

  function chooseTile(index) {
    if (run?.phase !== "tap" || run.pausedAt !== undefined) return;
    if (performance.now() >= run.deadline) {
      completeSequence(false, "時間切れ。次の並びに進みます。");
      return;
    }
    const pressedTile = tiles[index];
    pressedTile.classList.add("pressed");
    setTimeout(() => pressedTile.classList.remove("pressed"), 220);
    let correct = false;
    if (run.items[run.entered] === index) {
      run.entered++;
      status.textContent = `${run.entered} / ${run.items.length} 入力済み`;
      if (run.entered < run.items.length) return;
      correct = true;
    } else {
      correct = false;
    }
    completeSequence(correct, correct ? "正解！" : "順番が違いました。次は新しい並びです。");
  }

  function completeSequence(correct, message) {
    cancelAnimationFrame(frame);
    if (correct) { run.correct++; sound.play(); }
    status.textContent = message;
    status.classList.add(correct ? "sequence-correct" : "sequence-miss");
    run.phase = "feedback";
    sequencePhase.hidden = true;
    tileBoard.inert = true;
    run.index++;
    run.outcomes.push(correct);
    tiles.forEach((tile) => { tile.disabled = true; });
    later(() => {
      if (run.index === run.total) finish();
      else showSequence();
    }, Math.max(1000, paceDelayFromStart(run.outcomes, 620, run.startPace, 400)));
  }

  function finish(reason = "") {
    cancelTiming();
    run.phase = "done";
    const elapsed = Math.round(performance.now() - run.started);
    const total = run.id === "focus" ? run.correct + 1 : run.total;
    const accuracy = run.correct / total;
    const previous = lastTrainingRun(run.id);
    const endStep = run.startStep ? ((run.startPace === "最速" && accuracy >= .9)
      || (run.startPace === "ゆっくり" && accuracy < .7)
      ? run.startStep : nextSessionStep(accuracy, run.startStep, previous, stepMaximumFor(run.id))) : undefined;
    onComplete({ id: run.id, elapsed, correct: run.correct, total,
      startStep: run.startStep,
      endStep,
      maxStep: run.maxStep,
      startPace: run.startPace, endPace: endStep !== undefined && endStep !== run.startStep
        ? run.startPace : nextSessionPace(accuracy, run.startPace, previous), reason });
  }

  no.addEventListener("click", () => answer(false));
  yes.addEventListener("click", () => answer(true));
  tiles.forEach((tile, index) => tile.addEventListener("click", () => chooseTile(index)));
  ready.addEventListener("click", () => {
    if (!run || run.pausedAt !== undefined) return;
    sound.prepare();
    if (run.id === "sequence") showSequence();
    else if (run.id === "focus") showFocus();
    else showShape();
  });
  return { showMenu, start, pause, resume };
}

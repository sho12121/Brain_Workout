import { nextLevel, trainingNames } from "./training-records.js";

const symbols = ["●", "▲", "■", "◆", "✦", "⬟"];
const pick = (values) => values[Math.floor(Math.random() * values.length)];
const focusLimit = 6000;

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
    if (run.id === "focus" && run.phase === "answer") {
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

  function start(id) {
    cancelTiming();
    sound.prepare();
    const adaptive = id === "shapes" || id === "sequence";
    run = { id, level: adaptive ? nextLevel(id) : undefined, index: 0, correct: 0, started: null, phase: "ready" };
    run.total = id === "sequence" ? 5 : 12;
    run.items = [];
    menu.hidden = true;
    game.hidden = false;
    status.textContent = "";
    count.textContent = "";
    ready.hidden = choices.hidden = tileBoard.hidden = focusMeter.hidden = true;
    stimulus.hidden = false;
    teacher.say("一問ずつ、落ち着いて進めましょう。");
    stimulus.textContent = trainingNames[id];
    if (id === "sequence") {
      rule.textContent = `光った場所を順番にタッチしてください。レベル ${run.level}`;
      showReady("はじめる");
    } else if (id === "shapes") {
      rule.textContent = `${run.level}つ前の図形と同じかを答えます。まず覚えるところから始めましょう。`;
      showShape();
    } else if (id === "focus") {
      rule.textContent = "各問6秒。間違うか時間切れになるまで、2種類の判定を交互に続けます。";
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
    const earlier = run.items.at(-run.level);
    const symbol = earlier && Math.random() < 0.45 ? earlier : pick(symbols.filter((entry) => entry !== earlier));
    run.items.push(symbol);
    stimulus.textContent = symbol;
    status.textContent = "";
    if (!earlier) {
      count.textContent = `記憶 ${run.items.length} / ${run.level}`;
      run.phase = "remember";
      showReady("覚えた");
      return;
    }
    displayRound();
    rule.textContent = `${run.level}つ前と同じ図形ですか？`;
    run.answer = symbol === earlier;
    showChoices("違う", "同じ");
  }

  function displayRound() {
    count.textContent = run.id === "focus" ? `${run.correct}問連続正解` : `${run.index + 1} / ${run.total} 問`;
    status.textContent = "";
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
    run.deadline = performance.now() + focusLimit;
    frame = requestAnimationFrame(tickFocus);
  }

  function tickFocus(now) {
    const remaining = run.deadline - now;
    focusMeter.value = Math.max(0, remaining / 1000);
    if (remaining <= 0) finish("時間切れ");
    else frame = requestAnimationFrame(tickFocus);
  }

  function answer(value) {
    if (run?.phase !== "answer" || run.pausedAt !== undefined) return;
    if (run.id === "focus" && performance.now() >= run.deadline) {
      finish("時間切れ");
      return;
    }
    run.phase = "feedback";
    no.disabled = yes.disabled = true;
    cancelAnimationFrame(frame);
    const correct = value === run.answer;
    if (correct) {
      run.correct++;
      sound.play();
    }
    run.index++;
    if (run.id === "focus" && !correct) {
      finish("判定が違いました");
      return;
    }
    status.textContent = correct ? "正解！" : `正解は「${run.answer ? yes.textContent : no.textContent}」でした。`;
    if (run.index === 5) teacher.say("ここまで集中できています。次の一問に意識を向けましょう。");
    later(() => {
      if (run.id === "focus") showFocus();
      else if (run.index === run.total) finish();
      else if (run.id === "shapes") showShape();
      else showMultiple();
    }, run.id === "focus" ? 170 : 430);
  }

  function showSequence() {
    displayRound();
    ready.hidden = true;
    stimulus.hidden = true;
    tileBoard.hidden = false;
    rule.textContent = "光った位置を覚えてください。";
    run.phase = "watch";
    run.items = [];
    run.entered = 0;
    const length = 2 + run.level + Number(run.index >= 3);
    for (let i = 0; i < length; i++) {
      const last = run.items.at(-1);
      run.items.push(pick(tiles.map((_, index) => index).filter((index) => index !== last)));
    }
    tiles.forEach((tile) => { tile.disabled = true; tile.classList.remove("lit"); });
    function flash(index) {
      if (index === run.items.length) {
        rule.textContent = `光った順に ${length}か所を押してください。`;
        run.phase = "tap";
        if (run.started === null) run.started = performance.now();
        tiles.forEach((tile) => { tile.disabled = false; });
        return;
      }
      const tile = tiles[run.items[index]];
      tile.classList.add("lit");
      status.textContent = `${tile.getAttribute("aria-label")}が光りました。`;
      later(() => {
        tile.classList.remove("lit");
        status.textContent = "";
        later(() => flash(index + 1), 160);
      }, 400);
    }
    later(() => flash(0), 400);
  }

  function chooseTile(index) {
    if (run?.phase !== "tap" || run.pausedAt !== undefined) return;
    if (run.items[run.entered] === index) {
      run.entered++;
      status.textContent = `${run.entered} / ${run.items.length} 入力済み`;
      if (run.entered < run.items.length) return;
      run.correct++;
      sound.play();
      status.textContent = "正解！";
    } else {
      status.textContent = "順番が違いました。次は新しい並びです。";
    }
    run.phase = "feedback";
    run.index++;
    tiles.forEach((tile) => { tile.disabled = true; });
    later(() => {
      if (run.index === run.total) finish();
      else showSequence();
    }, 620);
  }

  function finish(reason = "") {
    cancelTiming();
    run.phase = "done";
    const elapsed = Math.round(performance.now() - run.started);
    const total = run.id === "focus" ? run.correct + 1 : run.total;
    const accuracy = run.correct / total;
    const followingLevel = run.level && Math.max(1, Math.min(4, run.level
      + (accuracy >= 0.84 ? 1 : accuracy <= 0.5 ? -1 : 0)));
    onComplete({ id: run.id, elapsed, correct: run.correct, total, level: run.level, nextLevel: followingLevel, reason });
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

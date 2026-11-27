const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("ja", { granularity: "grapheme" }) : null;
const speech = window.speechSynthesis;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const characterPause = 92;

function japaneseVoice() {
  const voices = speech?.getVoices().filter((voice) => /^ja(?:-|$)/i.test(voice.lang)) || [];
  return voices.find((voice) => voice.localService && /ichiro|keita|otoya|takumi|kenji|daichi/i.test(voice.name))
    || voices.find((voice) => voice.localService) || voices.find((voice) => voice.default) || voices[0];
}

export function createTeacherDialogue(panel, isVoiceEnabled) {
  panel.append(document.getElementById("teacher-template").content.cloneNode(true));
  panel.dataset.mouth = "closed";
  const dialogue = panel.querySelector("[data-dialogue-text]");
  const lineContainer = dialogue.parentElement;
  const announcement = panel.querySelector("[data-dialogue-announcement]");
  const replay = panel.querySelector("[data-dialogue-replay]");
  let message = "";
  let line;

  function finish(current) {
    if (line !== current) return;
    line = undefined;
    clearTimeout(current.typingTimer);
    clearInterval(current.mouthTimer);
    clearTimeout(current.voiceTimer);
    panel.dataset.mouth = "closed";
    dialogue.textContent = message;
  }

  function stop() {
    if (!line) return;
    const hadVoice = Boolean(line.utterance);
    finish(line);
    if (hadVoice) speech.cancel();
  }

  function mute() {
    if (!line?.utterance) return;
    const current = line;
    current.utterance = undefined;
    clearTimeout(current.voiceTimer);
    speech.cancel();
    if (current.index === current.characters.length) finish(current);
  }

  function readAloud(current) {
    if (!isVoiceEnabled() || typeof window.SpeechSynthesisUtterance !== "function") return;
    const voice = japaneseVoice();
    if (!voice) return;
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = "ja-JP";
    utterance.voice = voice;
    utterance.rate = 0.94;
    current.utterance = utterance;

    function end() {
      if (line !== current || current.utterance !== utterance) return;
      current.utterance = undefined;
      clearTimeout(current.voiceTimer);
      if (current.index === current.characters.length) finish(current);
    }

    utterance.onend = utterance.onerror = end;
    try {
      speech.speak(utterance);
      if (current.utterance === utterance) current.voiceTimer = setTimeout(mute, 15000);
    } catch {
      end();
    }
  }

  function say(text, { speak = true } = {}) {
    stop();
    message = text;
    replay.disabled = !message;
    announcement.textContent = message;
    dialogue.textContent = "";
    if (!message) return;
    const characters = segmenter ? Array.from(segmenter.segment(message), (part) => part.segment) : Array.from(message);
    const current = { characters, index: 0, quietUntil: 0 };
    line = current;
    if (speak) readAloud(current);

    function typeNext() {
      if (line !== current) return;
      const character = characters[current.index++];
      dialogue.append(character);
      lineContainer.scrollTop = lineContainer.scrollHeight;
      const pause = /[。！？]/.test(character) ? 250 : /[、，]/.test(character) ? 155 : characterPause;
      if (pause > characterPause) {
        panel.dataset.mouth = "closed";
        current.quietUntil = performance.now() + pause;
      }
      if (current.index === characters.length) {
        if (!current.utterance) finish(current);
        return;
      }
      current.typingTimer = setTimeout(typeNext, pause);
    }

    if (reducedMotion.matches) {
      current.index = characters.length;
      dialogue.textContent = message;
      if (!current.utterance) finish(current);
      return;
    }
    panel.dataset.mouth = "open";
    current.mouthTimer = setInterval(() => {
      if (performance.now() < current.quietUntil) return;
      panel.dataset.mouth = panel.dataset.mouth === "open" ? "closed" : "open";
    }, 105);
    typeNext();
  }

  replay.addEventListener("click", () => say(message));
  return { say, stop, mute };
}

const audioFile = new URL("./audio/quiz-ding-dong05-1.mp3", import.meta.url);
const encodedSound = fetch(audioFile).then((response) => response.ok ? response.arrayBuffer() : null)
  .catch(() => null);

let context;
let decoding;
let sound;
let playing;

export function prepareCorrectSound() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  try {
    context ??= new AudioContext();
    if (context.state !== "running") context.resume().catch(() => {});
    decoding ??= encodedSound
      .then((bytes) => bytes ? context.decodeAudioData(bytes) : null)
      .then((buffer) => { sound = buffer; })
      .catch(() => {});
  } catch {
    // Audio is optional on devices where the playback context cannot be opened.
  }
}

export function stopCorrectSound() {
  if (!playing) return;
  const now = context.currentTime;
  playing.volume.gain.setTargetAtTime(0, now, 0.004);
  playing.source.stop(now + 0.02);
  playing = undefined;
}

export function playCorrectSound() {
  if (!sound || context.state !== "running") return;
  stopCorrectSound();
  const now = context.currentTime;
  const source = context.createBufferSource();
  const volume = context.createGain();
  source.buffer = sound;
  source.connect(volume).connect(context.destination);
  volume.gain.setValueAtTime(0.6, now);
  volume.gain.setValueAtTime(0.6, now + 0.9);
  volume.gain.linearRampToValueAtTime(0, now + 1.25);
  source.addEventListener("ended", () => {
    if (playing?.source === source) playing = undefined;
  }, { once: true });
  source.start(now, 0.075, 1.25);
  playing = { source, volume };
}

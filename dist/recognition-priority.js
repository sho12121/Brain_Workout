const storageKey = "noutore.recognition-priority.v1";
let fallback = {};
let useFallback = false;

export function pendingRecognitionTargets() {
  if (useFallback) return { ...fallback };
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
  } catch {
    stored = fallback;
  }
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  return Object.fromEntries(Object.entries(stored).filter(([label, count]) =>
    /^(0|[1-9][0-9]?)$/.test(label) && Number.isInteger(count) && count > 0)
    .map(([label, count]) => [label, Math.min(5, count)]));
}

function writeTargets(targets) {
  fallback = targets;
  try {
    localStorage.setItem(storageKey, JSON.stringify(targets));
  } catch {
    useFallback = true;
  }
}

export function recordRecognitionMiss(answer) {
  if (!Number.isInteger(answer) || answer < 0 || answer > 99) return;
  const targets = pendingRecognitionTargets();
  targets[answer] = Math.min(5, (targets[answer] || 0) + 1);
  writeTargets(targets);
}

export function resolveRecognitionMiss(answer) {
  const targets = pendingRecognitionTargets();
  if (!targets[answer]) return;
  if (targets[answer] === 1) delete targets[answer];
  else targets[answer]--;
  writeTargets(targets);
}

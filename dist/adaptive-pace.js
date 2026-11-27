// Recent answers adjust response timing; the full session decides the next setting.
export const paceNames = ["ゆっくり", "ふつう", "速", "かなり速", "最速"];
export function recentAccuracy(outcomes, count = 5) {
  const recent = outcomes.slice(-count);
  return recent.length ? recent.filter(Boolean).length / recent.length : 0;
}

export function paceDelay(outcomes, base, minimum = 100) {
  if (outcomes.length < 4) return base;
  const accuracy = recentAccuracy(outcomes);
  const factor = accuracy >= 0.8 ? 0.75 : accuracy <= 0.4 ? 1.15 : 1;
  return Math.max(minimum, Math.round(base * factor));
}

export function nextSessionStep(accuracy, current, maximum = 8) {
  if (accuracy >= 0.9) return Math.min(maximum, current + 1);
  if (accuracy < 0.7) return Math.max(1, current - 1);
  return current;
}

export function nextSessionPace(accuracy, current) {
  const index = Math.max(0, paceNames.indexOf(current));
  if (accuracy >= 0.9) return paceNames[Math.min(paceNames.length - 1, index + 1)];
  if (accuracy < 0.7) return paceNames[Math.max(0, index - 1)];
  return paceNames[index];
}

export function focusSeconds(outcomes, initialPace = "ふつう") {
  const base = [7, 6, 5, 4.5, 4][Math.max(0, paceNames.indexOf(initialPace))];
  if (outcomes.length < 4) return base;
  return recentAccuracy(outcomes) >= 0.8 ? Math.max(4, base - 1) : base;
}

export function paceFactor(name) {
  return [1.15, 1, 0.75, 0.62, 0.52][Math.max(0, paceNames.indexOf(name))];
}

export function paceDelayFromStart(outcomes, base, name, minimum = 100) {
  const recentFactor = outcomes.length < 4 ? 1 : recentAccuracy(outcomes) >= 0.8 ? 0.9
    : recentAccuracy(outcomes) <= 0.4 ? 1.1 : 1;
  return Math.max(minimum, Math.round(base * paceFactor(name) * recentFactor));
}

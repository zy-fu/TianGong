export function readingStats(items) {
  const list = Array.isArray(items) ? items : [];
  let total = 0;
  let finished = 0;
  let minutes = 0;

  for (const item of list) {
    const valid =
      item !== null &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      typeof item.title === 'string' &&
      item.title.length > 0;

    if (!valid) {
      continue;
    }

    total += 1;

    if (item.done === true) {
      finished += 1;
      continue;
    }

    if (Number.isSafeInteger(item.minutes) && item.minutes >= 0) {
      minutes += item.minutes;
    }
  }

  return { total, finished, remaining: total - finished, minutes };
}
export const imagePreference = { minimum:3, maximum:30, initial:.5, limit:.85 };
export const videoPreference = { minimum:5, weight:.75 };

export function engagementWeight(kind, seconds) {
  if (!Number.isFinite(seconds)) return 0;
  if (kind === 'video') return seconds > videoPreference.minimum ? videoPreference.weight : 0;
  if (kind !== 'image' || seconds <= imagePreference.minimum) return 0;
  const { minimum, maximum, initial, limit } = imagePreference;
  return initial + (limit - initial) *
    Math.log(Math.min(seconds, maximum) / minimum) / Math.log(maximum / minimum);
}

export function trackMediaEngagement(kind, report) {
  let previous;
  let seconds = 0;
  let reported = 0;
  const video = kind === 'video';

  return function sample({ now, position, rate = 1, active, flush = false }) {
    if (video ? reported > 0 : reported >= imagePreference.maximum) return;
    if (previous) {
      const elapsed = Math.max(0, (now - previous.now) / 1000);
      if (video) {
        const played = (position - previous.position) / previous.rate;
        if (played > 0 && played <= elapsed + .35) seconds += Math.min(played, elapsed);
      } else {
        seconds = Math.min(imagePreference.maximum, seconds + elapsed);
      }
    }
    previous = active && (!video || rate > 0) ? { now, position, rate } : undefined;
    if (engagementWeight(kind, seconds) > 0 &&
        (!reported || seconds - reported >= 5 || (flush && seconds > reported) || seconds >= imagePreference.maximum)) {
      reported = seconds;
      report({ kind, seconds });
    }
  };
}

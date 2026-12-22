// Local date, not UTC, so a stamp made late in the evening never shows tomorrow's date.
export function formatDate(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// "Edited today, 14:32", "Edited yesterday, 09:10", "Edited 12 Dec" (en-GB, 24 hour, local time).
// Built by hand rather than with Intl so every browser and locale shows exactly the same words.
export function formatEdited(at: number, now: number = Date.now()): string {
  const d = new Date(at);
  const n = new Date(now);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const today = dayStart(n);
  const day = dayStart(d);
  // A later day (the clock was set back since) reads as today rather than a date in the future.
  if (day >= today) return `Edited today, ${time}`;
  // By calendar day; one day back, so daylight-saving changes do not matter.
  const yesterday = dayStart(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1));
  if (day === yesterday) return `Edited yesterday, ${time}`;
  const year = d.getFullYear() === n.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `Edited ${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
}

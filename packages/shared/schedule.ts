// Almaty is UTC+5 throughout this term. Keep the cron minute in apps/api/wrangler.jsonc aligned.
export const schedule = {
  term: "spring-2027",
  registrarId: 826,
  peakStart: Date.parse("2026-12-15T00:00:00+05:00"),
  peakEnd: Date.parse("2026-12-25T00:00:00+05:00"),
  registrationClose: Date.parse("2027-01-22T17:30:00+05:00"),
  // Breaks and holidays without classes, from the academic calendar.
  breaks: [
    ["2027-03-01", "2027-03-08"],
    ["2027-03-15", "2027-03-15"],
    ["2027-03-21", "2027-03-24"],
  ],
};

export function noClasses(term: string, date: string) {
  return term === schedule.term && schedule.breaks.some(([from, to]) => from <= date && date <= to);
}

const hour = 3_600_000;
const minute = 60_000;

export function latestSlot(now: number) {
  return now - ((now - 37 * minute) % hour);
}

export function scheduled(slot: number) {
  if (slot >= schedule.peakStart && slot < schedule.peakEnd) {
    return true;
  }
  const localHour = (new Date(slot).getUTCHours() + 5) % 24;
  return slot >= schedule.registrationClose ? localHour === 6 : localHour % 6 === 0;
}

export function verificationDelayed(term: string, last: string, now: number) {
  const verified = Date.parse(last);
  if (term !== schedule.term || !Number.isFinite(verified)) {
    return false;
  }
  // Count actual slots across cadence changes, allowing each run 15 minutes.
  let missed = 0;
  for (let slot = latestSlot(now - 15 * minute); slot > verified; slot -= hour) {
    if (scheduled(slot) && ++missed === 3) {
      return true;
    }
  }
  return false;
}

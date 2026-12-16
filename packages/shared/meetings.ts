export type Meeting = {
  day: string;
  start: string | null;
  end: string | null;
  a: number | null;
  b: number | null;
  online: boolean;
  faculty: string;
  room: string;
  capacity: number | null;
  enrolled: number | null;
};

export const days = "MTWRFSU";

export function first(m: Meeting, start = m.start, end = m.end) {
  if (!start || !end || !m.day) {
    return null;
  }
  const date = new Date(start);
  date.setUTCDate(date.getUTCDate() + ((days.indexOf(m.day) + 8 - date.getUTCDay()) % 7));
  const iso = date.toISOString().slice(0, 10);
  return iso <= end ? iso : null;
}
export function overlap(x: Meeting, y: Meeting) {
  if (
    !x.day ||
    x.day !== y.day ||
    x.a === null ||
    y.a === null ||
    x.b === null ||
    y.b === null ||
    !x.start ||
    !y.start ||
    !x.end ||
    !y.end
  ) {
    return false;
  }
  return (
    x.a < y.b &&
    y.a < x.b &&
    !!first(x, x.start > y.start ? x.start : y.start, x.end < y.end ? x.end : y.end)
  );
}

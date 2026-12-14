import { days, layout, overlap } from "@sabaq/shared";
import type { Slot } from "@sabaq/shared";
import { clock, dayName, weekdays } from "./export";
export function Week({
  items,
  title,
  open,
  print = false,
}: {
  items: Array<Slot>;
  title: string;
  open?: (m: Slot) => void;
  print?: boolean;
}) {
  const timed = items.filter((m) => m.day && m.a !== null && m.b !== null);
  const start = Math.floor(Math.min(480, ...timed.map((m) => m.a!)) / 60);
  const end = Math.ceil(Math.max(1140, ...timed.map((m) => m.b!)) / 60);
  const cols = Math.max(5, ...timed.map((m) => days.indexOf(m.day) + 1));
  const clashes = timed.flatMap((x, i) =>
    timed
      .slice(i + 1)
      .filter((y) => overlap(x, y))
      .map((y) => ({ x, y })),
  );
  return (
    <section className={print ? "paper" : "week"}>
      <div className="weekTitle">
        <strong>{title}</strong>
        <small>Asia/Almaty</small>
      </div>
      {clashes.map(({ x, y }, i) => (
        <div className="warning" key={i}>
          {x.preview || y.preview ? "Preview conflict" : "Conflict"}: {x.label} and {y.label},{" "}
          {dayName(x)} {clock(Math.max(x.a!, y.a!))} to {clock(Math.min(x.b!, y.b!))}
        </div>
      ))}
      <div
        className="gridweek"
        style={{ gridTemplateColumns: "60px repeat(" + cols + ",minmax(0,1fr))" }}
      >
        <div className="hours">
          <div className="weekday">Time</div>
          {Array.from({ length: end - start }, (_, i) => (
            <div key={i}>{clock((i + start) * 60)}</div>
          ))}
        </div>
        {weekdays.slice(0, cols).map((day) => (
          <div key={day}>
            <div className="weekday">{day}</div>
            <div className="lines">
              {layout(timed.filter((m) => dayName(m) === day)).map(({ m, lane, count }, j) => {
                const conflict = clashes.some((p) => p.x === m || p.y === m);
                return (
                  <button
                    type="button"
                    key={j}
                    className={"event " + (m.preview ? "preview " : "") + (conflict ? "clash" : "")}
                    title={m.label + " " + m.room + " " + m.faculty}
                    onClick={() => open?.(m)}
                    style={{
                      top: "calc(var(--hour) * " + (m.a! / 60 - start) + ")",
                      height: "calc(var(--hour) * " + (m.b! - m.a!) / 60 + " - 2px)",
                      left: (100 * lane) / count + "%",
                      width: 100 / count + "%",
                      background: "hsl(" + m.color + " 75% 94%)",
                      color: "hsl(" + m.color + " 65% 25%)",
                    }}
                  >
                    <b>
                      {conflict ? "! " : ""}
                      {m.label}
                    </b>
                    <br />
                    {clock(m.a!)} to {clock(m.b!)}
                    <br />
                    {m.room.split(" - cap:")[0] || "Room unknown"}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {items
        .filter((m) => !timed.includes(m))
        .map((m, i) => (
          <p key={i}>
            {m.label}: {m.online ? "Online/Distant" : "Unknown time or day"}, no scheduled time
          </p>
        ))}
    </section>
  );
}

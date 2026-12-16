export function EventBody({
  label,
  seats,
  instructor,
  place,
  conflict,
}: {
  label: string;
  seats: React.ReactNode;
  instructor: string;
  place: string;
  conflict: boolean;
}) {
  return (
    <>
      <span className="event-heading">
        <b className="truncate">
          {conflict && <span>!&nbsp;</span>}
          {label}
        </b>
        <span className="event-seats shrink-0 font-medium tabular-nums">{seats}</span>
      </span>
      <span className="block truncate">{instructor}</span>
      <span className="block truncate">{place}</span>
    </>
  );
}

export function Seats({ children }: { children: string }) {
  return (
    <>
      <span className="sr-only">Enrolled / seats </span>
      {children}
    </>
  );
}

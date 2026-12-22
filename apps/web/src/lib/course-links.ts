import type { Course } from "@sabaq/shared";
import { courseCodes } from "./course-directory";

// Primary IDs missing from the NuSpace catalog on 2026-12-22, through Spring 2027.
const missingFromNuSpace = new Set(
  `ANT389 ANT398 ANT410 BBA313 BBA314 BBA497 BIOL398 CHEM189A CHEM441 CSCI321 CSCI395
   CSCI398 CSCI421 CSCI431 CSCI491 CSCI493 ECON339 ECON399 ECON455 GEOL412
   HST400 KAZ001 KAZ304 LING231 LING346 LING371 LING479 MAE353 MAE459 MATH492
   MINE409 NUSM304 NUSM305 NUSM306 NUSM410 NUSM411A NUSM411B NUSM412 NUSM413
   NUSM414 NUSM415 NUSM416 NUSM417 PETE421 PHIL213 PHIL370 PHIL398 PHYS474
   PLS496 RFL305 RFL312 RFL356 RFL403 ROBT405 SCAI101 SOC180 SOC330 SSH301
   SSH398 WCS304 WCS305 WCS393 WCS394 WLL237`.split(/\s+/),
);

// SeatWatch starts in Spring 2025. A few scheduled courses are missing from its term indexes.
const missingFromSeatWatch = new Map([
  ["spring-2025", ["PLS496", "GEOL308", "NUSM411B", "WLL469", "FRE101"]],
  ["spring-2026", ["RFL403"]],
  ["summer-2026", ["PHIL210"]],
  ["fall-2026", ["RFL303", "RFL156", "RFL213", "RFL211"]],
]);

export function courseLinks(
  term: string,
  course: Pick<Course, "code"> & { sections?: Course["sections"] },
) {
  const links = [];
  // NuSpace uses the first alias. SeatWatch joins all aliases into one slug.
  const codes = courseCodes(course.code).map((code) => code.trim().replaceAll(/\s+/g, " "));
  const id = codes[0].replaceAll(" ", "").toUpperCase();
  const year = Number(term.split("-")[1]);
  const checked = year < 2027 || term === "spring-2027";
  if (!checked || !missingFromNuSpace.has(id)) {
    const query = new URLSearchParams({ course: codes[0] });
    links.push({
      label: "Grade statistics",
      site: "NuSpace",
      href: `https://courses.nuspace.kz/stats?${query}`,
    });
  }
  // SeatWatch omits courses with no positive-capacity sections from its index.
  if (
    year >= 2025 &&
    !missingFromSeatWatch.get(term)?.includes(id) &&
    course.sections?.some((s) => s.meetings.some((m) => (m.capacity ?? 0) > 0))
  ) {
    const slug = codes.join("").replaceAll("/", "").toLowerCase().replaceAll(" ", "-");
    links.push({
      label: "Enrollment history",
      site: "SeatWatch",
      href: `https://seatwatch.fyi/courses/${encodeURIComponent(term)}/${encodeURIComponent(slug)}/`,
    });
  }
  return links;
}

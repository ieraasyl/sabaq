import type { Course } from "@sabaq/shared";

// Spring 2027 primary IDs absent from the NuSpace catalog on 2026-12-19.
// Keep this term-specific so new terms don't inherit missing links.
const missingFromNuSpace = new Set(
  `ANT410 BBA313 BBA314 CSCI395 CSCI421 CSCI431 CSCI491 CSCI493 ECON339 HST400
   KAZ304 LING231 LING371 MAE459 MINE409 NUSM304 NUSM305 NUSM306 NUSM411B
   NUSM415 NUSM416 NUSM417 PHIL213 PHIL370 PHIL398 PHYS474 ROBT405 SCAI101 SSH301`.split(/\s+/),
);

export function courseLinks(term: string, course: Course) {
  const links = [];
  // NuSpace uses the first alias. SeatWatch joins all aliases into one slug.
  const codes = course.code.split("/").map((code) => code.trim().replaceAll(/\s+/g, " "));
  if (term !== "spring-2027" || !missingFromNuSpace.has(course.id)) {
    const query = new URLSearchParams({ course: codes[0] });
    links.push({
      label: "Grade statistics",
      site: "NuSpace",
      href: `https://courses.nuspace.kz/stats?${query}`,
    });
  }
  // SeatWatch omits courses with no positive-capacity sections from its index.
  if (course.sections.some((s) => s.meetings.some((m) => (m.capacity ?? 0) > 0))) {
    const slug = codes.join("").toLowerCase().replaceAll(" ", "-");
    links.push({
      label: "Enrollment history",
      site: "SeatWatch",
      href: `https://seatwatch.fyi/courses/${encodeURIComponent(term)}/${encodeURIComponent(slug)}/`,
    });
  }
  return links;
}

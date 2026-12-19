import fc from "fast-check";
import { expect, test } from "vite-plus/test";
import { matchPriority, schools } from "./priorities.ts";
import type { Profile } from "./priorities.ts";

const student = (
  school: string,
  program: string,
  year: number,
  pending: boolean | null = false,
): Profile => ({ school, program, year, pending });
const label = (cells: Array<string>, ...args: Parameters<typeof student>) =>
  matchPriority(cells, student(...args)).label;

const everyone = "GSB, SCAI, SSH, SoE, SoM";
const permission = "Instructor's Permission Required. Registration through Add Course form only!";
const profiles = Object.entries(schools).flatMap(([school, programs]) =>
  programs.flatMap((program) =>
    [1, 2, 3, 4, 5, 6, 7].flatMap((year) =>
      [true, false, null].map((pending) => student(school, program, year, pending)),
    ),
  ),
);

// Every group in the Spring 2027 report.
const vocabulary = [
  "1 year UG GSB",
  "1 year UG GSB Business Administration (UG)",
  "1 year UG GSB Economics",
  "1 year UG SCAI",
  "1 year UG SCAI Computer Science",
  "1 year UG SCAI Robotics Engineering",
  "1 year UG SOM",
  "1 year UG SOM A Six-Year Medical Program",
  "1 year UG SOM Biological Sciences",
  "1 year UG SOM Nursing",
  "1 year UG SSH",
  "1 year UG SSH Linguistics and World Literature",
  "1 year UG SSH Physics",
  "1 year UG SSH Political Sciences and International Relations",
  "1 year UG SSH Sociology",
  "1 year UG SSH Undeclared",
  "1 year UG SoE",
  "1 year UG SoE Chemical and Materials Engineering",
  "1 year UG SoE Civil and Environmental Engineering",
  "1 year UG SoE Electrical and Computer Engineering",
  "1 year UG SoE Geology",
  "1 year UG SoE Mechanical and Aerospace Engineering",
  "1 year UG SoE Mining Engineering",
  "1 year UG SoE Petroleum Engineering",
  "2 year UG GSB",
  "2 year UG GSB Business Administration (UG)",
  "2 year UG GSB Economics",
  "2 year UG SCAI",
  "2 year UG SOM",
  "2 year UG SOM A Six-Year Medical Program",
  "2 year UG SOM Biological Sciences",
  "2 year UG SOM Nursing",
  "2 year UG SSH",
  "2 year UG SSH Linguistics and World Literature",
  "2 year UG SSH Political Sciences and International Relations",
  "2 year UG SSH Sociology",
  "2 year UG SoE",
  "2 year UG SoE Chemical and Materials Engineering",
  "2 year UG SoE Civil and Environmental Engineering",
  "2 year UG SoE Electrical and Computer Engineering",
  "2 year UG SoE Geology",
  "2 year UG SoE Mechanical and Aerospace Engineering",
  "2 year UG SoE Mining Engineering",
  "2 year UG SoE Petroleum Engineering",
  "3 year UG GSB",
  "3 year UG GSB Business Administration (UG)",
  "3 year UG GSB Economics",
  "3 year UG SCAI",
  "3 year UG SCAI Computer Science",
  "3 year UG SCAI Robotics Engineering",
  "3 year UG SOM",
  "3 year UG SOM Biological Sciences",
  "3 year UG SOM Medical Sciences",
  "3 year UG SSH",
  "3 year UG SSH Anthropology",
  "3 year UG SSH Linguistics and World Literature",
  "3 year UG SSH Political Sciences and International Relations",
  "3 year UG SSH Sociology",
  "3 year UG SoE",
  "3 year UG SoE Chemical and Materials Engineering",
  "3 year UG SoE Civil and Environmental Engineering",
  "3 year UG SoE Electrical and Computer Engineering",
  "3 year UG SoE Geology",
  "3 year UG SoE Mechanical and Aerospace Engineering",
  "3 year UG SoE Mining Engineering",
  "3 year UG SoE Petroleum Engineering",
  "4 year UG GSB",
  "4 year UG GSB Business Administration (UG)",
  "4 year UG GSB Economics",
  "4 year UG SCAI",
  "4 year UG SCAI (ND-CC) Robotics Engineering",
  "4 year UG SCAI (pending graduation) (ND-CC) Robotics Engineering",
  "4 year UG SCAI (pending graduation) Computer Science",
  "4 year UG SCAI (pending graduation) Mathematics",
  "4 year UG SCAI (pending graduation) Robotics Engineering",
  "4 year UG SCAI Computer Science",
  "4 year UG SCAI Mathematics",
  "4 year UG SCAI Robotics Engineering",
  "4 year UG SOM",
  "4 year UG SOM Biological Sciences",
  "4 year UG SOM Medical Sciences",
  "4 year UG SOM Nursing",
  "4 year UG SSH",
  "4 year UG SSH (pending graduation)",
  "4 year UG SSH Anthropology",
  "4 year UG SSH Political Sciences and International Relations",
  "4 year UG SSH Sociology",
  "4 year UG SoE",
  "4 year UG SoE (pending graduation)",
  "4 year UG SoE Chemical and Materials Engineering",
  "4 year UG SoE Civil and Environmental Engineering",
  "4 year UG SoE Electrical and Computer Engineering",
  "4 year UG SoE Geology",
  "4 year UG SoE Mechanical and Aerospace Engineering",
  "4 year UG SoE Mining Engineering",
  "4 year UG SoE Petroleum Engineering",
  "5 year UG GSB (pending graduation)",
  "5 year UG GSB (pending graduation) Economics",
  "5 year UG SCAI (ND-CC) Robotics Engineering",
  "5 year UG SCAI (pending graduation)",
  "5 year UG SCAI (pending graduation) (ND-CC) Robotics Engineering",
  "5 year UG SCAI (pending graduation) Computer Science",
  "5 year UG SCAI (pending graduation) Robotics Engineering",
  "5 year UG SCAI Computer Science",
  "5 year UG SCAI Robotics Engineering",
  "5 year UG SOM (pending graduation)",
  "5 year UG SOM (pending graduation) Biological Sciences",
  "5 year UG SSH (pending graduation)",
  "5 year UG SSH Anthropology (pending graduation)",
  "5 year UG SSH Sociology (pending graduation)",
  "5 year UG SoE (pending graduation)",
  "5 year UG SoE (pending graduation) Chemical and Materials Engineering",
  "5 year UG SoE (pending graduation) Civil and Environmental Engineering",
  "5 year UG SoE (pending graduation) Electrical and Computer Engineering",
  "5 year UG SoE (pending graduation) Mechanical and Aerospace Engineering",
  "5 year UG SoE (pending graduation) Petroleum Engineering",
  "6 year UG GSB (pending graduation)",
  "6 year UG GSB (pending graduation) Economics",
  "6 year UG SCAI (pending graduation)",
  "6 year UG SCAI (pending graduation) Computer Science",
  "6 year UG SCAI Computer Science",
  "6 year UG SOM (pending graduation)",
  "6 year UG SSH (pending graduation)",
  "6 year UG SoE (pending graduation)",
  "6 year UG SoE (pending graduation) Chemical and Materials Engineering",
  "6 year UG SoE (pending graduation) Electrical and Computer Engineering",
  "6 year UG SoE (pending graduation) Mechanical and Aerospace Engineering",
  "7 year UG SoE (pending graduation) Electrical and Computer Engineering",
  "Anthropology",
  "Biological Sciences",
  "Business Administration (UG)",
  "Chemistry",
  "Computer Science",
  "Economics",
  "Electrical Engineering",
  "Electrical and Computer Engineering",
  "GSB",
  "Geology",
  "History",
  "Linguistics and World Literature",
  "Mathematics",
  "Mining Engineering",
  "Nursing",
  "Petroleum Engineering",
  "Physics",
  "Political Science and International Relations",
  "Robotics Engineering",
  "SCAI",
  "SSH",
  "SoE",
  "SoM",
  "Sociology",
  "Undeclared SCAI",
  "Undeclared SSH",
  "Undeclared SoE",
  "Undeclared SoM",
];

test.each(vocabulary)("recognizes the source group %s", (group) => {
  const results = profiles.map((profile) => matchPriority([group, "", "", ""], profile));
  expect(results.some((result) => /not a recognized/.test(result.explanation))).toBe(false);
  const expected = group.includes("ND-CC") ? "No matching group" : "P1";
  expect(results.map((result) => result.label)).toContain(expected);
});

test("uses the first matching tier and quotes its groups", () => {
  const cells = ["Mathematics, Physics", everyone, "", ""];
  expect(matchPriority(cells, student("SCAI", "Mathematics", 2))).toEqual({
    label: "P1",
    explanation: 'Matched "Mathematics".',
    matchedGroups: ["Mathematics"],
  });
  expect(matchPriority(cells, student("SSH", "History", 2))).toEqual({
    label: "P2",
    explanation: 'Matched "SSH".',
    matchedGroups: ["SSH"],
  });
  expect(label(["History", "Physics", "SoE", "SoM"], "SoM", "Nursing", 1)).toBe("P4");
});

test("keeps the tier number when the report skips a column", () => {
  const cells = ["SoE", "", "Business Administration (UG), SCAI, SoM", ""];
  expect(label(cells, "SCAI", "Computer Science", 1)).toBe("P3");
  expect(label(cells, "GSB", "Business Administration", 1)).toBe("P3");
  expect(label(cells, "GSB", "Economics", 1)).toBe("No matching group");
});

test("reports permission, blank and unmatched rules", () => {
  expect(label([permission, "", "", ""], "SSH", "Physics", 3)).toBe("Permission required");
  expect(label(["", " ", "", ""], "SSH", "Physics", 3)).toBe("Open to all");
  expect(label(["Chemistry", "", "", ""], "SSH", "Physics", 3)).toBe("No matching group");
  expect(label([permission, "SSH", "", ""], "SSH", "Physics", 3)).toBe("Needs review");
  expect(label([`SSH, ${permission}`, "", "", ""], "SSH", "Physics", 3)).toBe("Needs review");
});

test("respects cohort years and school spelling", () => {
  const cells = ["1 year UG SOM Biological Sciences, Undeclared SoM", "2 year UG SOM", "", ""];
  expect(label(cells, "SoM", "Biological Sciences", 1)).toBe("P1");
  expect(label(cells, "SoM", "Biological Sciences", 2)).toBe("P2");
  expect(label(cells, "SoM", "Biological Sciences", 3)).toBe("No matching group");
  expect(label(cells, "SoM", "Undeclared", 3)).toBe("P1");
  expect(label(cells, "SSH", "Undeclared", 1)).toBe("No matching group");
});

test("treats both political science spellings as one program", () => {
  const cells = [
    "3 year UG SSH Political Sciences and International Relations",
    "Political Science and International Relations",
    "SSH",
    "",
  ];
  const program = "Political Science and International Relations";
  expect(label(cells, "SSH", program, 3)).toBe("P1");
  expect(label(cells, "SSH", program, 2)).toBe("P2");
});

test("accepts program names with the undergraduate suffix", () => {
  const cells = ["1 year UG GSB Business Administration (UG)", "", "", ""];
  expect(label(cells, "GSB", "Business Administration", 1)).toBe("P1");
  expect(label(cells, "GSB", "Business Administration (UG)", 1)).toBe("P1");
});

test.each([
  ["GSB", "Economics", "Business Administration"],
  ["SSH", "Sociology", "Anthropology"],
])("a %s cohort includes %s", (school, program, other) => {
  const broad = `2 year UG ${school}`;
  const result = matchPriority([broad, everyone, "", ""], student(school, program, 2));
  expect(result.label).toBe("P1");
  expect(label([broad, everyone, "", ""], school, other, 2)).toBe("P1");
  expect(label([`${broad}, ${broad} ${program}`, everyone, "", ""], school, program, 2)).toBe("P1");
  expect(label([school, "", "", ""], school, program, 2)).toBe("P1");
  expect(label([program, broad, "", ""], school, program, 2)).toBe("P1");
});

test("matches pending groups only for pending students", () => {
  const cells = ["5 year UG SSH (pending graduation)", "SSH", "", ""];
  expect(label(cells, "SSH", "Physics", 5, true)).toBe("P1");
  expect(label(cells, "SSH", "Physics", 5, false)).toBe("P2");
  expect(label(cells, "SSH", "Physics", 5, null)).toBe("Needs review");
});

test("does not assume a plain cohort includes pending students", () => {
  const cells = ["4 year UG SSH", "SSH", "", ""];
  expect(label(cells, "SSH", "Physics", 4, false)).toBe("P1");
  expect(label(cells, "SSH", "Physics", 4, true)).toBe("Needs review");
  expect(label(cells, "SSH", "Physics", 4, null)).toBe("Needs review");
  const both = ["4 year UG SSH, 4 year UG SSH (pending graduation)", "SSH", "", ""];
  for (const pending of [true, false, null]) {
    expect(label(both, "SSH", "Physics", 4, pending)).toBe("P1");
  }
});

test("ignores pending graduation before year 4 unless a group mentions it", () => {
  expect(label(["1 year UG GSB", "", "", ""], "GSB", "Business Administration", 1, true)).toBe(
    "P1",
  );
  expect(label(["3 year UG SSH", "SSH", "", ""], "SSH", "Physics", 3, null)).toBe("P1");
  const cells = ["3 year UG SSH (pending graduation)", "SSH", "", ""];
  expect(label(cells, "SSH", "Physics", 3, null)).toBe("Needs review");
});

test("reads the pending note after the program too", () => {
  const cells = ["5 year UG SSH Anthropology (pending graduation)", "Anthropology", "", ""];
  expect(label(cells, "SSH", "Anthropology", 5, true)).toBe("P1");
  expect(label(cells, "SSH", "Anthropology", 5, false)).toBe("P2");
});

test("excludes non-degree ND-CC groups from degree profiles", () => {
  const ndcc = "4 year UG SCAI (ND-CC) Robotics Engineering";
  const plain = "4 year UG SCAI Robotics Engineering";
  const result = matchPriority([ndcc, "", "", ""], student("SCAI", "Robotics Engineering", 4));
  expect(result.label).toBe("No matching group");
  expect(result.explanation).toContain("priority override");
  expect(
    matchPriority([`${ndcc}, ${plain}`, "", "", ""], student("SCAI", "Robotics Engineering", 4)),
  ).toEqual({ label: "P1", explanation: `Matched "${plain}".`, matchedGroups: [plain] });
  expect(label([ndcc, "", "", ""], "SCAI", "Mathematics", 4)).toBe("No matching group");
});

test("ENG 101 includes Electrical and Computer Engineering", () => {
  const cells = ["Electrical Engineering, Geology", "", "", ""];
  expect(label(cells, "SoE", "Electrical and Computer Engineering", 2)).toBe("P1");
  expect(label(cells, "SoE", "Geology", 2)).toBe("P1");
  expect(label(cells, "SoE", "Mining Engineering", 2)).toBe("No matching group");
});

test("flags unknown groups only when they could change the result", () => {
  expect(label(["Astronomy", "SSH", "", ""], "SSH", "Physics", 2)).toBe("Needs review");
  expect(label(["SSH", "Astronomy", "", ""], "SSH", "Physics", 2)).toBe("P1");
  expect(label(["2 year UG SoE Astronomy", "SSH", "", ""], "SSH", "Physics", 2)).toBe("P2");
});

test("needs a complete profile and four columns", () => {
  const cells = [everyone, "", "", ""];
  expect(label(cells, "", "", 1)).toBe("Needs review");
  expect(label(cells, "SSH", "Nursing", 1)).toBe("Needs review");
  expect(label(cells, "SSH", "Physics", Number.NaN)).toBe("Needs review");
  expect(label([everyone], "SSH", "Physics", 1)).toBe("Needs review");
  expect(label([], "SSH", "Physics", 1)).toBe("Needs review");
  expect(label(cells, "SoE", "Electrical Engineering", 1)).toBe("Needs review");
});

test("is deterministic, ignores group order and never picks a blank tier", () => {
  const groups = fc.array(fc.constantFrom(...vocabulary), { maxLength: 5 });
  const cells = fc.tuple(groups, groups, groups, groups);
  fc.assert(
    fc.property(cells, fc.constantFrom(...profiles), (tiers, profile) => {
      const input = tiers.map((tier) => tier.join(", "));
      const result = matchPriority(input, profile);
      expect(matchPriority(input, profile)).toEqual(result);
      expect(
        matchPriority(
          tiers.map((tier) => [...tier].reverse().join(", ")),
          profile,
        ).label,
      ).toBe(result.label);
      const tier = /^P([1-4])$/.exec(result.label);
      if (tier) {
        expect(input[Number(tier[1]) - 1]).not.toBe("");
      }
    }),
  );
});

test("December 16 ACCT 201 explicitly includes first-year Eurasian Business", () => {
  const cells = [
    "1 year UG GSB Business Administration (UG), 1 year UG GSB Eurasian Business",
    "",
    "",
    "",
  ];
  expect(label(cells, "GSB", "Eurasian Business", 1)).toBe("P1");
  expect(label(cells, "GSB", "Economics", 1)).toBe("No matching group");
  expect(label(["1 year UG GSB", "", "", ""], "GSB", "Eurasian Business", 1)).toBe("P1");
});

test("undeclared GSB students match their school and year without inheriting a program", () => {
  expect(schools.GSB).toContain("Undeclared");
  const cells = ["1 year UG GSB Economics", "1 year UG GSB", "GSB", ""];
  expect(label(cells, "GSB", "Undeclared", 1)).toBe("P2");
  expect(label(cells, "GSB", "Undeclared", 2)).toBe("P3");
  expect(matchPriority(["", "", "", ""], student("GSB", "Undeclared", 1)).explanation).toContain(
    "open to all students",
  );
});

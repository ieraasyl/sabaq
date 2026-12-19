/** `pending` is null when the student has not said whether they are pending graduation. */
export type Profile = { school: string; program: string; year: number; pending: boolean | null };

export type PriorityLabel =
  | "P1"
  | "P2"
  | "P3"
  | "P4"
  | "Permission required"
  | "No matching group"
  | "Open to all"
  | "Needs review";

export type PriorityMatch = {
  label: PriorityLabel;
  explanation: string;
  /** Groups in the earliest matching tier that apply under every reading. */
  matchedGroups?: Array<string>;
};

export const schools = Object.fromEntries<Array<string>>([
  ["GSB", ["Business Administration", "Economics", "Eurasian Business", "Undeclared"]],
  ["SCAI", ["Computer Science", "Mathematics", "Robotics Engineering", "Undeclared"]],
  [
    "SoE",
    [
      "Chemical and Materials Engineering",
      "Civil and Environmental Engineering",
      "Electrical and Computer Engineering",
      "Geology",
      "Mechanical and Aerospace Engineering",
      "Mining Engineering",
      "Petroleum Engineering",
      "Undeclared",
    ],
  ],
  [
    "SoM",
    [
      "A Six-Year Medical Program",
      "Biological Sciences",
      "Medical Sciences",
      "Nursing",
      "Undeclared",
    ],
  ],
  [
    "SSH",
    [
      "Anthropology",
      "Chemistry",
      "History",
      "Linguistics and World Literature",
      "Physics",
      "Political Science and International Relations",
      "Sociology",
      "Undeclared",
    ],
  ],
]);

type Group = {
  source: string;
  tier: number;
  school?: string;
  program?: string;
  year?: number;
  pending: boolean;
  ndcc: boolean;
  known: boolean;
};

/**
 * One way to read the facts the profile and the report leave open. A label is
 * only reported when every plausible reading leads to it.
 */
type Reading = {
  pending: boolean;
  /** "4 year UG SSH" includes students who are pending graduation. */
  plainIncludesPending: boolean;
  /** Groups the parser does not recognize include the student. */
  unknownMatches: boolean;
};

const electrical = "electrical engineering";
const ece = "electrical and computer engineering";
const aliases = new Map([
  [
    "political sciences and international relations",
    "political science and international relations",
  ],
]);

const clean = (text: string) => text.trim().replaceAll(/\s+/g, " ");
const quote = (groups: Array<Group>) =>
  [...new Set(groups.map((group) => `"${group.source}"`))].join(", ");

function normalizeProgram(text: string) {
  const name = clean(text.replaceAll(/\(UG\)/gi, " ")).toLowerCase();
  return aliases.get(name) ?? name;
}

const schoolNames = new Map(Object.keys(schools).map((name) => [name.toLowerCase(), name]));
const programs = new Map(
  Object.entries(schools).map(([school, names]) => [school, new Set(names.map(normalizeProgram))]),
);
programs.get("SoE")?.add(electrical);

function parse(source: string, tier: number): Group {
  let text = source;
  const take = (pattern: RegExp) => {
    const found = pattern.test(text);
    text = clean(text.replace(pattern, " "));
    return found;
  };
  const group: Group = {
    source,
    tier,
    pending: take(/\(pending graduation\)/i),
    ndcc: take(/\(ND-CC\)/i),
    known: true,
  };

  const cohort = /^(\d+) years? UG (\S+)(?: (.+))?$/i.exec(text);
  const undeclared = /^Undeclared (\S+)$/i.exec(text);
  const school = schoolNames.get((cohort?.[2] ?? undeclared?.[1] ?? text).toLowerCase());
  if (school) {
    group.school = school;
    if (cohort) {
      group.year = Number(cohort[1]);
    }
    const program = undeclared ? "undeclared" : cohort?.[3];
    if (program) {
      group.program = normalizeProgram(program);
      group.known = programs.get(school)!.has(group.program);
    }
    return group;
  }

  // A bare program name belongs to exactly one school. "Undeclared" does not.
  const program = normalizeProgram(text);
  const owner = [...programs].find(([, names]) => names.has(program))?.[0];
  if (cohort || !owner || program === "undeclared") {
    return { ...group, known: false };
  }
  return { ...group, school: owner, program };
}

function matches(group: Group, profile: Profile, reading: Reading) {
  if (group.school && group.school !== profile.school) {
    return false;
  }
  if (group.year !== undefined && group.year !== profile.year) {
    return false;
  }
  if (group.pending && !reading.pending) {
    return false;
  }
  // Profiles represent degree students. ND-CC is a non-degree cohort.
  if (group.ndcc) {
    return false;
  }
  if (!group.known) {
    return reading.unknownMatches;
  }
  if (
    group.year !== undefined &&
    !group.pending &&
    reading.pending &&
    !reading.plainIncludesPending
  ) {
    return false;
  }
  // School cohorts include all primary programs, including transferred departments.
  return (
    !group.program ||
    group.program === profile.program ||
    (group.program === electrical && profile.program === ece)
  );
}

function readings(groups: Array<Group>, profile: Profile): Array<Reading> {
  // The report only separates pending students from year 4, so the distinction
  // does not matter before then unless a listed group says otherwise.
  const pendingMatters =
    profile.year >= 4 || groups.some((group) => group.pending && group.year === profile.year);
  const pending = profile.pending ?? (pendingMatters ? [false, true] : false);
  let result: Array<Partial<Reading>> = [{}];
  const vary = (name: keyof Reading, values: boolean | Array<boolean>) => {
    result = result.flatMap((reading) =>
      [values].flat().map((value) => ({ ...reading, [name]: value })),
    );
  };
  vary("pending", pending);
  vary("plainIncludesPending", pendingMatters ? [true, false] : true);
  vary("unknownMatches", [false, true]);
  return result as Array<Reading>;
}

function doubt(group: Group, profile: Profile, plainMayExcludePending: boolean) {
  if (!group.known) {
    return "is not a recognized group";
  }
  const reasons: Array<string> = [];
  if (group.pending) {
    reasons.push("applies only if you are pending graduation");
  } else if (group.year !== undefined && profile.pending !== false && plainMayExcludePending) {
    reasons.push("may not include students who are pending graduation");
  }
  return reasons.join(" and ") || "can be read in more than one way";
}

const name = (tier: number) =>
  tier === Infinity ? "No matching group" : (`P${tier + 1}` as PriorityLabel);

/** Find the earliest priority tier whose groups include the student. */
export function matchPriority(cells: Array<string>, profile: Profile): PriorityMatch {
  const tiers = cells.map(clean);
  if (tiers.length !== 4) {
    return {
      label: "Needs review",
      explanation: `Expected four priority columns but found ${tiers.length}.`,
    };
  }
  if (!tiers.some(Boolean)) {
    return {
      label: "Open to all",
      explanation:
        "All four priority columns are blank. NU lists this course as open to all students. Check my.nu for registration timing.",
    };
  }

  const filled = tiers.filter(Boolean);
  if (filled.some((cell) => /permission/i.test(cell))) {
    const source = filled.map((cell) => `"${cell}"`).join(", ");
    return filled.every((cell) => /^Instructor.?s Permission Required\b[^,]*$/i.test(cell))
      ? { label: "Permission required", explanation: `The registrar states ${source}.` }
      : {
          label: "Needs review",
          explanation: `The registrar mixes a permission note with other text: ${source}.`,
        };
  }

  const school = schoolNames.get(clean(profile.school).toLowerCase());
  const student: Profile = {
    ...profile,
    school: school ?? "",
    program: normalizeProgram(profile.program),
  };
  if (
    !school ||
    !schools[school].some((program) => normalizeProgram(program) === student.program) ||
    !Number.isInteger(student.year) ||
    student.year < 1
  ) {
    return {
      label: "Needs review",
      explanation: "Your school, program or year is missing or not recognized.",
    };
  }

  const groups = tiers.flatMap((cell, tier) =>
    cell
      .split(",")
      .map(clean)
      .filter(Boolean)
      .map((source) => parse(source, tier)),
  );
  const outcomes = new Map<number, Set<Group>>();
  const counts = new Map<Group, number>();
  const all = readings(groups, student);
  for (const reading of all) {
    const matched = groups.filter((group) => matches(group, student, reading));
    for (const group of matched) {
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    // Matches are in column order. Infinity stands for no match at all.
    const tier = matched[0]?.tier ?? Infinity;
    const winners = outcomes.get(tier) ?? new Set();
    for (const group of matched) {
      if (group.tier === tier) {
        winners.add(group);
      }
    }
    outcomes.set(tier, winners);
  }

  const program = clean(profile.program);
  const possible = [...outcomes.keys()].sort((a, b) => a - b);
  if (possible.length === 1) {
    const tier = possible[0];
    const winners = outcomes.get(tier)!;
    if (tier === Infinity) {
      return {
        label: "No matching group",
        explanation: `None of the listed groups include year ${student.year} ${school} ${program}. Submit a priority override form to request enrollment.`,
      };
    }
    const certain = [...winners].filter((group) => counts.get(group) === all.length);
    return {
      label: name(tier),
      explanation: `Matched ${quote(certain.length ? certain : [...winners])}.`,
      matchedGroups: certain.map((group) => group.source),
    };
  }

  const last = possible.at(-1)!;
  // Only groups ahead of the last outcome can change the result.
  const unsure = groups.filter(
    (group) => group.tier < last && counts.has(group) && counts.get(group) !== all.length,
  );
  const plainMayExcludePending = all.some((reading) => !reading.plainIncludesPending);
  const reasons = [
    ...new Set(
      unsure.map((group) => `"${group.source}" ${doubt(group, student, plainMayExcludePending)}`),
    ),
  ];
  return {
    label: "Needs review",
    explanation: `Could be ${possible.map(name).join(" or ")}. ${reasons.join(". ")}.`,
  };
}

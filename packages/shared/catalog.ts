import { z } from "zod";
import { section } from "./changes.ts";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const timestamp = z.iso.datetime({ offset: true });

// Only public registrar data crosses the static catalog boundary.
export const catalogStatus = z.object({
  term: z.string(),
  version: hash,
  asset: hash,
  stamp: z.string(),
  checked: timestamp.nullable(),
  changed: timestamp.nullable(),
  enrollment: z.record(z.string(), z.number().int().nonnegative()),
});

export const catalogCourses = z
  .array(
    z.object({
      id: z.string(),
      code: z.string(),
      title: z.string(),
      credits: z.number(),
      us: z.number(),
      sections: z.array(section),
      rules: z.array(
        z.object({
          page: z.number(),
          endPage: z.number().optional(),
          context: z.string(),
          fields: z.array(z.string()),
        }),
      ),
    }),
  )
  .nonempty();

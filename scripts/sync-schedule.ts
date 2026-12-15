import { schedule } from "../packages/shared/schedule.ts";

process.stdout.write(`TERM_SLUG=${schedule.term}\nREGISTRAR_ID=${schedule.registrarId}\n`);

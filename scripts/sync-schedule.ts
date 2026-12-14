import { latestSlot, schedule, scheduled } from "../packages/shared/schedule.ts";

const due =
  process.env.GITHUB_EVENT_NAME === "workflow_dispatch" || scheduled(latestSlot(Date.now()));
process.stdout.write(
  `SYNC_DUE=${due}\nTERM_SLUG=${schedule.term}\nREGISTRAR_ID=${schedule.registrarId}\n`,
);

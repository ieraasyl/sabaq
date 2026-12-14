import { createCn } from "cn/engine";
import tables from "./cn-tables";

// Vite routes bare cn imports from vendored components through these project tables.
export const cn = createCn(tables);

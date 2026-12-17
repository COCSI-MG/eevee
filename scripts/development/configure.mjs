import { pathToFileURL } from "node:url";
import { configureHost } from "./configure-host.mjs";
export { writeLocalConfiguration } from "./configure-host.mjs";
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  configureHost();

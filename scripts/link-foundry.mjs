/**
 * Links the local Foundry installation into `.foundry/` so the editor can read
 * Foundry's type declarations (see jsconfig.json).
 *
 * Usage: npm run link-foundry [-- <path-to-foundry-resources-app>]
 * Or set FOUNDRY_PATH. Defaults to the first standard Windows install location that exists
 * (per-user under %LOCALAPPDATA%Programs, then all users under Program Files).
 */
import fs from "node:fs";
import path from "node:path";

const DEFAULT_PATHS = [
  process.env.LOCALAPPDATA &&
    path.join(process.env.LOCALAPPDATA, "Programs/Foundry Virtual Tabletop/resources/app"),
  "C:/Program Files/Foundry Virtual Tabletop/resources/app"
].filter(Boolean);
const target = path.resolve(
  process.argv[2] ??
    process.env.FOUNDRY_PATH ??
    DEFAULT_PATHS.find(p => fs.existsSync(p)) ??
    DEFAULT_PATHS.at(-1)
);
const link = path.resolve(import.meta.dirname, "..", ".foundry");

if (!fs.existsSync(path.join(target, "client", "global.d.mts"))) {
  console.error(`Foundry not found at ${target}. Pass the path to resources/app.`);
  process.exit(1);
}

fs.rmSync(link, { force: true, recursive: false });
fs.symlinkSync(target, link, "junction");
console.log(`Linked ${link} -> ${target}`);

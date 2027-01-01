#!/usr/bin/env node
/**
 * Copies NatuPy coefficient tables from packages/avatar-physics/data into
 * apps/web/public/physics. The web client only fetches these when an adult
 * player turns on the optional physics layer, so the tables are served as
 * static files instead of being bundled into the JavaScript.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "packages", "avatar-physics", "data");
const target = join(root, "apps", "web", "public", "physics");

if (!existsSync(source)) {
  console.error(`[physics] source directory missing: ${source}`);
  process.exit(1);
}
mkdirSync(target, { recursive: true });

let copied = 0;
let skipped = 0;
for (const name of readdirSync(source)) {
  if (!name.endsWith(".json")) continue;
  const from = join(source, name);
  const to = join(target, name);
  if (existsSync(to) && statSync(to).size === statSync(from).size && statSync(to).mtimeMs >= statSync(from).mtimeMs) {
    skipped++;
    continue;
  }
  copyFileSync(from, to);
  copied++;
}
console.log(`[physics] ${copied} copied, ${skipped} up to date -> ${target}`);

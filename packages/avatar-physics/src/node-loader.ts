import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { coefficientFileName } from "./index";
import { SwayModel, type Condition, type SwayCoefficients, type SwayOptions } from "./model";

const here = path.dirname(fileURLToPath(import.meta.url));
/** data/ sits next to src/ (and dist/ after compilation). */
export const DATA_DIR = path.resolve(here, "../data");

export function loadCoefficientsFromDisk(volumeMl: number, condition: Condition | string): SwayCoefficients {
  const file = path.join(DATA_DIR, coefficientFileName(volumeMl, condition));
  return JSON.parse(readFileSync(file, "utf8")) as SwayCoefficients;
}

/** Node convenience: load the table synchronously from disk and build a model. */
export function createSwayModel(
  volumeMl: number,
  condition: Condition | string,
  options: SwayOptions,
): SwayModel {
  return new SwayModel(volumeMl, condition, options, loadCoefficientsFromDisk(volumeMl, condition));
}

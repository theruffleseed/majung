export * from "./model";
export * from "./drive";

import { VOLUMES_ML, type Condition, type VolumeMl } from "./model";

export function isValidVolume(volumeMl: number): volumeMl is VolumeMl {
  return VOLUMES_ML.includes(volumeMl as VolumeMl);
}

/** File name of a coefficient table inside `data/`, e.g. `400_none.json`. */
export function coefficientFileName(volumeMl: number, condition: Condition | string): string {
  return `${volumeMl}_${condition}.json`;
}

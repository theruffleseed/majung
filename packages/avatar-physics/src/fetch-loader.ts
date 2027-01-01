import { coefficientFileName } from "./index";
import { SwayModel, type Condition, type SwayCoefficients, type SwayOptions } from "./model";

/** Browser convenience: fetch a coefficient table from a static base URL, then build a model. */
export async function createSwayModelFromUrl(
  baseUrl: string,
  volumeMl: number,
  condition: Condition | string,
  options: SwayOptions,
): Promise<{ model: SwayModel; coefficients: SwayCoefficients }> {
  const url = `${baseUrl.replace(/\/$/, "")}/${coefficientFileName(volumeMl, condition)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load physics table (${response.status})`);
  const coefficients = (await response.json()) as SwayCoefficients;
  return { model: new SwayModel(volumeMl, condition, options, coefficients), coefficients };
}

export type WeightUnit = "kg" | "lb";

export type StrengthChartScale = {
  minimum: number;
  maximum: number;
  ticks: number[];
};

const POUNDS_PER_KILOGRAM = 2.2046226218;
const NICE_MULTIPLIERS = [1, 2, 2.5, 5, 10];

export function displayWeight(weightKg: number, unit: WeightUnit): number {
  const value = unit === "lb" ? weightKg * POUNDS_PER_KILOGRAM : weightKg;
  return Number(value.toFixed(2));
}

export function formatChartWeight(value: number, unit: WeightUnit): string {
  const rounded = Number(value.toFixed(2));
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ${unit}`;
}

function niceStep(value: number): number {
  const exponent = Math.floor(Math.log10(Math.max(value, 0.000001)));
  const magnitude = 10 ** exponent;
  const normalized = value / magnitude;
  const multiplier = NICE_MULTIPLIERS.find((candidate) => normalized <= candidate) || 10;
  return multiplier * magnitude;
}

function rounded(value: number): number {
  return Number(value.toFixed(6));
}

/** Builds a padded, human-readable chart scale without changing source loads. */
export function strengthChartScale(values: number[]): StrengthChartScale {
  const valid = values.filter((value) => Number.isFinite(value));
  if (!valid.length) return { minimum: 0, maximum: 1, ticks: [0, 1] };

  const dataMinimum = Math.min(...valid);
  const dataMaximum = Math.max(...valid);
  const spread = dataMaximum - dataMinimum;
  const referenceSpread = spread || Math.max(Math.abs(dataMaximum) * 0.2, 2);
  const step = niceStep(referenceSpread / 5);
  const minimum = rounded(Math.floor((dataMinimum - (spread ? step / 2 : step * 2)) / step) * step);
  const maximum = rounded(Math.ceil((dataMaximum + (spread ? step / 2 : step * 2)) / step) * step);
  const ticks: number[] = [];

  for (let tick = minimum; tick <= maximum + step / 100; tick += step) ticks.push(rounded(tick));
  return { minimum, maximum: maximum > minimum ? maximum : rounded(minimum + step), ticks };
}

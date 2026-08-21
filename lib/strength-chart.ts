export type WeightUnit = "kg" | "lb";

export type StrengthChartScale = {
  minimum: number;
  maximum: number;
  ticks: number[];
};

export type StrengthChartPlot = {
  axisWidth: number;
  bottom: number;
  left: number;
  right: number;
  top: number;
};

export type StrengthTooltipPlacement = { horizontal: "center" | "left" | "right"; placement: "above" | "below"; x: number; y: number };

/** The right axis is deliberately outside this plot boundary. */
export const strengthChartPlot: StrengthChartPlot = { axisWidth: 23, bottom: 77, left: 2, right: 95, top: 4 };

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

/** Describes the adjacent successful-load comparison shown in the chart tooltip. */
export function strengthPointDeltaLabel(values: number[], index: number, unit: WeightUnit): string {
  if (index <= 0 || !Number.isFinite(values[index - 1]) || !Number.isFinite(values[index])) return "First recorded successful load";
  const delta = Number((values[index] - values[index - 1]).toFixed(2));
  if (delta === 0) return "No change vs previous";
  return `${delta > 0 ? "+" : "-"}${formatChartWeight(Math.abs(delta), unit)} vs previous`;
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

export function strengthChartDateLabelIndexes(pointCount: number, maximumLabels: number): number[] {
  if (pointCount <= 0 || maximumLabels <= 0) return [];
  if (pointCount <= maximumLabels) return Array.from({ length: pointCount }, (_, index) => index);
  const indexes = new Set<number>();
  for (let label = 0; label < maximumLabels; label += 1) indexes.add(Math.round((label / (maximumLabels - 1)) * (pointCount - 1)));
  return Array.from(indexes).sort((left, right) => left - right);
}

export function strengthTooltipPlacement(
  point: { x: number; y: number },
  plot: StrengthChartPlot = strengthChartPlot,
  tooltip = { height: 17, width: 35 }
): StrengthTooltipPlacement {
  const preferredX = point.x - tooltip.width / 2;
  const horizontal = preferredX < plot.left
    ? "right"
    : preferredX + tooltip.width > plot.right
      ? "left"
      : "center";
  const horizontalX = horizontal === "right"
    ? point.x + 5
    : horizontal === "left"
      ? point.x - tooltip.width - 5
      : preferredX + 3;
  const x = Math.max(plot.left, Math.min(horizontalX, plot.right - tooltip.width));
  const preferredY = point.y - tooltip.height - 5;
  const placement = preferredY >= plot.top ? "above" : "below";
  const y = placement === "above" ? preferredY : Math.min(point.y + 5, plot.bottom - tooltip.height);
  return { horizontal, placement, x: rounded(x), y: rounded(y) };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function computeWarrantyCoverageRate(params: {
  productsWithActiveWarranty: number;
  totalProducts: number;
}): number {
  if (params.totalProducts <= 0) return 0;
  return Math.round(
    (params.productsWithActiveWarranty / params.totalProducts) * 100
  );
}

export function computeAverageRepairDays(
  durations: Array<{ startedAt: Date; completedAt: Date | null }>
): number {
  const completed = durations.filter(
    (d): d is { startedAt: Date; completedAt: Date } => d.completedAt !== null
  );
  if (completed.length === 0) return 0;

  const totalDays = completed.reduce((acc, item) => {
    const diff = Math.max(
      1,
      Math.ceil((item.completedAt.getTime() - item.startedAt.getTime()) / MS_PER_DAY)
    );
    return acc + diff;
  }, 0);

  return Number((totalDays / completed.length).toFixed(1));
}

export function summarizeCountsByKey<T extends string>(
  items: T[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of items) {
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

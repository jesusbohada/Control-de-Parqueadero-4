export interface HourlyMovementBucket {
  hour: string;
  total: number;
}

const padHour = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

const parseHour = (label: string): number => {
  const num = Number.parseInt(label.split(':')[0] ?? '', 10);
  return Number.isFinite(num) && num >= 0 && num <= 23 ? num : -1;
};

/**
 * Calcula los rangos de horas pico reales a partir de los movimientos por hora.
 * Devuelve hasta `maxRanges` rangos ordenados cronológicamente (p. ej. "08:00 - 10:00").
 * Si dos horas pico son consecutivas, se fusionan en un solo rango.
 */
export function computePeakHourRanges(
  hourlyData: HourlyMovementBucket[],
  maxRanges = 2
): string[] {
  const nonEmpty = hourlyData
    .map((item) => ({ h: parseHour(item.hour), total: item.total }))
    .filter((item) => item.h >= 0 && item.total > 0);

  if (nonEmpty.length === 0 || maxRanges <= 0) return [];

  const top = [...nonEmpty]
    .sort((a, b) => (b.total - a.total) || (a.h - b.h))
    .slice(0, maxRanges)
    .map((item) => item.h)
    .sort((a, b) => a - b);

  const ranges: { start: number; end: number }[] = [];
  for (const h of top) {
    const prev = ranges[ranges.length - 1];
    if (prev && h === prev.end) {
      prev.end = h + 1;
    } else {
      ranges.push({ start: h, end: h + 1 });
    }
  }

  return ranges.map((r) => `${padHour(r.start)} - ${padHour(r.end)}`);
}

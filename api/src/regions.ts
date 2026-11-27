// Product coverage (docs/lld.md 2.2 and 4), mirrored from src/export_rules.py
// and web/src/data/places.ts. test/contract.test.ts checks they agree.
export const EXPORT_ORIGINS = ['BLR', 'MAA', 'COK', 'HYD', 'GOI', 'GOX', 'BOM', 'CCU'] as const;

export const REGIONS = {
  gulf: ['DXB', 'AUH', 'SHJ', 'DOH', 'MCT', 'BAH', 'KWI'],
  sea: ['SIN', 'KUL', 'BKK', 'HKT', 'DPS', 'SGN'],
  near: ['CMB', 'MLE', 'KTM'],
  east: ['HKG', 'TYO', 'SEL'],
  europe: ['LON', 'PAR', 'FRA', 'AMS', 'IST'],
  aus: ['SYD'],
} as const;
export type Region = keyof typeof REGIONS;
export const REGION_NAMES = Object.keys(REGIONS) as Region[];

export const REGION_OF: Record<string, Region> = {};
for (const [r, codes] of Object.entries(REGIONS)) for (const c of codes) REGION_OF[c] = r as Region;

export const EXPORT_DESTINATIONS = Object.keys(REGION_OF);

/** Users pick cities; Goa is two airports. */
export const CITY_AIRPORTS: Record<string, string[]> = {
  BOM: ['BOM'], BLR: ['BLR'], GOA: ['GOI', 'GOX'], CCU: ['CCU'], HYD: ['HYD'], MAA: ['MAA'], COK: ['COK'],
};
export const CITY_OF: Record<string, string> = {};
for (const [city, airports] of Object.entries(CITY_AIRPORTS)) for (const a of airports) CITY_OF[a] = city;

export function exported(origin: string, destination: string): boolean {
  return (EXPORT_ORIGINS as readonly string[]).includes(origin) && destination in REGION_OF;
}

/** web/src/data/format.ts tripKind. */
export const TRIP_NIGHTS = { short: [0, 5], week: [6, 13], long: [14, 999] } as const;

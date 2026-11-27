// Display names. Origins are from docs/ui-spec.md §2; destinations and stop
// cities are a static map (gap G3, closed in phase 4).
import type { Airport, Region } from './types';

export const ORIGIN_CITY: Record<Airport, string> = {
  BOM: 'Mumbai',
  BLR: 'Bengaluru',
  GOI: 'Goa',
  GOX: 'Goa',
  CCU: 'Kolkata',
  HYD: 'Hyderabad',
  MAA: 'Chennai',
  COK: 'Kochi',
};

/** Users pick cities; Goa is two airports (LLD §4). */
export const CITY_AIRPORTS: Record<string, Airport[]> = {
  BOM: ['BOM'],
  BLR: ['BLR'],
  GOA: ['GOI', 'GOX'],
  CCU: ['CCU'],
  HYD: ['HYD'],
  MAA: ['MAA'],
  COK: ['COK'],
};

export const DEST_CITY: Record<Airport, string> = {
  // The 25 product destinations (export allowlist), names as in
  // routes/places.json (gap G3: a static map, since the set is fixed).
  DXB: 'Dubai',
  AUH: 'Abu Dhabi',
  SHJ: 'Sharjah',
  DOH: 'Doha',
  MCT: 'Muscat',
  BAH: 'Bahrain',
  KWI: 'Kuwait City',
  SIN: 'Singapore',
  KUL: 'Kuala Lumpur',
  BKK: 'Bangkok',
  HKT: 'Phuket',
  DPS: 'Bali',
  SGN: 'Ho Chi Minh City',
  CMB: 'Colombo',
  MLE: 'Malé',
  KTM: 'Kathmandu',
  HKG: 'Hong Kong',
  TYO: 'Tokyo',
  SEL: 'Seoul',
  LON: 'London',
  PAR: 'Paris',
  FRA: 'Frankfurt',
  AMS: 'Amsterdam',
  IST: 'Istanbul',
  SYD: 'Sydney',
  // Connecting airports seen in Google's itineraries (to 2026-11-27), for
  // "You change planes in …". Unknown ones fall back to the code.
  AMD: 'Ahmedabad',
  BLR: 'Bengaluru',
  BOM: 'Mumbai',
  BWN: 'Bandar Seri Begawan',
  CCU: 'Kolkata',
  COK: 'Kochi',
  DAC: 'Dhaka',
  DEL: 'Delhi',
  DMK: 'Bangkok (Don Mueang)',
  FCO: 'Rome',
  GYD: 'Baku',
  HAN: 'Hanoi',
  HEL: 'Helsinki',
  HYD: 'Hyderabad',
  JED: 'Jeddah',
  LHR: 'London',
  MAA: 'Chennai',
  MNL: 'Manila',
  PNQ: 'Pune',
  RUH: 'Riyadh',
  TPE: 'Taipei',
  TRV: 'Thiruvananthapuram',
  ZRH: 'Zurich',
};

/** LLD §4 region map. */
export const REGIONS: Record<Region, Airport[]> = {
  gulf: ['DXB', 'AUH', 'SHJ', 'DOH', 'MCT', 'BAH', 'KWI'],
  sea: ['SIN', 'KUL', 'BKK', 'HKT', 'DPS', 'SGN'],
  near: ['CMB', 'MLE', 'KTM'],
  east: ['HKG', 'TYO', 'SEL'],
  europe: ['LON', 'PAR', 'FRA', 'AMS', 'IST'],
  aus: ['SYD'],
};

export function originCity(code: Airport): string {
  return ORIGIN_CITY[code] ?? code;
}
/** Deal-page subtitle only: GOX shows as "Goa (Mopa)". */
export function originCityLong(code: Airport): string {
  return code === 'GOX' ? 'Goa (Mopa)' : originCity(code);
}
export function destCity(code: Airport): string {
  return DEST_CITY[code] ?? ORIGIN_CITY[code] ?? code;
}
export function regionOf(dest: Airport): Region | null {
  for (const [r, codes] of Object.entries(REGIONS)) if (codes.includes(dest)) return r as Region;
  return null;
}

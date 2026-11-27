// Build-time data for the static pages (phase 4). With FAREDROP_SNAPSHOT set
// (the deploy workflow points it at the exporter's deals.json), every page
// is built from that snapshot and "now" is the build time; without it, the
// sample fixture and its own clock (tests, local dev). Server-only: it reads
// the file system, so islands never import it.
import { readFileSync } from 'node:fs';
import { fixtureSource, sample } from './fixture';
import { validateSnapshot } from './validate';
import type { Snapshot } from './types';

const path = process.env.FAREDROP_SNAPSHOT;
export const isReal = Boolean(path);
export const snapshot: Snapshot = path ? validateSnapshot(JSON.parse(readFileSync(path, 'utf8'))) : sample;

export function siteSource() {
  return fixtureSource(snapshot, isReal ? new Date() : undefined);
}

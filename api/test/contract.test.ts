// The same fixture is checked by the engine's tests and here (lld 12): it
// validates against api/schema/snapshot.schema.json, and the coverage maps
// agree with src/export_rules.py and the site.
import { describe, expect, it } from 'vitest';
import schema from '../schema/snapshot.schema.json';
import fixture from '../../docs/fixtures/snapshot.sample.json';
import { REGIONS as WEB_REGIONS } from '../../web/src/data/places';
import { EXPORT_ORIGINS, REGIONS } from '../src/regions';
import { problems } from '../src/ingest';

type S = Record<string, any>;
function validate(v: unknown, s: S, path = '$', defs: S = (schema as S).$defs): string[] {
  if (s.$ref) s = defs[s.$ref.split('/').pop()];
  const errs: string[] = [];
  const types = s.type ? ([] as string[]).concat(s.type) : null;
  const kind = v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
  if (types && !types.some((t) => t === kind || (t === 'number' && kind === 'integer'))) return [`${path}: ${kind}`];
  if (s.enum && !s.enum.includes(v)) errs.push(`${path}: enum`);
  if (typeof v === 'string' && s.pattern && !new RegExp(s.pattern).test(v)) errs.push(`${path}: pattern`);
  if (typeof v === 'number' && s.minimum != null && v < s.minimum) errs.push(`${path}: minimum`);
  if (kind === 'object') {
    for (const k of s.required ?? []) if (!(k in (v as S))) errs.push(`${path}: missing ${k}`);
    for (const [k, x] of Object.entries(v as S)) {
      if (s.properties?.[k]) errs.push(...validate(x, s.properties[k], `${path}.${k}`, defs));
      else if (s.additionalProperties === false) errs.push(`${path}: extra ${k}`);
    }
  }
  if (kind === 'array' && s.items) (v as unknown[]).forEach((x, i) => errs.push(...validate(x, s.items, `${path}[${i}]`, defs)));
  return errs;
}

describe('contract', () => {
  it('the fixture validates against the snapshot schema and ingest accepts it', () => {
    expect(validate(fixture, schema as S)).toEqual([]);
    expect(problems(fixture as never)).toEqual([]);
  });
  it('the schema catches a bad deal', () => {
    const bad = structuredClone(fixture) as S;
    bad.deals[0].status = 'maybe';
    expect(validate(bad, schema as S)).not.toEqual([]);
  });
  it('the Worker, the site and the exporter share one region map and allowlist', () => {
    expect(REGIONS).toEqual(WEB_REGIONS);
    expect([...EXPORT_ORIGINS].sort()).toEqual(['BLR', 'BOM', 'CCU', 'COK', 'GOI', 'GOX', 'HYD', 'MAA']);
  });
});

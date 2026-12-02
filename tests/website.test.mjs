import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseTapRecords } from '../docs/js/catalog-client.js';
import {
  DISTANCE_PRESETS,
  filterTargets,
  formatDistance,
  mergeTargets,
  searchTargets,
} from '../docs/js/targets.js';
import { SURVEYS } from '../docs/js/surveys.js';

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../docs/data/${name}.json`, import.meta.url), 'utf8'));

test('a guide keeps its saved ID and distinct nearby structures keep their own IDs', () => {
  const guide = { id: 'old-m78', name: 'M78', type: '反射星云' };
  const entries = [
    {
      id: 'm78-nebula',
      name: '反射星云',
      aliases: ['M78'],
      category: 'nebula',
      ra: 86.69,
      dec: 0.08,
    },
    {
      id: 'm78-region',
      name: '附近结构',
      aliases: ['M78'],
      category: 'structure',
      ra: 86.69,
      dec: 0.08,
    },
  ];
  const merged = mergeTargets([guide], entries);
  assert.deepEqual(
    merged.map(({ id, annotationId }) => [id, annotationId]),
    [
      ['old-m78', 'm78-nebula'],
      ['m78-region', 'm78-region'],
    ],
  );
  assert.equal(searchTargets(merged, 'm 78')[0].id, 'old-m78');
});

test('the public catalog reader preserves missing values and uncertain types', () => {
  const metadata = ['MAIN_ID', 'ra', 'dec', 'otype', 'rvz_redshift', 'nbref'].map((name) => ({
    name,
  }));
  const result = parseTapRecords(
    {
      metadata,
      data: [
        ['NGC 6552', 270, 66, 'G', null, 40],
        ['Candidate', 269, 66, 'G?', 0, null],
        ['Missing', null, 66, 'G', null, null],
        ['NGC 6552', 270, 66, 'G', null, 40],
      ],
    },
    load('simbad-types'),
  );
  assert.equal(result.length, 2);
  assert.equal(result[0].category, 'galaxy');
  assert.equal(result[0].redshift, null);
  assert.equal(result[1].category, 'other');
  assert.equal(result[1].references, null);
  assert.equal(result[1].redshift, 0);
});

test('all published annotations have unique IDs and traceable source coordinates', () => {
  const annotations = [...load('galaxies-stars'), ...load('nebulae-structures')];
  const ids = new Set();
  for (const annotation of annotations) {
    assert.ok(annotation.id && !ids.has(annotation.id), `duplicate or empty ID: ${annotation.id}`);
    ids.add(annotation.id);
    assert.ok(
      ['nebula', 'galaxy', 'star', 'structure'].includes(annotation.category),
      annotation.id,
    );
    assert.ok(
      Number.isFinite(annotation.ra) && annotation.ra >= 0 && annotation.ra < 360,
      annotation.id,
    );
    assert.ok(Number.isFinite(annotation.dec) && Math.abs(annotation.dec) <= 90, annotation.id);
    assert.ok(annotation.name && annotation.summary, annotation.id);
    for (const source of [annotation.sourceUrl, annotation.coordinateSourceUrl]) {
      assert.equal(new URL(source).protocol, 'https:', annotation.id);
    }
    if (annotation.category === 'structure') assert.ok(annotation.positionNote, annotation.id);
  }
});

test('distance records are unique, traceable, and cover the published target IDs', () => {
  const records = load('distances');
  const annotationIds = new Set([
    ...load('galaxies-stars').map(({ id }) => id),
    ...load('nebulae-structures').map(({ id }) => id),
  ]);
  const knownIds = new Set([...load('featured').map(({ id }) => id), ...annotationIds]);
  const ids = new Set();
  for (const record of records) {
    assert.ok(!ids.has(record.id), `duplicate distance record: ${record.id}`);
    ids.add(record.id);
    assert.ok(knownIds.has(record.id), `distance record points to unknown target: ${record.id}`);
    assert.ok(Number.isFinite(record.distancePc) && record.distancePc > 0, record.id);
    assert.ok(['catalog', 'approximate'].includes(record.distanceQuality), record.id);
    assert.equal(new URL(record.sourceUrl).protocol, 'https:', record.id);
  }
  assert.deepEqual(ids, annotationIds);
});

test('category and distance filters retain unknown-distance targets by default', () => {
  const targets = [
    { id: 'near-star', category: 'star', distancePc: 2 },
    { id: 'far-galaxy', category: 'galaxy', distancePc: 80000000 },
    { id: 'unknown-nebula', category: 'nebula' },
  ];
  assert.deepEqual(
    filterTargets(targets, { category: 'star', distancePreset: 'all' }).map(({ id }) => id),
    ['near-star'],
  );
  assert.deepEqual(
    filterTargets(targets, { distancePreset: 'nearby', includeUnknown: false }).map(({ id }) => id),
    ['near-star'],
  );
  assert.deepEqual(
    filterTargets(targets, { distancePreset: 'unknown' }).map(({ id }) => id),
    ['unknown-nebula'],
  );
  assert.equal(formatDistance(targets[0]), '约 6.5 光年');
  assert.ok(DISTANCE_PRESETS.distant.minPc > DISTANCE_PRESETS.nearby.maxPc);
});

test('guide IDs retain inherited distance metadata when matched to annotation IDs', () => {
  const guide = {
    id: 'm78',
    name: 'M78 恒星育婴室',
    designation: 'Messier 78 · NGC 2068',
    type: '星云 · 恒星形成区',
    category: 'nebula',
  };
  const entry = {
    id: 'nebula-m78',
    name: 'M78',
    aliases: ['NGC 2068'],
    category: 'nebula',
    subtype: '反射星云',
    ra: 86.69,
    dec: -0.015,
    distancePc: 400,
    distanceQuality: 'approximate',
    distanceNote: '按猎户座分子云距离估计',
    distanceSourceUrl: 'https://example.com/distance',
  };
  const [merged] = mergeTargets([guide], [entry]);
  assert.equal(merged.id, 'm78');
  assert.equal(merged.annotationId, 'nebula-m78');
  assert.equal(merged.distancePc, 400);
  assert.equal(merged.distanceSourceUrl, entry.distanceSourceUrl);
});

test('survey registry keeps published IDs and exposes verified public layer metadata', () => {
  const ids = SURVEYS.map(({ id }) => id);
  assert.deepEqual(ids.slice(0, 5), ['edfn', 'edff', 'edfs', 'dss', 'panstarrs']);
  assert.equal(new Set(ids).size, ids.length);
  for (const survey of SURVEYS) {
    assert.ok(survey.name && survey.detail && survey.credit, survey.id);
    assert.ok(survey.urls.every((url) => new URL(url).protocol === 'https:'), survey.id);
    assert.ok(survey.coverage, survey.id);
  }
  assert.deepEqual(
    ['skymapper', 'twomass', 'allwise', 'euclid-q2-bulge'].every((id) => ids.includes(id)),
    true,
  );
});

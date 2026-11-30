import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseTapRecords } from '../docs/js/catalog-client.js';
import { mergeTargets, searchTargets } from '../docs/js/targets.js';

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

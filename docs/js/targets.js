import { angularDistance, validPosition } from './coordinates.js';
import { directoryDescription } from './catalog-client.js';
import { SURVEYS } from './surveys.js';

export const CATEGORY_INFO = {
  nebula: { name: '星云', color: '#a9d8ca', symbol: '○' },
  galaxy: { name: '星系', color: '#e9bd8b', symbol: '◇' },
  star: { name: '恒星', color: '#ced1ff', symbol: '✦' },
  structure: { name: '星团与结构', color: '#dfadd4', symbol: '□' },
  other: { name: '其他目录目标', color: '#a1b0ba', symbol: '·' },
};

export const DISTANCE_PRESETS = {
  all: { label: '所有距离', minPc: null, maxPc: null, unknownOnly: false },
  nearby: { label: '近邻 · ≤100 光年', minPc: 0, maxPc: 30.656, unknownOnly: false },
  milkyWay: { label: '银河系内 · 100–10 万光年', minPc: 30.656, maxPc: 30660, unknownOnly: false },
  localGroup: { label: '本地星系群 · 10 万–1,000 万光年', minPc: 30660, maxPc: 3066000, unknownOnly: false },
  nearbyUniverse: { label: '近邻宇宙 · 1,000 万–1 亿光年', minPc: 3066000, maxPc: 30660000, unknownOnly: false },
  distant: { label: '远方 · ≥1 亿光年', minPc: 30660000, maxPc: null, unknownOnly: false },
  unknown: { label: '距离未知', minPc: null, maxPc: null, unknownOnly: true },
};

async function readData(file) {
  const response = await fetch(new URL(`../data/${file}`, import.meta.url));
  if (!response.ok) throw new Error(`资料未能读取：${file}`);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error(`资料格式有误：${file}`);
  return data;
}

function isHttps(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function loadTargets() {
  const [guides, clouds, bodies, distanceRecords] = await Promise.all([
    readData('featured.json'),
    readData('nebulae-structures.json'),
    readData('galaxies-stars.json'),
    readData('distances.json'),
  ]);
  const distances = new Map(
    distanceRecords
      .filter(
        (record) =>
          record &&
          typeof record.id === 'string' &&
          Number.isFinite(record.distancePc) &&
          record.distancePc > 0 &&
          (record.distanceQuality === 'catalog' || record.distanceQuality === 'approximate') &&
          isHttps(record.sourceUrl),
      )
      .map((record) => {
        const { sourceUrl, ...distance } = record;
        return [record.id, { ...distance, distanceNote: record.note, distanceSourceUrl: sourceUrl }];
      }),
  );
  const withDistance = (entry) => ({ ...entry, ...(distances.get(entry.id) || {}) });
  const ids = new Set();
  const entries = [...clouds, ...bodies].flatMap((rawEntry) => {
    const entry = withDistance(rawEntry);
    if (
      !entry ||
      !entry.id ||
      ids.has(entry.id) ||
      !Object.hasOwn(CATEGORY_INFO, entry.category) ||
      !entry.name ||
      !validPosition(entry.ra, entry.dec) ||
      !isHttps(entry.sourceUrl)
    )
      return [];
    ids.add(entry.id);
    return [{ ...entry, curated: true, aliases: entry.aliases || [] }];
  });
  return { targets: mergeTargets(guides.map(withDistance), entries), entries };
}

export function categoryOf(target) {
  if (target.category) return target.category;
  if (target.type.includes('星系团') || target.type.includes('星团')) return 'structure';
  if (target.type.includes('星云')) return 'nebula';
  if (target.type.includes('星系')) return 'galaxy';
  return 'star';
}

export function annotationTarget(entry) {
  const near = SURVEYS.find(
    (survey) => survey.limited && angularDistance(entry.ra, entry.dec, ...survey.center) < 2.1,
  );
  return {
    ...entry,
    annotationId: entry.id,
    type: entry.subtype || CATEGORY_INFO[entry.category]?.name || '目录天体',
    designation: entry.aliases?.[0] || (entry.curated ? '精选天体' : 'SIMBAD 目录记录'),
    eyebrow: entry.curated ? '中文导览' : '天文目录',
    description: entry.summary || directoryDescription(entry),
    lookFor: entry.lookFor || entry.positionNote || '可以切换影像，比较同一位置的观测。',
    fov: Number.isFinite(entry.fov) ? entry.fov : entry.category === 'structure' ? 0.8 : 0.2,
    surveyId: near?.id || 'dss',
    coordinateNote: entry.positionNote,
  };
}

export function distanceLightYears(target) {
  return Number.isFinite(target?.distancePc) ? target.distancePc * 3.26156 : null;
}

export function formatDistance(target, { approximate = true } = {}) {
  const lightYears = distanceLightYears(target);
  if (!Number.isFinite(lightYears)) return '距离未知';
  const prefix = approximate || target.distanceQuality === 'approximate' ? '约 ' : '';
  if (lightYears < 10) return `${prefix}${lightYears.toFixed(1)} 光年`;
  if (lightYears < 1000) return `${prefix}${Math.round(lightYears).toLocaleString('zh-CN')} 光年`;
  if (lightYears < 1000000) return `${prefix}${(lightYears / 1000).toFixed(lightYears < 10000 ? 1 : 0)} 千光年`;
  return `${prefix}${(lightYears / 1000000).toFixed(lightYears < 10000000 ? 1 : 0)} 百万光年`;
}

export function targetMatchesFilter(target, filter = {}) {
  const category = filter.category || 'all';
  if (category !== 'all' && categoryOf(target) !== category) return false;
  const preset = DISTANCE_PRESETS[filter.distancePreset || 'all'] || DISTANCE_PRESETS.all;
  const lightYears = distanceLightYears(target);
  const hasDistance = Number.isFinite(lightYears);
  if (preset.unknownOnly) return !hasDistance;
  const minPc = Number.isFinite(filter.minPc) ? filter.minPc : preset.minPc;
  const maxPc = Number.isFinite(filter.maxPc) ? filter.maxPc : preset.maxPc;
  if (!hasDistance) return filter.includeUnknown !== false;
  if (Number.isFinite(minPc) && target.distancePc < minPc) return false;
  if (Number.isFinite(maxPc) && target.distancePc > maxPc) return false;
  return true;
}

export function filterTargets(targets, filter = {}) {
  return targets.filter((target) => targetMatchesFilter(target, filter));
}

const normalizeName = (value) => value.toLowerCase().replace(/[\s·'’_-]/g, '');

function identifiers(target) {
  const values = [target.name, target.designation || '', ...(target.aliases || [])];
  const ids = new Set(values.map(normalizeName).filter(Boolean));
  for (const value of values) {
    for (const match of value.matchAll(/\b(NGC|IC|Messier|Abell|Barnard)\s*(\d+)\b/gi)) {
      ids.add(`${match[1].toLowerCase()}${match[2]}`);
    }
  }
  return ids;
}

export function mergeTargets(guides, entries) {
  const targets = guides.map((guide) => ({ ...guide }));
  const additional = [];
  const distanceFields = ['distancePc', 'distanceQuality', 'distanceNote', 'distanceSourceUrl'];
  for (const entry of entries) {
    const target = annotationTarget(entry);
    const ids = identifiers(target);
    const index = targets.findIndex(
      (guide) =>
        !guide.annotationId &&
        categoryOf(guide) === entry.category &&
        [...identifiers(guide)].some((key) => ids.has(key)),
    );
    if (index === -1) {
      additional.push(target);
    } else {
      // Keep guide URLs, prose, and IDs used by existing bookmarks.
      const guide = targets[index];
      targets[index] = {
        ...guide,
        category: entry.category,
        annotationId: entry.id,
        aliases: [...new Set([...entry.aliases, entry.name])],
        ...Object.fromEntries(
          distanceFields
            .filter((field) => entry[field] !== undefined)
            .map((field) => [field, entry[field]]),
        ),
      };
    }
  }
  return [...targets, ...additional];
}

export function searchTargets(targets, text) {
  const query = normalizeName(text);
  if (!query) return [];
  return targets
    .map((target) => {
      const names = [target.name, target.designation || '', ...(target.aliases || [])].map(
        normalizeName,
      );
      const rank = names.includes(query)
        ? 0
        : names.some((name) => name.startsWith(query))
          ? 1
          : names.some((name) => name.includes(query)) || target.type.includes(text)
            ? 2
            : 3;
      return { rank, target };
    })
    .filter(({ rank }) => rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map(({ target }) => target);
}

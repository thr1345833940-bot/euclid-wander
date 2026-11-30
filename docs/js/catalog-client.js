import { validPosition } from './coordinates.js';

const SIMBAD_ROOT = 'https://simbad.cfa.harvard.edu/simbad/';
const BROWSER_TIMEOUT = 12000;
let typeTable;

function optionalNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function parseTapRecords(payload, types) {
  if (!Array.isArray(payload?.metadata) || !Array.isArray(payload?.data)) {
    throw new Error('SIMBAD 目录格式有误');
  }
  const columns = payload.metadata.map((column) => String(column.name).toLowerCase());
  if (!['main_id', 'ra', 'dec', 'otype'].every((column) => columns.includes(column))) {
    throw new Error('SIMBAD 目录缺少名称或坐标');
  }
  const seen = new Set();
  return payload.data.flatMap((values) => {
    if (!Array.isArray(values) || values.length !== columns.length) {
      throw new Error('SIMBAD 目录记录格式有误');
    }
    const row = Object.fromEntries(columns.map((column, index) => [column, values[index]]));
    const name = typeof row.main_id === 'string' ? row.main_id.trim() : '';
    if (!name || seen.has(name) || !validPosition(row.ra, row.dec)) return [];
    seen.add(name);
    const code = typeof row.otype === 'string' ? row.otype.trim() : '';
    const known = Object.hasOwn(types, code) ? types[code] : null;
    const [category, subtype] = known || ['other', code ? `目录类型 ${code}` : '类型未提供'];
    const sourceUrl = new URL('sim-id', SIMBAD_ROOT);
    sourceUrl.searchParams.set('Ident', name);
    return [
      {
        id: `simbad-${encodeURIComponent(name)}`,
        name,
        category,
        subtype,
        typeCode: code,
        ra: row.ra,
        dec: row.dec,
        spectralType: typeof row.sp_type === 'string' ? row.sp_type.trim() || null : null,
        redshift: optionalNumber(row.rvz_redshift),
        references: optionalNumber(row.nbref),
        sourceUrl: sourceUrl.href,
        coordinateSourceUrl: sourceUrl.href,
      },
    ];
  });
}

async function fetchDirect({ ra, dec, radius, limit }, signal) {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(BROWSER_TIMEOUT)]);
  if (!typeTable) {
    const response = await fetch(new URL('../data/simbad-types.json', import.meta.url), {
      signal: requestSignal,
    });
    if (!response.ok) throw new Error('目录类型表未能读取');
    typeTable = await response.json();
  }
  // Only bounded numeric parameters are inserted into the fixed TAP query.
  const center = `POINT('ICRS', ${ra}, ${dec})`;
  const query =
    `SELECT TOP ${limit} main_id, ra, dec, otype, sp_type, rvz_redshift, nbref, ` +
    `DISTANCE(POINT('ICRS', ra, dec), ${center}) AS separation FROM basic ` +
    `WHERE 1=CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', ${ra}, ${dec}, ${radius})) ` +
    'ORDER BY nbref DESC, separation ASC';
  const endpoint = new URL('sim-tap/sync', SIMBAD_ROOT);
  endpoint.search = new URLSearchParams({
    request: 'doQuery',
    lang: 'adql',
    format: 'json',
    maxrec: limit,
    query,
  });
  const response = await fetch(endpoint, { signal: requestSignal });
  if (!response.ok) throw new Error('SIMBAD 目录暂不可用');
  const payload = await response.json();
  const objects = parseTapRecords(payload, typeTable);
  return { objects, cached: false, truncated: payload.data.length >= limit };
}

export async function queryCatalog({ ra, dec, radius, limit = 180 }, signal) {
  if (
    !validPosition(ra, dec) ||
    !Number.isFinite(radius) ||
    radius <= 0 ||
    radius > 1.5 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 300
  ) {
    throw new Error('目录查询超出支持范围');
  }
  const query = { ra, dec, radius, limit };
  // The Python launcher serves a cached API locally. A Pages site only has static files.
  if (['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
    const endpoint = new URL('./api/catalog', document.baseURI);
    endpoint.search = new URLSearchParams(query);
    const response = await fetch(endpoint, { signal });
    if (response.headers.get('Content-Type')?.includes('application/json')) {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '目录服务暂不可用');
      return result;
    }
    if (![404, 405, 501].includes(response.status)) throw new Error('本地目录服务暂不可用');
  }
  return fetchDirect(query, signal);
}

export function directoryDescription(entry) {
  const pieces = [`SIMBAD 将此目标记录为${entry.subtype || '目录天体'}。`];
  if (entry.spectralType) pieces.push(`光谱型：${entry.spectralType}。`);
  if (Number.isFinite(entry.redshift)) pieces.push(`目录红移：${entry.redshift.toPrecision(5)}。`);
  if (Number.isFinite(entry.references)) pieces.push(`SIMBAD 参考文献数量：${entry.references}。`);
  return pieces.join('');
}

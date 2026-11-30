export const SURVEYS = [
  {
    id: 'edfn',
    name: '欧几里得 · 北天深场 · Q1 彩色',
    short: 'Euclid Q1 · 北天深场',
    detail: '可见光 + 近红外合成 · ESA',
    format: 'png',
    maxOrder: 12,
    urls: ['https://cdn.skies.esac.esa.int/Q1-EDFN-R4-PNG-RGB_HIPS/'],
    center: [269.732917, 66.0176944],
    fov: 0.5,
    sample: 'Norder8/Dir160000/Npix163837.png',
    limited: true,
    target: 'deep-north',
    credit: 'ESA/Euclid/Euclid Consortium/NASA · Q1（2025）',
    source: 'https://www.esa.int/media/euclid-deep-field-north-preview-en-378284',
  },
  {
    id: 'edff',
    name: '欧几里得 · 天炉座深场 · Q1 彩色',
    short: 'Euclid Q1 · 天炉座深场',
    detail: '可见光 + 近红外合成 · ESA',
    format: 'png',
    maxOrder: 12,
    urls: ['https://cdn.skies.esac.esa.int/Q1-EDFF-R4-PNG-RGB_HIPS/'],
    center: [53.13, -28.1],
    fov: 0.5,
    sample: 'Norder8/Dir570000/Npix574968.png',
    limited: true,
    target: 'deep-fornax',
    credit: 'ESA/Euclid/Euclid Consortium/NASA · Q1（2025）',
    source: 'https://www.esa.int/media/euclid-deep-field-fornax-preview-en-378263',
  },
  {
    id: 'edfs',
    name: '欧几里得 · 南天深场 · Q1 彩色',
    short: 'Euclid Q1 · 南天深场',
    detail: '可见光 + 近红外合成 · ESA',
    format: 'png',
    maxOrder: 12,
    urls: ['https://cdn.skies.esac.esa.int/Q1-EDFS-R4-PNG-RGB_HIPS/'],
    center: [61.24, -48.42],
    fov: 0.5,
    sample: 'Norder8/Dir540000/Npix549183.png',
    limited: true,
    target: 'deep-south',
    credit: 'ESA/Euclid/Euclid Consortium/NASA · Q1（2025）',
    source: 'https://www.esa.int/media/euclid-deep-field-south-preview-en-378266',
  },
  {
    id: 'dss',
    name: 'DSS2 · 全天彩色 · 历史巡天',
    short: 'DSS2 · 全天彩色',
    detail: '数字化巡天照片合成 · 可见光',
    format: 'jpg',
    maxOrder: 9,
    urls: [
      'https://skies.esac.esa.int/DSSColor/',
      'https://stpubdata.s3.us-east-1.amazonaws.com/mast/skybackgrounds/DSSColor/',
    ],
    center: [85.15, -2.613],
    fov: 0.75,
    sample: 'Norder8/Dir160000/Npix163832.jpg',
    limited: false,
    target: 'horsehead',
    credit: 'DSS2 · STScI / Caltech / ESO · HiPS: CDS',
    source: 'https://archive.stsci.edu/dss/',
  },
];

const verifiedProperties = new Set();

export function withTimeout(promise, milliseconds) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('连接超时')), milliseconds);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

async function checkProperties(url) {
  if (verifiedProperties.has(url)) return;
  const response = await fetch(`${url}properties`, { signal: AbortSignal.timeout(6500) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = await response.text();
  if (!/^hips_order\s*=/m.test(body) || !/^hips_tile_format\s*=/m.test(body)) {
    throw new Error('无效的巡天描述');
  }
  verifiedProperties.add(url);
}

export async function loadSurveyLayer(engine, survey, isCurrent) {
  for (const url of survey.urls) {
    try {
      await checkProperties(url);
      if (!isCurrent()) return null;
      const layer = engine.HiPS(url, { name: survey.short, imgFormat: survey.format });
      await withTimeout(layer.query, 8000);
      return isCurrent() ? layer : null;
    } catch (error) {
      verifiedProperties.delete(url);
      if (!isCurrent()) return null;
      console.warn('影像源连接失败', url, error.message);
    }
  }
  return null;
}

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
    coverage: '欧几里得 Q1 北天局部深场',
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
    coverage: '欧几里得 Q1 天炉座局部深场',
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
    coverage: '欧几里得 Q1 南天局部深场',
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
    coverage: '全天',
    target: 'horsehead',
    credit: 'DSS2 · STScI / Caltech / ESO · HiPS: CDS',
    source: 'https://archive.stsci.edu/dss/',
  },
  {
    id: 'panstarrs',
    name: 'Pan-STARRS1 · DR1 彩色 · 光学',
    short: 'Pan-STARRS1 · DR1',
    detail: 'g、r、i 合成 · 北天光学巡天 · MAST / CDS',
    format: 'jpg',
    maxOrder: 11,
    urls: ['https://alasky.cds.unistra.fr/Pan-STARRS/DR1/color-i-r-g/'],
    center: [180, 0],
    fov: 1,
    limited: false,
    wavelength: '光学',
    coverage: '赤纬 −30° 以北',
    credit: 'Pan-STARRS1 DR1 · PS1 Science Consortium / MAST / CDS',
    source: 'https://outerspace.stsci.edu/spaces/PANSTARRS/overview',
  },
  {
    id: 'skymapper',
    name: 'SkyMapper · DR4 彩色 · 南天',
    short: 'SkyMapper · DR4',
    detail: 'i、r、g 合成 · 南天光学巡天 · ANU / CDS',
    format: 'png',
    maxOrder: 10,
    urls: ['https://alasky.cds.unistra.fr/Skymapper/DR4/CDS_P_Skymapper_DR4_color/'],
    center: [180, -45],
    fov: 1,
    limited: false,
    wavelength: '光学',
    coverage: '南天约 26,000 平方度',
    credit: 'SkyMapper Southern Survey DR4 · ANU / CDS',
    source: 'https://skymapper.anu.edu.au/data-release/dr4/',
  },
  {
    id: 'twomass',
    name: '2MASS · 全天彩色 · 近红外',
    short: '2MASS · 近红外',
    detail: 'J、H、Ks 合成 · 全天近红外巡天 · IPAC / CDS',
    format: 'jpg',
    maxOrder: 9,
    urls: ['https://alasky.cds.unistra.fr/2MASS/Color/'],
    center: [180, 0],
    fov: 0.75,
    limited: false,
    wavelength: '近红外',
    coverage: '全天约 99.998%',
    credit: '2MASS All-Sky Release · University of Massachusetts / IPAC / NASA / NSF',
    source: 'https://irsa.ipac.caltech.edu/data/2MASS/docs/releases/allsky/',
  },
  {
    id: 'allwise',
    name: 'AllWISE · 全天彩色 · 中红外',
    short: 'AllWISE · 中红外',
    detail: 'W4、W2、W1 合成 · 全天红外巡天 · NASA / IPAC / CDS',
    format: 'jpg',
    maxOrder: 8,
    urls: ['https://alasky.cds.unistra.fr/AllWISE/RGB-W4-W2-W1/'],
    center: [180, 0],
    fov: 1.2,
    limited: false,
    wavelength: '中红外',
    coverage: '全天',
    credit: 'AllWISE · NASA / JPL-Caltech / UCLA / IPAC / CDS',
    source: 'https://irsa.ipac.caltech.edu/Missions/wise.html',
  },
  {
    id: 'euclid-q2-bulge',
    name: '欧几里得 · 银河核球窗口 · Q2 彩色',
    short: 'Euclid Q2 · 银河核球',
    detail: '可见光 + 近红外合成 · Q2（2026）· ESA',
    format: 'png',
    maxOrder: 12,
    urls: ['https://esdchips.esac.esa.int/EuclidOutreach/Q2-EGBS-PNG-RGB_HIPS/'],
    center: [266.4, -28.9],
    fov: 0.5,
    limited: true,
    wavelength: '可见光 + 近红外',
    coverage: '欧几里得 Q2 银河核球局部窗口',
    coverageRadius: 1.5,
    credit: 'ESA / Euclid / Euclid Consortium / NASA · Q2（2026）',
    source: 'https://irsa.ipac.caltech.edu/onlinehelp/euclid/euclid/overview.html',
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

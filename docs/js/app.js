import A from '../vendor/aladin-lite-3.8.2/dist/aladin.js';
import { AnnotationLayers } from './annotations.js';
import {
  DISTANCE_PRESETS,
  annotationTarget,
  categoryOf,
  filterTargets,
  formatDistance,
  loadTargets,
  searchTargets,
} from './targets.js';
import { angularDistance, formatFov, parseCoordinateSearch, validPosition } from './coordinates.js';
import { SURVEYS, loadSurveyLayer, withTimeout } from './surveys.js';

const $ = (id) => document.getElementById(id);
const svg = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const STORAGE_KEY = 'euclid-wander.views.v1';
const state = {
  sky: null,
  targets: [],
  targetsById: new Map(),
  selected: null,
  survey: null,
  annotations: null,
  tab: 'explore',
  catalogFilter: {
    category: 'all',
    distancePreset: 'all',
    minPc: null,
    maxPc: null,
    includeUnknown: true,
  },
  saved: [],
  history: [],
  switchToken: 0,
  grid: false,
  ready: false,
  loading: false,
  immersive: false,
  toastTimer: null,
};

function notify(message, duration = 4200) {
  clearTimeout(state.toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  state.toastTimer = setTimeout(() => {
    $('toast').hidden = true;
  }, duration);
}

function currentViewSnapshot() {
  if (!state.sky || !state.survey) return null;
  const [ra, dec] = state.sky.getRaDec();
  return {
    ra,
    dec,
    fov: state.sky.getFov()[0],
    surveyId: state.survey.id,
    targetId: state.selected?.id || null,
  };
}

function pushHistory() {
  const snapshot = currentViewSnapshot();
  if (!snapshot) return;
  const previous = state.history.at(-1);
  if (
    previous &&
    previous.surveyId === snapshot.surveyId &&
    previous.targetId === snapshot.targetId &&
    angularDistance(previous.ra, previous.dec, snapshot.ra, snapshot.dec) < 0.00001 &&
    Math.abs(Math.log(previous.fov / snapshot.fov)) < 0.002
  )
    return;
  state.history.push(snapshot);
  if (state.history.length > 30) state.history.shift();
  updateHistoryButton();
}

function updateHistoryButton() {
  const button = $('back-button');
  if (!button) return;
  button.disabled = !state.history.length;
  button.title = state.history.length ? '返回上一视野' : '还没有上一视野';
}

function filterValues() {
  return state.catalogFilter;
}

function syncFilterControls() {
  const filter = state.catalogFilter;
  document.querySelectorAll('.filter').forEach((button) =>
    button.classList.toggle('active', button.dataset.filter === filter.category),
  );
  const distance = $('distance-filter');
  if (distance) distance.value = filter.distancePreset;
  const unknown = $('distance-unknown');
  if (unknown) {
    unknown.checked = filter.includeUnknown;
    unknown.disabled = filter.distancePreset === 'unknown';
  }
  const min = $('distance-min');
  const max = $('distance-max');
  const displayLightYears = (pc) => String(Number((pc * 3.26156).toFixed(2)));
  if (min) min.value = Number.isFinite(filter.minPc) ? displayLightYears(filter.minPc) : '';
  if (max) max.value = Number.isFinite(filter.maxPc) ? displayLightYears(filter.maxPc) : '';
}

function setDistanceFilter(presetId) {
  const selectedId = Object.hasOwn(DISTANCE_PRESETS, presetId) ? presetId : 'all';
  const preset = DISTANCE_PRESETS[selectedId];
  state.catalogFilter = {
    ...state.catalogFilter,
    distancePreset: selectedId,
    minPc: preset.minPc,
    maxPc: preset.maxPc,
    includeUnknown: selectedId === 'all' || state.catalogFilter.includeUnknown,
  };
  syncFilterControls();
  renderList();
  state.annotations?.schedule();
}

function setCustomDistanceFilter() {
  const minText = $('distance-min')?.value.trim() || '';
  const maxText = $('distance-max')?.value.trim() || '';
  const minValue = minText === '' ? null : Number(minText);
  const maxValue = maxText === '' ? null : Number(maxText);
  const minPc = Number.isFinite(minValue) && minValue >= 0 ? minValue / 3.26156 : null;
  const maxPc = Number.isFinite(maxValue) && maxValue >= 0 ? maxValue / 3.26156 : null;
  if ((minText && minPc === null) || (maxText && maxPc === null)) {
    notify('请输入非负的光年数值。');
    return;
  }
  if (minPc !== null && maxPc !== null && minPc > maxPc) {
    notify('距离范围的下限不能大于上限。');
    return;
  }
  state.catalogFilter = { ...state.catalogFilter, distancePreset: 'all', minPc, maxPc };
  syncFilterControls();
  renderList();
  state.annotations?.schedule();
}

function readSaved() {
  try {
    const views = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(views)
      ? views
          .filter(
            (v) =>
              v &&
              typeof v.id === 'string' &&
              typeof v.name === 'string' &&
              validPosition(v.ra, v.dec) &&
              Number.isFinite(v.fov) &&
              v.fov > 0 &&
              v.fov <= 180 &&
              SURVEYS.some((s) => s.id === v.surveyId),
          )
          .slice(0, 200)
      : [];
  } catch {
    return [];
  }
}

function persistSaved() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.saved));
    return true;
  } catch {
    notify('浏览器暂时无法保存收藏，请检查存储设置。');
    return false;
  }
}

function targetIcon(target) {
  const c = categoryOf(target);
  if (c === 'galaxy')
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="9" ry="4.5" transform="rotate(-35 12 12)"/><ellipse cx="12" cy="12" rx="5" ry="2.5" transform="rotate(-35 12 12)"/><circle cx="12" cy="12" r="1"/></svg>';
  if (c === 'nebula')
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15c-4-5 4-5 3-9 5-5 5 4 10 3 5 6-4 5-4 10-5 3-5-5-9-4Z"/><path d="m9 11 3-2 3 4-4 2Z"/></svg>';
  return svg(c === 'deep' ? 'compass' : 'star');
}

function makeTargetButton(target, saved = false) {
  const button = document.createElement('button');
  button.className =
    'target-button' + (state.selected?.id === target.id && !saved ? ' active' : '');
  button.setAttribute('aria-label', `前往${target.name}`);
  if (!saved) button.setAttribute('aria-pressed', String(state.selected?.id === target.id));
  const icon = document.createElement('span');
  icon.className = 'target-icon';
  icon.innerHTML = targetIcon(target);
  const text = document.createElement('span');
  text.className = 'target-text';
  const name = document.createElement('strong');
  name.textContent = target.name;
  const sub = document.createElement('small');
  const distance = Number.isFinite(target.distancePc) ? ` · ${formatDistance(target)}` : '';
  const surveyShort = SURVEYS.find((survey) => survey.id === target.surveyId)?.short || '全天定位';
  sub.textContent = saved
    ? `${surveyShort} · ${formatFov(target.fov)}${distance}`
    : target.category === 'deep'
      ? `${surveyShort} · 彩色深场${distance}`
      : `${target.type} · ${surveyShort}${distance}`;
  text.append(name, sub);
  button.append(icon, text);
  button.insertAdjacentHTML('beforeend', svg('arrow'));
  button.addEventListener('click', () => (saved ? restoreView(target) : visitTarget(target)));
  return button;
}

function renderList() {
  const container = $('target-list');
  container.replaceChildren();
  $('saved-count').textContent = state.saved.length;
  const savedTab = state.tab === 'saved';
  $('sidebar-eyebrow').textContent = savedTab ? 'YOUR LITTLE UNIVERSE' : 'THE SKY IS OPEN';
  $('sidebar-title').innerHTML = savedTab
    ? '把喜欢的天空，<br>留在这里。'
    : '找一片宇宙，<br>慢慢看。';
  $('sidebar-description').innerHTML = savedTab
    ? '收藏属于你的视野，<br>下次从这里继续。'
    : '从欧几里得的深场出发，<br>让好奇心带路。';
  $('list-title').textContent = savedTab ? '我的天空' : '值得停留的地方';
  $('filters').hidden = savedTab;
  const targets = savedTab ? state.saved : filterTargets(state.targets, filterValues());
  $('target-count').textContent = String(targets.length).padStart(2, '0');
  if (!targets.length) {
    const p = document.createElement('p');
    p.className = 'empty-list';
    p.textContent = savedTab
      ? '还没有收藏。在天图右下角点击「收藏这片天空」，就能把这一刻的视野留住。'
      : '这一类目标还在整理中。';
    container.append(p);
  }
  targets.forEach((target) => {
    const button = makeTargetButton(target, savedTab);
    if (savedTab) {
      const row = document.createElement('div');
      row.className = 'saved-row';
      const remove = document.createElement('button');
      remove.className = 'saved-remove';
      remove.textContent = '×';
      remove.title = '删除收藏';
      remove.setAttribute('aria-label', `删除收藏：${target.name}`);
      remove.addEventListener('click', () => {
        const previous = state.saved;
        state.saved = state.saved.filter((v) => v.id !== target.id);
        if (!persistSaved()) state.saved = previous;
        renderList();
        updateSaveButton();
      });
      row.append(button, remove);
      container.append(row);
    } else container.append(button);
  });
}

function showCard(target) {
  $('object-type').textContent = target.type;
  $('object-eyebrow').textContent = target.eyebrow;
  $('object-name').textContent = target.name;
  $('object-designation').textContent = target.designation;
  const distance = $('object-distance');
  if (distance) {
    distance.textContent = Number.isFinite(target.distancePc)
      ? `距离：${formatDistance(target)} · ${target.distanceQuality === 'catalog' ? '目录估计' : '近似值'}`
      : '距离：暂未提供可靠的统一估计';
    distance.title = target.distanceNote || target.distanceSourceUrl || '';
    distance.classList.toggle('is-known', Number.isFinite(target.distancePc));
  }
  $('object-description').textContent = target.description;
  $('object-look').textContent = target.lookFor;
  $('object-source').href = target.sourceUrl;
  $('object-provenance').textContent = target.curated
    ? '中文精选资料 · 标记使用天体参考位置'
    : target.id.startsWith('simbad-')
      ? 'SIMBAD 目录记录 · 分类与测量来自目录'
      : '精选观测区域 · 位置用于浏览导航';
  $('coordinate-source').hidden = !target.coordinateSourceUrl;
  if (target.coordinateSourceUrl) $('coordinate-source').href = target.coordinateSourceUrl;
  const distanceSource = $('distance-source');
  distanceSource.hidden = !target.distanceSourceUrl;
  if (target.distanceSourceUrl) distanceSource.href = target.distanceSourceUrl;
  state.annotations?.setSelected(target.annotationId);
  $('object-card').hidden = false;
  $('reopen-card').hidden = true;
  state.annotations?.schedule();
}

function clearCard() {
  state.selected = null;
  $('object-card').hidden = true;
  $('reopen-card').hidden = true;
  state.annotations?.setSelected(null);
  renderList();
}

async function visitTarget(target, { switchSurvey = true } = {}) {
  pushHistory();
  state.selected = target;
  showCard(target);
  renderList();
  $('sidebar').classList.remove('open');
  if (!state.sky) return;
  state.sky.gotoRaDec(target.ra, target.dec);
  state.sky.setFoV(target.fov);
  if (switchSurvey) await chooseSurvey(target.surveyId);
  if (target.euclidRelease?.includes('ERO') && state.survey?.id === 'dss') {
    notify('当前显示 DSS2 历史巡天。欧几里得观测介绍可点「原始资料」查看。', 5000);
  }
  updateCoordinates();
}

function visitNearby() {
  if (!state.selected) return notify('先打开一个天体，再寻找它附近的目标。');
  const candidates = filterTargets(state.targets, filterValues())
    .filter((target) => target.id !== state.selected.id)
    .sort(
      (a, b) =>
        angularDistance(state.selected.ra, state.selected.dec, a.ra, a.dec) -
        angularDistance(state.selected.ra, state.selected.dec, b.ra, b.dec),
    );
  const target = candidates[0];
  if (target) return visitTarget(target);
  notify('当前筛选条件下，没有已收录的附近目标。');
}

function updateCoordinates() {
  if (!state.sky) return;
  const [ra, dec] = state.sky.getRaDec();
  const fov = state.sky.getFov()[0];
  $('coordinates').textContent =
    `RA ${ra.toFixed(4)}°　DEC ${dec >= 0 ? '+' : ''}${dec.toFixed(4)}°`;
  $('fov-label').textContent = `视野 ${formatFov(fov)}`;
  const outside =
    state.survey?.limited &&
    angularDistance(ra, dec, ...state.survey.center) > (state.survey.coverageRadius || 2.6);
  $('coverage-note').hidden = !outside;
  $('coverage-note').textContent =
    state.survey?.target
      ? '已远离此图层的推荐区域。若出现空白，可点「去看看」返回，或切换全天图层。'
      : '已离开此图层的覆盖区域。若出现空白，请切换全天图层。';
  updateHistoryButton();
  updateSaveButton();
  state.annotations?.viewChanged();
}

async function chooseSurvey(id, { fallback = true } = {}) {
  const survey = SURVEYS.find((s) => s.id === id);
  if (!survey || !state.sky) return false;
  const token = ++state.switchToken;
  state.loading = true;
  $('save-button').disabled = true;
  $('share-button').disabled = true;
  $('survey-select').value = id;
  $('connection').textContent = '连接中…';
  $('connection').classList.remove('error');
  const isCurrent = () => token === state.switchToken;
  const layer = await loadSurveyLayer(A, survey, isCurrent);
  if (!isCurrent()) return false;
  if (layer) {
    state.sky.setBaseImageLayer(layer);
    state.survey = survey;
    state.loading = false;
    $('save-button').disabled = false;
    $('share-button').disabled = false;
    $('connection').textContent = '已连接';
    $('layer-detail').textContent = [survey.detail, survey.coverage].filter(Boolean).join(' · ');
    $('survey-select').value = survey.id;
    const home = $('layer-home');
    home.hidden = !survey.target;
    home.title = survey.target ? '前往此图层的推荐区域' : '';
    $('sky').setAttribute('aria-label', `${survey.name}，可拖动和缩放的真实天文影像`);
    updateCoordinates();
    return true;
  }
  $('connection').textContent = '连接未完成';
  $('connection').classList.add('error');
  if (state.survey) {
    state.loading = false;
    $('save-button').disabled = false;
    $('share-button').disabled = false;
    $('survey-select').value = state.survey.id;
    $('connection').textContent = '保留原图层';
    notify(`${survey.short} 暂时无法连接，保留原来的影像。`, 6500);
  } else if (fallback && id !== 'dss') {
    notify('欧几里得影像暂时无法连接，正在尝试 DSS2 全天底图。', 6500);
    return chooseSurvey('dss', { fallback: false });
  } else {
    state.loading = false;
    $('save-button').disabled = false;
    $('share-button').disabled = false;
    $('layer-detail').textContent = '影像源暂不可用，请检查网络或重试';
    notify('暂时无法连接影像服务。可以选择其他图层，或稍后重试。', 6500);
  }
  return false;
}

function currentSavedView() {
  if (!state.sky || !state.survey) return null;
  const [ra, dec] = state.sky.getRaDec();
  const fov = state.sky.getFov()[0];
  return state.saved.find(
    (v) =>
      v.surveyId === state.survey.id &&
      angularDistance(ra, dec, v.ra, v.dec) < Math.max(0.00001, fov / 100) &&
      Math.abs(Math.log(v.fov / fov)) < 0.025,
  );
}

function updateSaveButton() {
  const saved = currentSavedView();
  $('save-button').classList.toggle('saved', Boolean(saved));
  $('save-button').setAttribute('aria-pressed', String(Boolean(saved)));
  $('save-button').querySelector('span').textContent = saved ? '已收藏这片天空' : '收藏这片天空';
}

function saveView() {
  if (!state.sky || !state.survey || state.loading) return notify('影像连接后就可以收藏当前视野。');
  if (currentSavedView()) return notify('这片天空已经在收藏里了。');
  if (state.saved.length >= 200) return notify('已保存 200 个视野，请先移除不需要的收藏。');
  const [ra, dec] = state.sky.getRaDec();
  const fov = state.sky.getFov()[0];
  const nearby =
    state.selected &&
    angularDistance(ra, dec, state.selected.ra, state.selected.dec) <
      Math.max(fov, state.selected.fov);
  const view = {
    id: `view-${Date.now()}`,
    name: nearby ? `${state.selected.name}附近` : `星海 ${ra.toFixed(2)}°, ${dec.toFixed(2)}°`,
    type: '收藏视野',
    ra,
    dec,
    fov,
    surveyId: state.survey.id,
    targetId: state.selected?.id || null,
  };
  state.saved.unshift(view);
  if (!persistSaved()) {
    state.saved.shift();
    return;
  }
  renderList();
  updateSaveButton();
  notify('这片天空已经收好，下次在「我的收藏」继续。');
}

async function restoreView(view) {
  pushHistory();
  await restoreSnapshot(view);
  $('sidebar').classList.remove('open');
}

async function restoreSnapshot(view) {
  const target = state.targetsById.get(view.targetId);
  if (target) {
    state.selected = target;
    showCard(target);
  } else {
    clearCard();
  }
  state.sky.gotoRaDec(view.ra, view.dec);
  state.sky.setFoV(view.fov);
  await chooseSurvey(view.surveyId);
  updateCoordinates();
}

async function goBack() {
  const previous = state.history.pop();
  updateHistoryButton();
  if (!previous) return;
  await restoreSnapshot(previous);
  notify('已回到上一片天空。', 2200);
}

function searchSuggestions() {
  const input = $('search-input');
  const container = $('search-results');
  container.replaceChildren();
  const value = input.value.trim();
  if (!value) {
    container.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    return;
  }
  container.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  const coords = parseCoordinateSearch(value);
  if (coords) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `前往坐标 ${coords[0]}°, ${coords[1]}°`;
    button.addEventListener('click', () => search(value));
    container.append(button);
  } else {
    const results = searchTargets(state.targets, value).slice(0, 8);
    results.forEach((target) => {
      const button = document.createElement('button');
      button.type = 'button';
      const name = document.createElement('span');
      name.textContent = target.name;
      const kind = document.createElement('small');
      kind.textContent = target.category === 'deep' ? 'Euclid Q1' : '精选资料';
      button.append(name, kind);
      button.addEventListener('click', () => {
        visitTarget(target);
        input.value = '';
        container.hidden = true;
        input.setAttribute('aria-expanded', 'false');
      });
      container.append(button);
    });
    if (!results.length) {
      const p = document.createElement('p');
      p.textContent =
        '这个名称暂未收录。试试「北天深场」「马头」「M78」，或输入赤经、赤纬坐标（单位：度）。';
      container.append(p);
    }
  }
}

async function search(value) {
  const coords = parseCoordinateSearch(value);
  if (coords) {
    pushHistory();
    state.sky.gotoRaDec(...coords);
    state.sky.setFoV(0.75);
    clearCard();
    // A coordinate search can be anywhere; begin on a genuinely all-sky layer.
    await chooseSurvey('dss');
    updateCoordinates();
  } else {
    const target = searchTargets(state.targets, value)[0];
    if (!target) return searchSuggestions();
    await visitTarget(target);
  }
  $('search-input').value = '';
  $('search-results').hidden = true;
  $('search-input').setAttribute('aria-expanded', 'false');
  $('search-input').blur();
}

async function shareView() {
  if (!state.sky || !state.survey || state.loading) return notify('影像连接后就可以分享视野。');
  const [ra, dec] = state.sky.getRaDec();
  const params = new URLSearchParams({
    ra: ra.toFixed(6),
    dec: dec.toFixed(6),
    fov: state.sky.getFov()[0].toFixed(6),
    survey: state.survey.id,
  });
  if (state.selected) params.set('target', state.selected.id);
  const filter = state.catalogFilter;
  if (filter.category !== 'all') params.set('category', filter.category);
  if (filter.distancePreset !== 'all') params.set('distance', filter.distancePreset);
  if (Number.isFinite(filter.minPc)) params.set('minly', Number((filter.minPc * 3.26156).toFixed(2)));
  if (Number.isFinite(filter.maxPc)) params.set('maxly', Number((filter.maxPc * 3.26156).toFixed(2)));
  if (!filter.includeUnknown) params.set('unknown', '0');
  const url = `${location.origin}${location.pathname}#${params}`;
  try {
    await navigator.clipboard.writeText(url);
    notify(
      location.protocol === 'https:'
        ? '视野链接已复制，可以分享给其他人。'
        : '视野链接已复制，可在运行本地服务的这台电脑上打开。',
      5500,
    );
  } catch {
    location.hash = params.toString();
    notify('当前视野已写入地址栏，可直接复制浏览器地址。');
  }
}

function readSharedView() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!['ra', 'dec', 'fov', 'survey'].every((key) => params.has(key))) return null;
  const ra = Number(params.get('ra')),
    dec = Number(params.get('dec')),
    fov = Number(params.get('fov'));
  if (
    !validPosition(ra, dec) ||
    !Number.isFinite(fov) ||
    fov < 0.00003 ||
    fov > 180 ||
    !SURVEYS.some((s) => s.id === params.get('survey'))
  )
    return null;
  const category = params.get('category') || 'all';
  const distancePreset = params.get('distance') || 'all';
  if (!['all', 'deep', 'galaxy', 'nebula', 'star', 'structure'].includes(category)) return null;
  if (!Object.hasOwn(DISTANCE_PRESETS, distancePreset)) return null;
  const minLy = params.has('minly') ? Number(params.get('minly')) : null;
  const maxLy = params.has('maxly') ? Number(params.get('maxly')) : null;
  if (
    (minLy !== null && (!Number.isFinite(minLy) || minLy < 0)) ||
    (maxLy !== null && (!Number.isFinite(maxLy) || maxLy < 0)) ||
    (minLy !== null && maxLy !== null && minLy > maxLy)
  )
    return null;
  return {
    ra,
    dec,
    fov,
    surveyId: params.get('survey'),
    targetId: params.get('target'),
    filter: {
      category,
      distancePreset,
      minPc: minLy === null ? DISTANCE_PRESETS[distancePreset].minPc : minLy / 3.26156,
      maxPc: maxLy === null ? DISTANCE_PRESETS[distancePreset].maxPc : maxLy / 3.26156,
      includeUnknown: params.get('unknown') !== '0',
    },
  };
}

function bindControls() {
  document.querySelectorAll('.nav-tab').forEach((button) =>
    button.addEventListener('click', () => {
      state.tab = button.dataset.tab;
      document
        .querySelectorAll('.nav-tab')
        .forEach((b) => b.classList.toggle('active', b.dataset.tab === state.tab));
      renderList();
    }),
  );
  document.querySelectorAll('.filter').forEach((button) =>
    button.addEventListener('click', () => {
      state.catalogFilter = { ...state.catalogFilter, category: button.dataset.filter };
      syncFilterControls();
      renderList();
      state.annotations?.schedule();
    }),
  );
  $('distance-filter')?.addEventListener('change', (event) => setDistanceFilter(event.target.value));
  $('distance-min')?.addEventListener('change', setCustomDistanceFilter);
  $('distance-max')?.addEventListener('change', setCustomDistanceFilter);
  $('distance-unknown')?.addEventListener('change', (event) => {
    state.catalogFilter = { ...state.catalogFilter, includeUnknown: event.target.checked };
    renderList();
    state.annotations?.schedule();
  });
  $('random-button').addEventListener('click', () => {
    let candidates = filterTargets(state.targets, filterValues()).filter(
      (t) => t.id !== state.selected?.id,
    );
    if (!candidates.length)
      candidates = state.targets.filter((target) => target.id !== state.selected?.id);
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    if (target) visitTarget(target);
  });
  $('back-button')?.addEventListener('click', goBack);
  $('nearby-button')?.addEventListener('click', visitNearby);
  $('survey-select').addEventListener('change', (event) => chooseSurvey(event.target.value));
  $('layer-home').addEventListener('click', () => {
    const source = SURVEYS.find((s) => s.id === $('survey-select').value);
    const target = state.targets.find((t) => t.id === source?.target);
    if (target) visitTarget(target);
  });
  $('zoom-in').addEventListener('click', () =>
    state.sky?.setFoV(Math.max(0.0001, state.sky.getFov()[0] / 1.6)),
  );
  $('zoom-out').addEventListener('click', () =>
    state.sky?.setFoV(Math.min(180, state.sky.getFov()[0] * 1.6)),
  );
  const locate = () => {
    if (state.selected) {
      pushHistory();
      state.sky?.gotoRaDec(state.selected.ra, state.selected.dec);
      state.sky?.setFoV(state.selected.fov);
      updateCoordinates();
    }
  };
  $('locate-button').addEventListener('click', () => {
    if (state.selected) visitTarget(state.selected);
  });
  $('reset-button').addEventListener('click', locate);
  $('grid-button').addEventListener('click', () => {
    if (!state.sky) return;
    state.grid = !state.grid;
    state.sky.setCooGrid({ enabled: state.grid, color: '#acccbb', opacity: 0.3, labelSize: 10 });
    $('grid-button').setAttribute('aria-pressed', String(state.grid));
  });
  $('immersive-button').addEventListener('click', () => {
    state.immersive = !state.immersive;
    document.body.classList.toggle('immersive', state.immersive);
    $('immersive-button').setAttribute('aria-pressed', String(state.immersive));
    notify(
      state.immersive ? '沉浸浏览已开启，按 Esc 或再次点击展开按钮退出。' : '已回到完整界面。',
      2600,
    );
  });
  $('collapse-card').addEventListener('click', () => {
    $('object-card').hidden = true;
    $('reopen-card').hidden = false;
    state.annotations?.schedule();
  });
  $('reopen-card').addEventListener('click', () => {
    if (state.selected) showCard(state.selected);
  });
  $('save-button').addEventListener('click', saveView);
  $('share-button').addEventListener('click', shareView);
  $('menu-button').addEventListener('click', () => {
    const open = $('sidebar').classList.toggle('open');
    $('menu-button').setAttribute('aria-expanded', String(open));
  });
  $('sky-area').addEventListener('pointerdown', () => $('sidebar').classList.remove('open'));
  $('search-input').addEventListener('input', searchSuggestions);
  $('search-input').addEventListener('focus', searchSuggestions);
  $('search-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (state.ready && $('search-input').value.trim()) search($('search-input').value.trim());
  });
  document.addEventListener('pointerdown', (event) => {
    if (!$('search-form').contains(event.target)) {
      $('search-results').hidden = true;
      $('search-input').setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      $('search-results').hidden = true;
      $('search-input').setAttribute('aria-expanded', 'false');
      $('sidebar').classList.remove('open');
      state.annotations?.setOpen(false);
      if (state.immersive) $('immersive-button').click();
    }
    if (
      event.key === '/' &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) &&
      !$('about-dialog').open
    ) {
      event.preventDefault();
      $('search-input').focus();
    }
  });
  for (const id of ['about-button', 'credits-button'])
    $(id).addEventListener('click', () => $('about-dialog').showModal());
  $('close-dialog').addEventListener('click', () => $('about-dialog').close());
  $('about-dialog').addEventListener('click', (event) => {
    if (event.target === $('about-dialog')) {
      const r = $('about-dialog').getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        $('about-dialog').close();
    }
  });
  $('startup-retry').addEventListener('click', () => location.reload());
}

async function start() {
  try {
    const { targets, entries } = await loadTargets();
    state.targets = targets;
    state.targetsById = new Map(entries.map((entry) => [entry.id, annotationTarget(entry)]));
    for (const target of targets) state.targetsById.set(target.id, target);
    state.saved = readSaved();
    SURVEYS.forEach((survey) => {
      const option = document.createElement('option');
      option.value = survey.id;
      option.textContent = survey.name;
      $('survey-select').append(option);
    });
    const credits = $('source-credits');
    SURVEYS.forEach((s) => {
      const a = document.createElement('a');
      a.textContent = `${s.name} ↗`;
      a.href = s.source;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      credits.append(a);
    });
    state.selected = state.targets[0];
    showCard(state.selected);
    renderList();
    bindControls();
    $('startup-message').textContent = '打开欧几里得北天深场…';
    await withTimeout(A.init, 15000);
    const shared = readSharedView();
    if (shared?.filter) {
      state.catalogFilter = shared.filter;
      syncFilterControls();
      renderList();
    }
    const initialSurvey = SURVEYS.find((s) => s.id === shared?.surveyId) || SURVEYS[0];
    // Explicit service URLs avoid a runtime dependency on the CDS discovery registry.
    state.sky = A.aladin('#sky', {
      survey: [],
      target: shared ? `${shared.ra} ${shared.dec}` : `${state.selected.ra} ${state.selected.dec}`,
      fov: shared?.fov || state.selected.fov,
      cooFrame: 'ICRSd',
      projection: 'SIN',
      showZoomControl: false,
      showLayersControl: false,
      showFullscreenControl: false,
      showSimbadPointerControl: false,
      showCooGridControl: false,
      showSettingsControl: false,
      showColorPickerControl: false,
      showShareControl: false,
      showFrame: false,
      showFov: false,
      showCooLocation: false,
      showProjectionControl: false,
      showContextMenu: false,
      showStatusBar: false,
      showReticle: false,
      gridOptions: { enabled: false, showLabels: true },
      log: false,
      samp: false,
      backgroundColor: 'rgb(3, 7, 8)',
    });
    state.sky.setFoVRange(0.0001, 180);
    state.annotations = new AnnotationLayers({
      sky: state.sky,
      entries,
      getFilter: () => state.catalogFilter,
      onSelect(entry) {
        state.selected = state.targetsById.get(entry.id) || annotationTarget(entry);
        showCard(state.selected);
        renderList();
      },
    });
    state.sky.on('positionChanged', updateCoordinates);
    state.sky.on('zoomChanged', updateCoordinates);
    state.sky.on('resizeChanged', updateCoordinates);
    state.sky.on('rotationChanged', updateCoordinates);
    state.ready = true;
    $('startup').hidden = true;
    if (shared) {
      const target = state.targetsById.get(shared.targetId);
      if (target) {
        state.selected = target;
        showCard(target);
        renderList();
      } else {
        clearCard();
      }
    } else {
      // Leave room for the on-sky names; a click opens the detailed reading card.
      $('object-card').hidden = true;
      $('reopen-card').hidden = false;
    }
    await chooseSurvey(initialSurvey.id);
    syncFilterControls();
    updateHistoryButton();
    updateCoordinates();
  } catch (error) {
    console.error(error);
    $('startup').hidden = false;
    $('startup').querySelector('h2').textContent = '这片天空暂时没有打开';
    $('startup-message').textContent =
      '请使用支持 WebGL 2 的新版浏览器，并通过本地服务地址打开。若关闭了硬件加速，可开启后重试。';
    $('startup-retry').hidden = false;
  }
}

start();

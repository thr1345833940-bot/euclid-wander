import { CATEGORY_INFO, filterTargets, formatDistance } from './targets.js';
import { angularDistance, validPosition } from './coordinates.js';
import { directoryDescription, queryCatalog } from './catalog-client.js';

const SETTINGS_KEY = 'euclid-wander.annotations.v1';

export class AnnotationLayers {
  constructor({ sky, entries, getFilter = () => ({}), onSelect }) {
    this.sky = sky;
    this.entries = entries;
    this.getFilter = getFilter;
    this.onSelect = onSelect;
    this.markers = new Map();
    this.remote = [];
    this.frame = null;
    this.queryTimer = null;
    this.queryController = null;
    this.querySequence = 0;
    this.lastQuery = null;
    this.selected = null;
    this.hovered = null;
    this.enabled = { nebula: true, galaxy: true, star: true, structure: true, other: false };
    this.showLabels = true;
    this.live = false;
    this.open = !matchMedia('(max-width: 640px)').matches;
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        for (const key of Object.keys(this.enabled))
          if (typeof saved.enabled?.[key] === 'boolean') this.enabled[key] = saved.enabled[key];
        if (typeof saved.showLabels === 'boolean') this.showLabels = saved.showLabels;
        if (typeof saved.open === 'boolean') this.open = saved.open;
      }
    } catch {
      /* Settings are optional; curated labels remain usable. */
    }
    this.root = document.getElementById('annotation-overlay');
    this.panel = document.getElementById('annotations-panel');
    this.toggle = document.getElementById('annotations-toggle');
    this.tooltip = document.getElementById('annotation-tooltip');
    this.buildPanel();
    this.toggle.addEventListener('click', () => this.setOpen(!this.open));
    this.root.addEventListener('pointerleave', () => this.hideTooltip());
    this.setOpen(this.open);
    this.schedule();
  }

  saveSettings() {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ enabled: this.enabled, showLabels: this.showLabels, open: this.open }),
      );
    } catch {
      /* Browsing works without storage. */
    }
  }

  buildPanel() {
    this.panel.replaceChildren();
    const heading = document.createElement('div');
    heading.className = 'annotations-heading';
    const title = document.createElement('h2');
    title.textContent = '名称图层';
    const close = document.createElement('button');
    close.textContent = '×';
    close.className = 'annotations-close';
    close.setAttribute('aria-label', '收起名称图层');
    close.addEventListener('click', () => this.setOpen(false));
    heading.append(title, close);
    const intro = document.createElement('p');
    intro.className = 'annotations-intro';
    intro.textContent = '多类可同时显示 · 悬停认识，点击细看';
    this.panel.append(heading, intro);
    this.rows = new Map();
    for (const [key, info] of Object.entries(CATEGORY_INFO)) {
      const row = document.createElement('label');
      row.className = 'annotation-layer-row';
      row.style.setProperty('--category-color', info.color);
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = this.enabled[key];
      input.setAttribute('aria-label', `显示${info.name}名称`);
      input.addEventListener('change', () => {
        this.enabled[key] = input.checked;
        this.saveSettings();
        this.schedule();
      });
      const symbol = document.createElement('span');
      symbol.className = 'annotation-layer-symbol';
      symbol.textContent = info.symbol;
      symbol.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.textContent = info.name;
      const count = document.createElement('small');
      count.className = 'annotation-count';
      count.title = '当前视野内的目标数 / 已收录的目标数';
      row.append(input, symbol, name, count);
      this.panel.append(row);
      this.rows.set(key, { row, input, count });
      if (key === 'other') row.hidden = true;
    }
    const textRow = document.createElement('label');
    textRow.className = 'annotation-text-toggle';
    const show = document.createElement('input');
    show.type = 'checkbox';
    show.checked = this.showLabels;
    show.setAttribute('aria-label', '显示文字名称');
    show.addEventListener('change', () => {
      this.showLabels = show.checked;
      this.saveSettings();
      this.schedule();
    });
    textRow.append(show, document.createTextNode('显示文字名称'));
    this.panel.append(textRow);
    const liveRow = document.createElement('label');
    liveRow.className = 'annotation-live-toggle';
    const live = document.createElement('input');
    live.type = 'checkbox';
    live.setAttribute('aria-label', '补充当前视野的 SIMBAD 目录目标');
    live.addEventListener('change', () => {
      this.live = live.checked;
      this.setLive(this.live);
    });
    const liveText = document.createElement('span');
    liveText.textContent = '补充 SIMBAD 目录目标';
    liveRow.append(live, liveText);
    this.panel.append(liveRow);
    this.status = document.createElement('p');
    this.status.className = 'annotation-status';
    this.status.setAttribute('aria-live', 'polite');
    this.status.textContent = `已收录 ${this.entries.length} 个中文精选目标`;
    this.panel.append(this.status);
    this.visibleNote = document.createElement('p');
    this.visibleNote.className = 'annotation-visible-note';
    this.panel.append(this.visibleNote);
  }

  setOpen(open) {
    this.open = open;
    this.panel.hidden = !open;
    this.toggle.setAttribute('aria-expanded', String(open));
    this.saveSettings();
    this.schedule();
  }

  setSelected(id) {
    this.selected = id || null;
    this.schedule();
  }

  schedule() {
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.render();
    });
  }

  viewChanged() {
    this.hideTooltip();
    this.schedule();
    if (!this.live) return;
    clearTimeout(this.queryTimer);
    // Cancel immediately so an old region cannot appear during the debounce.
    this.querySequence += 1;
    this.queryController?.abort();
    this.queryTimer = setTimeout(() => this.queryRegion(), 650);
  }

  allEntries() {
    const local = this.entries;
    const external = this.remote.filter(
      (r) =>
        !local.some(
          (c) => c.category === r.category && angularDistance(c.ra, c.dec, r.ra, r.dec) < 0.001,
        ),
    );
    return [...local, ...external];
  }

  markerFor(entry) {
    let marker = this.markers.get(entry.id);
    if (marker) {
      marker.entry = entry;
      return marker;
    }
    const button = document.createElement('button');
    button.className = `sky-annotation annotation-${entry.category}`;
    button.style.setProperty('--category-color', CATEGORY_INFO[entry.category].color);
    button.setAttribute(
      'aria-label',
      `查看${entry.name}，${entry.subtype || CATEGORY_INFO[entry.category].name}`,
    );
    button.setAttribute('aria-describedby', 'annotation-tooltip');
    button.dataset.annotationId = entry.id;
    const dot = document.createElement('span');
    dot.className = 'annotation-dot';
    dot.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'annotation-name';
    text.textContent = entry.name;
    button.append(dot, text);
    marker = { button, text, entry };
    button.addEventListener('pointerenter', () => this.showTooltip(marker.entry, button));
    button.addEventListener('pointerleave', () => this.hideTooltip());
    button.addEventListener('focus', () => this.showTooltip(marker.entry, button));
    button.addEventListener('blur', () => this.hideTooltip());
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      this.hideTooltip();
      if (matchMedia('(max-width: 640px)').matches) this.setOpen(false);
      this.onSelect(marker.entry);
    });
    this.root.append(button);
    this.markers.set(entry.id, marker);
    return marker;
  }

  render() {
    const bounds = this.root.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const all = filterTargets(this.allEntries(), this.getFilter());
    const total = Object.fromEntries(Object.keys(CATEGORY_INFO).map((k) => [k, 0]));
    const visible = { ...total };
    const items = [];
    for (const entry of all) {
      if (!CATEGORY_INFO[entry.category]) continue;
      total[entry.category] += 1;
      const p = this.sky.world2pix(entry.ra, entry.dec);
      if (
        !p ||
        !p.every(Number.isFinite) ||
        p[0] < 8 ||
        p[0] > bounds.width - 8 ||
        p[1] < 45 ||
        p[1] > bounds.height - 30
      )
        continue;
      visible[entry.category] += 1;
      if (this.enabled[entry.category]) items.push({ entry, x: p[0], y: p[1] });
    }
    const occupied = [];
    for (const selector of [
      '.object-card',
      '.reopen-card',
      '.layer-panel',
      '.map-tools',
      '.map-topline',
      '.save-button',
      '#annotations-panel',
    ]) {
      const element = document.querySelector(selector);
      if (!element || element.hidden || getComputedStyle(element).display === 'none') continue;
      const r = element.getBoundingClientRect();
      occupied.push({
        left: r.left - bounds.left - 5,
        right: r.right - bounds.left + 5,
        top: r.top - bounds.top - 5,
        bottom: r.bottom - bounds.top + 5,
      });
    }
    const intersects = (a, b) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    items.sort(
      (a, b) =>
        Number(b.entry.id === this.selected) - Number(a.entry.id === this.selected) ||
        Number(b.entry.curated) - Number(a.entry.curated) ||
        (b.entry.references || 0) - (a.entry.references || 0),
    );
    const displayed = new Set();
    const allIds = new Set(all.map((entry) => entry.id));
    let labels = 0;
    for (const item of items) {
      const { entry, x, y } = item;
      const marker = this.markerFor(entry);
      marker.button.hidden = false;
      marker.button.style.left = `${x}px`;
      marker.button.style.top = `${y}px`;
      marker.button.classList.toggle('is-selected', entry.id === this.selected);
      const textWidth = Math.min(
        225,
        [...entry.name].reduce((sum, c) => sum + (c.charCodeAt(0) > 255 ? 12 : 6.8), 0) + 14,
      );
      const candidates = [
        { left: x + 11, right: x + textWidth + 11, alignLeft: false },
        { left: x - textWidth - 11, right: x - 11, alignLeft: true },
      ].map((rect) => ({ ...rect, top: y - 10, bottom: y + 13 }));
      const placement =
        this.showLabels &&
        labels < 45 &&
        candidates.find(
          (rect) =>
            rect.left > 8 &&
            rect.right < bounds.width - 15 &&
            !occupied.some((other) => intersects(rect, other)),
        );
      marker.text.hidden = !placement;
      marker.button.classList.toggle('label-left', Boolean(placement?.alignLeft));
      if (placement) {
        occupied.push(placement);
        labels += 1;
      }
      displayed.add(entry.id);
    }
    for (const [id, marker] of this.markers) {
      if (!displayed.has(id)) marker.button.hidden = true;
      // Retire markers from previous remote regions rather than accumulating DOM.
      if (!allIds.has(id)) {
        marker.button.remove();
        this.markers.delete(id);
      }
    }
    for (const [key, row] of this.rows) {
      row.count.textContent = `${visible[key]} / ${total[key]}`;
      if (key === 'other') row.row.hidden = !this.live;
    }
    const enabledCount = Object.values(this.enabled).filter(Boolean).length;
    this.toggle.querySelector('span').textContent = `名称图层 · ${enabledCount}`;
    this.visibleNote.textContent = `当前视野 ${items.length} 个标记 · 显示 ${labels} 个名称`;
    if (!items.length) this.visibleNote.textContent += '。可搜索精选天体，或开启目录补充。';
    if (this.hovered && !displayed.has(this.hovered)) this.hideTooltip();
  }

  showTooltip(entry, button) {
    this.hovered = entry.id;
    this.tooltip.replaceChildren();
    const category = document.createElement('span');
    category.className = 'tooltip-category';
    category.style.color = CATEGORY_INFO[entry.category].color;
    category.textContent = `${CATEGORY_INFO[entry.category].name} · ${entry.curated ? '中文精选' : 'SIMBAD 目录'}`;
    const name = document.createElement('h3');
    name.textContent = entry.name;
    const subtype = document.createElement('p');
    subtype.className = 'tooltip-subtype';
    subtype.textContent = entry.subtype || '';
    const summary = document.createElement('p');
    summary.textContent = entry.summary || directoryDescription(entry);
    this.tooltip.append(category, name, subtype, summary);
    if (Number.isFinite(entry.distancePc)) {
      const distance = document.createElement('small');
      distance.textContent = `距离：${formatDistance(entry)}${entry.distanceQuality === 'approximate' ? '（近似）' : ''}`;
      this.tooltip.append(distance);
    }
    if (entry.positionNote && entry.category === 'structure') {
      const note = document.createElement('p');
      note.className = 'tooltip-position';
      note.textContent = entry.positionNote;
      this.tooltip.append(note);
    }
    const coordinates = document.createElement('small');
    coordinates.textContent = `RA ${entry.ra.toFixed(4)}° · DEC ${entry.dec >= 0 ? '+' : ''}${entry.dec.toFixed(4)}°`;
    const hint = document.createElement('small');
    hint.className = 'tooltip-hint';
    hint.textContent = '点击展开资料与来源 ↗';
    this.tooltip.append(coordinates, hint);
    this.tooltip.hidden = false;
    const area = this.root.getBoundingClientRect(),
      point = button.getBoundingClientRect();
    const width = this.tooltip.offsetWidth,
      height = this.tooltip.offsetHeight;
    let x = point.left - area.left + 20,
      y = point.top - area.top + 22;
    if (x + width > area.width - 14) x = point.left - area.left - width - 15;
    if (y + height > area.height - 40) y = point.top - area.top - height - 15;
    this.tooltip.style.left = `${Math.max(12, Math.min(x, area.width - width - 12))}px`;
    this.tooltip.style.top = `${Math.max(52, Math.min(y, area.height - height - 35))}px`;
  }

  hideTooltip() {
    this.hovered = null;
    this.tooltip.hidden = true;
  }

  setLive(enabled) {
    this.querySequence += 1;
    this.queryController?.abort();
    clearTimeout(this.queryTimer);
    this.lastQuery = null;
    this.remote = [];
    if (!enabled) {
      this.status.textContent = `已收录 ${this.entries.length} 个中文精选目标`;
      this.schedule();
      return;
    }
    this.queryRegion();
  }

  async queryRegion() {
    if (!this.live) return;
    const [ra, dec] = this.sky.getRaDec();
    const fov = this.sky.getFov();
    const radius = Math.hypot(fov[0], fov[1]) / 2;
    if (radius > 1.5) {
      this.remote = [];
      this.lastQuery = null;
      this.status.textContent = '放大到更小的视野后，可补充附近目录目标。';
      this.schedule();
      return;
    }
    if (
      this.lastQuery &&
      angularDistance(ra, dec, this.lastQuery.ra, this.lastQuery.dec) < radius * 0.06 &&
      Math.abs(radius / this.lastQuery.radius - 1) < 0.05
    )
      return;
    const sequence = ++this.querySequence;
    this.queryController?.abort();
    this.queryController = new AbortController();
    const controller = this.queryController;
    const timer = setTimeout(() => controller.abort(), 15000);
    this.status.textContent = '正在读取附近的 SIMBAD 目录…';
    try {
      const result = await queryCatalog(
        {
          ra: Number(ra.toFixed(5)) % 360,
          dec: Number(dec.toFixed(5)),
          radius: Number(Math.max(0.002, radius).toFixed(5)),
        },
        controller.signal,
      );
      if (sequence !== this.querySequence || !this.live) return;
      this.remote = result.objects
        .filter((e) => Object.hasOwn(CATEGORY_INFO, e.category) && validPosition(e.ra, e.dec))
        .map((e) => ({ ...e, curated: false }));
      this.lastQuery = { ra, dec, radius };
      this.status.textContent = `${result.cached ? '缓存' : 'SIMBAD'}补充 ${result.objects.length} 个${result.truncated ? '（已达本次上限）' : ''} · 优先参考文献较多的目标`;
      this.schedule();
    } catch {
      if (sequence !== this.querySequence || !this.live) return;
      this.remote = [];
      this.lastQuery = null;
      this.status.textContent = 'SIMBAD 暂未响应。仍可浏览中文精选标注。';
      this.schedule();
    } finally {
      clearTimeout(timer);
    }
  }
}

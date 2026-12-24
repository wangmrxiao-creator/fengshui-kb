/**
 * 堪舆精读 · 随身罗盘与核心速查工具箱（零外部依赖 ES Module）
 */

const MAJOR_BOUNDARIES = [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5];
const MINOR_BOUNDARIES = Array.from({ length: 24 }, (_, i) => i * 15 + 7.5).filter(
  (b) => !MAJOR_BOUNDARIES.includes(b)
);

const TRIGRAM_DIRS = {
  坎: '北',
  艮: '东北',
  震: '东',
  巽: '东南',
  离: '南',
  坤: '西南',
  兑: '西',
  乾: '西北'
};

const QUICK_DIRECTIONS = [
  { label: '北', deg: 0 },
  { label: '东北', deg: 45 },
  { label: '东', deg: 90 },
  { label: '东南', deg: 135 },
  { label: '南', deg: 180 },
  { label: '西南', deg: 225 },
  { label: '西', deg: 270 },
  { label: '西北', deg: 315 }
];

// 工具页局部状态
let activeSubtool = 'compass'; // 'compass' | 'heluo' | 'ganzhi' | 'cheatsheet'
let compassMode = 'facing'; // 'facing' | 'sitting'
let rawHeadingDeg = 180; // 默认朝南 180°（坐子向午）
let showRenpan = false;
let showTianpan = false;
let sensorActive = false;
let sensorListener = null;
let sensorTimeoutId = null;
let lifecycleBound = false;

let heluoTab = 'luoshu'; // 'luoshu' | 'xiantian' | 'hetu'
let selectedLuoshuId = 'ht-qian';
let selectedXiantianId = 'xt-qian';

let selectedWuxing = '木';
let ganzhiTab = 'branches'; // 'stems' | 'branches'
let selectedStem = '壬';
let selectedBranch = '亥';

let clozeEnabled = false;
let revealedClozeKeys = new Set();

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** 规范化任意角度至 [0, 360) */
export function normalizeDeg(deg) {
  const n = Number(deg);
  if (!Number.isFinite(n)) return 0;
  return ((n % 360) + 360) % 360;
}

/** 安全格式化角度（避免 359.96 被四舍五入为 360.0） */
function formatDeg(deg) {
  const rounded = (Math.round(normalizeDeg(deg) * 10) / 10) % 360;
  return `${rounded.toFixed(1)}°`;
}

/** 计算圆周上两点最短角距 */
function angularDistance(a, b) {
  const diff = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return Math.min(diff, 360 - diff);
}

/** 格式化区间文本 */
function formatRange(start, end) {
  return `${start.toFixed(1)}°–${end.toFixed(1)}°`;
}

/** 判定空亡状态（大空亡 ±1.5°，小空亡 ±1.0°） */
function detectKongwang(deg) {
  const d = normalizeDeg(deg);
  for (const b of MAJOR_BOUNDARIES) {
    const dist = angularDistance(d, b);
    if (dist <= 1.5) {
      return {
        level: 'major',
        label: '大空亡（出卦预警）',
        boundaryDeg: b,
        distance: Number(dist.toFixed(2)),
        desc: `距八卦交界线 ${b}° 仅 ${dist.toFixed(1)}°。传统立向极忌压在卦界，建议微调 2° 以上避开。`
      };
    }
  }
  for (const b of MINOR_BOUNDARIES) {
    const dist = angularDistance(d, b);
    if (dist <= 1.0) {
      return {
        level: 'minor',
        label: '小空亡（骑缝提示）',
        boundaryDeg: b,
        distance: Number(dist.toFixed(2)),
        desc: `距同卦山界线 ${b}° 仅 ${dist.toFixed(1)}°。古人视为气场驳杂，实操中多留出角度容差。`
      };
    }
  }
  return {
    level: 'none',
    label: '正线（未压空亡）',
    boundaryDeg: null,
    distance: null,
    desc: '当前度数落在单山内部，未压八卦或山界分缝线。'
  };
}

/** 检查偏置盘上是否恰压在山界 ±0.5° 附近 */
function needleSeamNote(deg, offset) {
  const shifted = normalizeDeg(deg + offset);
  const rem = shifted % 15;
  return rem <= 0.5 || rem >= 14.5 ? '（临缝）' : '';
}

/**
 * 根据输入角度与测量模式换算坐山、朝向、大小空亡与三盘三针读数
 * mountains 必须按地盘正针顺时针排列且 index 0 为「子」(中心 0°)
 */
export function analyzeHeading(rawDeg, mode, mountains) {
  const inputDeg = normalizeDeg(rawDeg);
  const facingDeg = mode === 'sitting' ? normalizeDeg(inputDeg + 180) : inputDeg;
  const sittingDeg = mode === 'sitting' ? inputDeg : normalizeDeg(inputDeg + 180);

  const diIndex = (d) => Math.floor(((normalizeDeg(d) + 7.5) % 360) / 15);
  const renIndex = (d) => Math.floor(((normalizeDeg(d) + 15) % 360) / 15);
  const tianIndex = (d) => Math.floor((normalizeDeg(d) % 360) / 15);

  const sitting = mountains[diIndex(sittingDeg)];
  const facing = mountains[diIndex(facingDeg)];
  const kongwang = detectKongwang(facingDeg);

  const threeNeedles = {
    deg: inputDeg,
    dipan: mountains[diIndex(inputDeg)],
    renpan: mountains[renIndex(inputDeg)],
    tianpan: mountains[tianIndex(inputDeg)],
    renSeam: needleSeamNote(inputDeg, 15),
    tianSeam: needleSeamNote(inputDeg, 0)
  };

  return {
    inputDeg,
    mode,
    facingDeg,
    sittingDeg,
    sitting,
    facing,
    sittingModernDir: TRIGRAM_DIRS[sitting.trigram] || sitting.direction,
    facingModernDir: TRIGRAM_DIRS[facing.trigram] || facing.direction,
    kongwang,
    threeNeedles
  };
}

/** 绘制动态 SVG 模拟罗盘 */
function buildCompassSvg(mountains, info) {
  const cx = 160;
  const cy = 160;
  const rOuter = 148;
  const rBaguaOuter = 142;
  const rBaguaInner = 114;
  const rShanInner = 74;
  const rExtraRing = 60;
  const baguaOrder = ['坎', '艮', '震', '巽', '离', '坤', '兑', '乾'];

  const polar = (r, deg) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  };

  const sectorPath = (r1, r2, a1, a2) => {
    const [x1, y1] = polar(r2, a1);
    const [x2, y2] = polar(r2, a2);
    const [x3, y3] = polar(r1, a2);
    const [x4, y4] = polar(r1, a1);
    return `M${x1.toFixed(1)},${y1.toFixed(1)} A${r2},${r2} 0 0,1 ${x2.toFixed(1)},${y2.toFixed(1)} L${x3.toFixed(1)},${y3.toFixed(1)} A${r1},${r1} 0 0,0 ${x4.toFixed(1)},${y4.toFixed(1)} Z`;
  };

  const baguaSvg = baguaOrder
    .map((name, i) => {
      const start = i * 45 - 22.5;
      const end = start + 45;
      const mid = i * 45;
      const [lx, ly] = polar((rBaguaOuter + rBaguaInner) / 2, mid);
      const isFacing = info.facing.trigram === name;
      const isSitting = info.sitting.trigram === name;
      const fill = isFacing
        ? 'var(--primary-soft)'
        : isSitting
          ? 'var(--secondary-soft)'
          : 'transparent';
      return `
        <path d="${sectorPath(rBaguaInner, rBaguaOuter, start, end)}" fill="${fill}" stroke="var(--border)" stroke-width="0.9"/>
        <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="11.5" font-weight="700" fill="${isFacing ? 'var(--primary)' : isSitting ? 'var(--secondary)' : 'var(--muted)'}" transform="rotate(${mid}, ${lx.toFixed(1)}, ${ly.toFixed(1)})">${escapeHtml(name)}</text>`;
    })
    .join('');

  const shanSvg = mountains
    .map((m) => {
      const start = m.center - 7.5;
      const end = m.center + 7.5;
      const [lx, ly] = polar((rBaguaInner + rShanInner) / 2, m.center);
      const isFacing = info.facing.name === m.name;
      const isSitting = info.sitting.name === m.name;
      const fill = isFacing
        ? 'var(--primary)'
        : isSitting
          ? 'var(--secondary)'
          : m.yuanLong === '天元龙'
            ? 'var(--surface-alt)'
            : 'var(--surface)';
      const textFill = isFacing || isSitting ? '#fffdf8' : 'var(--text)';
      return `
        <path d="${sectorPath(rShanInner, rBaguaInner, start, end)}" fill="${fill}" stroke="var(--border)" stroke-width="0.7"/>
        <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="12" font-weight="${isFacing || isSitting ? '700' : '600'}" fill="${textFill}" transform="rotate(${m.center}, ${lx.toFixed(1)}, ${ly.toFixed(1)})">${escapeHtml(m.name)}</text>`;
    })
    .join('');

  const renSvg = showRenpan
    ? `<g transform="rotate(-7.5, ${cx}, ${cy})">
        ${mountains
          .map((m) => {
            const [x1, y1] = polar(rExtraRing, m.center - 7.5);
            const [x2, y2] = polar(rShanInner, m.center - 7.5);
            return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--warn)" stroke-width="1" stroke-dasharray="2,2"/>`;
          })
          .join('')}
        <circle cx="${cx}" cy="${cy}" r="${rExtraRing}" fill="none" stroke="var(--warn)" stroke-width="1" opacity="0.85"/>
      </g>`
    : '';

  const tianSvg = showTianpan
    ? `<g transform="rotate(7.5, ${cx}, ${cy})">
        ${mountains
          .map((m) => {
            const [x1, y1] = polar(rExtraRing - 10, m.center - 7.5);
            const [x2, y2] = polar(rExtraRing, m.center - 7.5);
            return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--tianpan-color)" stroke-width="1.1"/>`;
          })
          .join('')}
        <circle cx="${cx}" cy="${cy}" r="${rExtraRing - 10}" fill="none" stroke="var(--tianpan-color)" stroke-width="1" opacity="0.9"/>
      </g>`
    : '';

  return `
    <svg class="compass-svg" viewBox="0 0 320 320" role="img" aria-label="模拟罗盘：坐${escapeHtml(info.sitting.name)}向${escapeHtml(info.facing.name)}">
      <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="var(--surface)" stroke="var(--primary)" stroke-width="2.5"/>
      <g transform="rotate(${-info.facingDeg}, ${cx}, ${cy})">
        ${baguaSvg}
        ${shanSvg}
        ${renSvg}
        ${tianSvg}
      </g>
      <circle cx="${cx}" cy="${cy}" r="34" fill="var(--surface)" stroke="var(--border)" stroke-width="1.5"/>
      <line x1="${cx}" y1="10" x2="${cx}" y2="${cy - 34}" stroke="var(--primary)" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="${cx}" y1="${cy + 34}" x2="${cx}" y2="310" stroke="var(--secondary)" stroke-width="2" stroke-dasharray="4,3" stroke-linecap="round"/>
      <polygon points="${cx},4 ${cx - 6},16 ${cx + 6},16" fill="var(--primary)"/>
      <circle cx="${cx}" cy="${cy}" r="24" fill="none" stroke="var(--primary)" stroke-width="0.9" opacity="0.5"/>
      <text x="${cx}" y="${cy - 6}" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="800" fill="var(--primary)">向 ${escapeHtml(info.facing.name)}</text>
      <text x="${cx}" y="${cy + 10}" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="var(--secondary)">坐 ${escapeHtml(info.sitting.name)}</text>
    </svg>`;
}

/** 停止手机指南针监听并清理超时定时器 */
export function stopCompassSensor() {
  if (sensorTimeoutId !== null) {
    clearTimeout(sensorTimeoutId);
    sensorTimeoutId = null;
  }
  if (sensorListener && typeof window !== 'undefined') {
    window.removeEventListener('deviceorientationabsolute', sensorListener, true);
    window.removeEventListener('deviceorientation', sensorListener, true);
  }
  sensorListener = null;
  sensorActive = false;
}

function bindLifecycleAutoStop() {
  if (lifecycleBound || typeof window === 'undefined' || typeof document === 'undefined') return;
  lifecycleBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && sensorActive) stopCompassSensor();
  });
  window.addEventListener('pagehide', () => {
    if (sensorActive) stopCompassSensor();
  });
}

/** 渲染「工具」Tab 总入口 */
export function renderToolsView(containerEl, bundle, helpers = {}) {
  bindLifecycleAutoStop();
  const { showToast = () => {} } = helpers;
  const rt = bundle.referenceTools;

  const subtabs = `
    <div class="subtabs subtabs-4" role="tablist">
      <button type="button" class="subtab ${activeSubtool === 'compass' ? 'active' : ''}" data-stool="compass">模拟罗盘</button>
      <button type="button" class="subtab ${activeSubtool === 'heluo' ? 'active' : ''}" data-stool="heluo">河洛八卦</button>
      <button type="button" class="subtab ${activeSubtool === 'ganzhi' ? 'active' : ''}" data-stool="ganzhi">五行干支</button>
      <button type="button" class="subtab ${activeSubtool === 'cheatsheet' ? 'active' : ''}" data-stool="cheatsheet">注音口诀</button>
    </div>`;

  let bodyHtml = '';
  if (activeSubtool === 'compass') bodyHtml = renderCompassShell(rt);
  else if (activeSubtool === 'heluo') bodyHtml = renderHeluoPanel(rt);
  else if (activeSubtool === 'ganzhi') bodyHtml = renderGanzhiPanel(rt);
  else bodyHtml = renderCheatsheetPanel(rt);

  containerEl.innerHTML = subtabs + bodyHtml;

  containerEl.querySelectorAll('[data-stool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.stool !== 'compass') stopCompassSensor();
      activeSubtool = btn.dataset.stool;
      renderToolsView(containerEl, bundle, helpers);
    });
  });

  if (activeSubtool === 'compass') {
    updateCompassDynamicUI(containerEl, rt);
    bindCompassEvents(containerEl, bundle, helpers, showToast);
  } else if (activeSubtool === 'heluo') {
    bindHeluoEvents(containerEl, bundle, helpers);
  } else if (activeSubtool === 'ganzhi') {
    bindGanzhiEvents(containerEl, bundle, helpers);
  } else {
    bindCheatsheetEvents(containerEl, bundle, helpers);
  }
}

/* ==================== 子工具 1：模拟罗盘（局部增量更新，拖动不断触） ==================== */
function renderCompassShell(rt) {
  const info = analyzeHeading(rawHeadingDeg, compassMode, rt.mountains);
  return `
    <div class="card">
      <div class="compass-mode-row">
        <button type="button" class="chip ${compassMode === 'facing' ? 'active' : ''}" data-cmode="facing">测朝向度数（推荐）</button>
        <button type="button" class="chip ${compassMode === 'sitting' ? 'active' : ''}" data-cmode="sitting">测坐山度数</button>
      </div>
      <div class="compass-input-row">
        <label for="headingInput" id="headingLabel" class="muted" style="font-size:12.5px;white-space:nowrap">${compassMode === 'facing' ? '朝向' : '坐山'}角度</label>
        <input id="headingInput" type="number" inputmode="decimal" min="0" max="359.9" step="0.5" value="${(Math.round(info.inputDeg * 10) / 10 % 360).toFixed(1)}" class="heading-num-input">
        <span class="muted" style="font-size:14px">°</span>
        <button type="button" class="btn btn-sm ${sensorActive ? 'btn-secondary' : ''}" id="btnToggleSensor">${sensorActive ? '停止感应' : '读取指南针'}</button>
      </div>
      <input id="headingRange" type="range" min="0" max="359.5" step="0.5" value="${info.inputDeg}" class="heading-range" aria-label="拖动调整角度">
      <div class="chip-scroll" id="compassQuickChips" style="margin-bottom:4px">
        ${QUICK_DIRECTIONS.map(
          (q) => `<button type="button" class="chip" data-quick-deg="${q.deg}">${escapeHtml(q.label)} ${q.deg}°</button>`
        ).join('')}
      </div>
      <div class="compass-wrap">
        <div class="compass-legend" id="compassLegend"></div>
        <div id="compassSvgMount" style="width:100%;display:flex;justify-content:center"></div>
        <div class="overlay-toggles">
          <label class="toggle-chip"><input type="checkbox" id="chkRenpan" ${showRenpan ? 'checked' : ''}> 人盘虚线(-7.5° 消砂)</label>
          <label class="toggle-chip"><input type="checkbox" id="chkTianpan" ${showTianpan ? 'checked' : ''}> 天盘刻线(+7.5° 纳水)</label>
        </div>
      </div>
    </div>
    <div class="card" id="compassResultCard"></div>
    <div class="card" id="compassNeedlesCard"></div>`;
}

/** 仅刷新动态区域，绝不重建滑块和输入框 DOM */
function updateCompassDynamicUI(containerEl, rt) {
  const info = analyzeHeading(rawHeadingDeg, compassMode, rt.mountains);
  const kwClass = info.kongwang.level === 'major' ? 'major' : info.kongwang.level === 'minor' ? 'minor' : 'none';

  const input = containerEl.querySelector('#headingInput');
  if (input && document.activeElement !== input) {
    input.value = ((Math.round(info.inputDeg * 10) / 10) % 360).toFixed(1);
  }
  const range = containerEl.querySelector('#headingRange');
  if (range && document.activeElement !== range) {
    range.value = String(info.inputDeg);
  }
  const label = containerEl.querySelector('#headingLabel');
  if (label) label.textContent = `${compassMode === 'facing' ? '朝向' : '坐山'}角度`;

  const btnSensor = containerEl.querySelector('#btnToggleSensor');
  if (btnSensor) {
    btnSensor.textContent = sensorActive ? '停止感应' : '读取指南针';
    btnSensor.classList.toggle('btn-secondary', sensorActive);
  }

  containerEl.querySelectorAll('[data-cmode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cmode === compassMode);
  });
  containerEl.querySelectorAll('[data-quick-deg]').forEach((btn) => {
    btn.classList.toggle('active', angularDistance(info.inputDeg, Number(btn.dataset.quickDeg)) < 0.5);
  });

  const legend = containerEl.querySelector('#compassLegend');
  if (legend) {
    legend.textContent = `▲ 顶红线 = 朝向（${formatDeg(info.facingDeg)}）　┆ 底绿线 = 坐山（${formatDeg(info.sittingDeg)}）`;
  }

  const svgMount = containerEl.querySelector('#compassSvgMount');
  if (svgMount) {
    svgMount.innerHTML = buildCompassSvg(rt.mountains, info);
  }

  const resultCard = containerEl.querySelector('#compassResultCard');
  if (resultCard) {
    resultCard.innerHTML = `
      <div class="heading-result-hero">
        <div class="heading-main">坐${escapeHtml(info.sitting.name)}向${escapeHtml(info.facing.name)}</div>
        <div class="muted" style="font-size:13.5px;margin-top:2px">坐${escapeHtml(info.sittingModernDir)}朝${escapeHtml(info.facingModernDir)}</div>
      </div>
      <div class="kw-banner ${kwClass}">
        <strong>${escapeHtml(info.kongwang.label)}</strong>
        <div style="font-size:12.5px;margin-top:3px">${escapeHtml(info.kongwang.desc)}</div>
      </div>
      <div class="sf-grid">
        <div class="sf-box">
          <div class="sf-kicker">坐山（${formatDeg(info.sittingDeg)}）</div>
          <div class="sf-big">${escapeHtml(info.sitting.name)} <span class="muted" style="font-size:12px">${escapeHtml(info.sitting.pinyin)}</span></div>
          <div class="sf-meta">${escapeHtml(info.sitting.trigram)}卦 · ${escapeHtml(info.sitting.yuanLong)}</div>
          <div class="sf-meta">${escapeHtml(info.sitting.category)} · ${formatRange(info.sitting.start, info.sitting.end)}</div>
        </div>
        <div class="sf-box">
          <div class="sf-kicker">朝向（${formatDeg(info.facingDeg)}）</div>
          <div class="sf-big">${escapeHtml(info.facing.name)} <span class="muted" style="font-size:12px">${escapeHtml(info.facing.pinyin)}</span></div>
          <div class="sf-meta">${escapeHtml(info.facing.trigram)}卦 · ${escapeHtml(info.facing.yuanLong)}</div>
          <div class="sf-meta">${escapeHtml(info.facing.category)} · ${formatRange(info.facing.start, info.facing.end)}</div>
        </div>
      </div>`;
  }

  const needlesCard = containerEl.querySelector('#compassNeedlesCard');
  if (needlesCard) {
    needlesCard.innerHTML = `
      <h2 class="card-title">当前 ${formatDeg(info.threeNeedles.deg)} · 三盘三针同步读数</h2>
      <div class="table-wrap" style="margin:0">
        <table style="min-width:100%">
          <thead><tr><th>盘层</th><th>偏移</th><th>读数</th><th>用途</th></tr></thead>
          <tbody>
            <tr><td><strong>地盘正针</strong></td><td>0°</td><td><strong>${escapeHtml(info.threeNeedles.dipan.name)}</strong>（${escapeHtml(info.threeNeedles.dipan.trigram)}）</td><td>格龙立向</td></tr>
            <tr><td><strong>人盘中针</strong></td><td>左偏 7.5°</td><td><strong>${escapeHtml(info.threeNeedles.renpan.name)}</strong>（${escapeHtml(info.threeNeedles.renpan.trigram)}）${escapeHtml(info.threeNeedles.renSeam)}</td><td>消砂</td></tr>
            <tr><td><strong>天盘缝针</strong></td><td>右偏 7.5°</td><td><strong>${escapeHtml(info.threeNeedles.tianpan.name)}</strong>（${escapeHtml(info.threeNeedles.tianpan.trigram)}）${escapeHtml(info.threeNeedles.tianSeam)}</td><td>纳水</td></tr>
          </tbody>
        </table>
      </div>
      <p class="backup-hint" style="margin:10px 0 0">提示：钢筋混凝土室内、电器旁磁场干扰极大，测自家朝向建议在窗边/室外开阔处，或直接对照高德/百度卫星地图。</p>`;
  }
}

function bindCompassEvents(containerEl, bundle, helpers, showToast) {
  const rt = bundle.referenceTools;
  const refresh = () => updateCompassDynamicUI(containerEl, rt);

  containerEl.querySelectorAll('[data-cmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      compassMode = btn.dataset.cmode;
      refresh();
    });
  });

  const input = containerEl.querySelector('#headingInput');
  const range = containerEl.querySelector('#headingRange');
  const applyDeg = (val) => {
    if (!Number.isFinite(val)) return;
    rawHeadingDeg = normalizeDeg(val);
    if (range && document.activeElement !== range) range.value = String(rawHeadingDeg);
    refresh();
  };

  if (input) {
    input.addEventListener('change', () => {
      if (input.value.trim() === '') return;
      applyDeg(Number(input.value));
      input.value = ((Math.round(rawHeadingDeg * 10) / 10) % 360).toFixed(1);
    });
  }
  if (range) {
    range.addEventListener('input', () => {
      rawHeadingDeg = normalizeDeg(Number(range.value));
      if (input && document.activeElement !== input) {
        input.value = ((Math.round(rawHeadingDeg * 10) / 10) % 360).toFixed(1);
      }
      refresh();
    });
  }

  containerEl.querySelectorAll('[data-quick-deg]').forEach((btn) => {
    btn.addEventListener('click', () => applyDeg(Number(btn.dataset.quickDeg)));
  });

  const chkRen = containerEl.querySelector('#chkRenpan');
  if (chkRen) {
    chkRen.addEventListener('change', () => {
      showRenpan = chkRen.checked;
      refresh();
    });
  }
  const chkTian = containerEl.querySelector('#chkTianpan');
  if (chkTian) {
    chkTian.addEventListener('change', () => {
      showTianpan = chkTian.checked;
      refresh();
    });
  }

  const btnSensor = containerEl.querySelector('#btnToggleSensor');
  if (btnSensor) {
    btnSensor.addEventListener('click', async () => {
      if (sensorActive) {
        stopCompassSensor();
        showToast('已停止指南针感应');
        refresh();
        return;
      }
      if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
        showToast('当前设备不支持指南针传感器，可手动输入度数');
        return;
      }
      try {
        if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
          const res = await window.DeviceOrientationEvent.requestPermission();
          if (res !== 'granted') {
            showToast('未获得方向传感器权限');
            return;
          }
        }
        let received = false;
        let hasAbsolute = false;
        let lastUpdate = 0;
        sensorListener = (e) => {
          const isAbsEvent = e.type === 'deviceorientationabsolute' || e.absolute === true;
          if (hasAbsolute && !isAbsEvent) return;
          const now = Date.now();
          if (now - lastUpdate < 160) return;

          let heading = null;
          if (Number.isFinite(e.webkitCompassHeading)) {
            heading = e.webkitCompassHeading;
          } else if (Number.isFinite(e.alpha)) {
            heading = (360 - e.alpha) % 360;
          }
          if (heading === null || !Number.isFinite(heading)) return;
          if (isAbsEvent) hasAbsolute = true;
          received = true;
          lastUpdate = now;
          rawHeadingDeg = normalizeDeg(Math.round(heading * 2) / 2);
          if (activeSubtool === 'compass') refresh();
        };
        window.addEventListener('deviceorientationabsolute', sensorListener, true);
        window.addEventListener('deviceorientation', sensorListener, true);
        sensorActive = true;
        refresh();
        showToast('正在尝试读取指南针，请保持手机水平');
        sensorTimeoutId = setTimeout(() => {
          sensorTimeoutId = null;
          if (sensorActive && !received) {
            stopCompassSensor();
            if (activeSubtool === 'compass') refresh();
            showToast('未检测到有效磁力数据，请手动输入或使用卫星地图');
          }
        }, 1800);
      } catch {
        stopCompassSensor();
        refresh();
        showToast('无法启用指南针传感器，请手动输入度数');
      }
    });
  }
}

/* ==================== 子工具 2：河洛八卦交互图 ==================== */
function renderHeluoPanel(rt) {
  const modeChips = `
    <div class="chip-scroll">
      <button type="button" class="chip ${heluoTab === 'luoshu' ? 'active' : ''}" data-htab="luoshu">后天 + 洛书九宫（用）</button>
      <button type="button" class="chip ${heluoTab === 'xiantian' ? 'active' : ''}" data-htab="xiantian">先天八卦（体）</button>
      <button type="button" class="chip ${heluoTab === 'hetu' ? 'active' : ''}" data-htab="hetu">河图生成数</button>
    </div>`;

  if (heluoTab === 'hetu') {
    const map = Object.fromEntries(rt.hetuItems.map((i) => [i.gridArea, i]));
    const cell = (item) => `
      <div class="hetu-cell">
        <div class="hetu-num">${escapeHtml(item.numbers)}</div>
        <div class="hetu-dir">${escapeHtml(item.position)} · ${escapeHtml(item.element)}</div>
        <div class="hetu-slogan">${escapeHtml(item.slogan)}</div>
      </div>`;
    return `
      ${modeChips}
      <div class="card">
        <div class="dir-banner">传统读图铁律：<strong>上南下北 · 左东右西</strong>（生数 + 5 = 成数）</div>
        <div class="hetu-cross">
          <div></div>${cell(map.south)}<div></div>
          ${cell(map.east)}${cell(map.center)}${cell(map.west)}
          <div></div>${cell(map.north)}<div></div>
        </div>
      </div>
      <div class="card">
        <h2 class="card-title">河图五方口诀明细</h2>
        ${rt.hetuItems
          .map(
            (item) => `<div class="kv-row"><span><strong>${escapeHtml(item.slogan)}</strong>（${escapeHtml(item.position)}）</span><span class="muted">${escapeHtml(item.sheng)}，${escapeHtml(item.cheng)}</span></div>`
          )
          .join('')}
      </div>`;
  }

  const isLuoshu = heluoTab === 'luoshu';
  const grid = isLuoshu ? rt.luoshuGrid : rt.xiantianGrid;
  const selId = isLuoshu ? selectedLuoshuId : selectedXiantianId;
  const selected = grid.find((g) => g.id === selId) || grid[0];

  const cellsHtml = grid
    .map(
      (g) => `
        <button type="button" class="palace-cell ${g.id === selected.id ? 'active' : ''}" data-palace-id="${escapeHtml(g.id)}">
          <div class="palace-num">${escapeHtml(g.number)}</div>
          <div class="palace-gua">${escapeHtml(g.symbol)} ${escapeHtml(g.trigram)}</div>
          <div class="palace-dir">${escapeHtml(g.direction)}</div>
        </button>`
    )
    .join('');

  const detailHtml = isLuoshu
    ? `
      <div class="kv-row"><span>方位 / 节令</span><strong>${escapeHtml(selected.direction)} · ${escapeHtml(selected.season)}</strong></div>
      <div class="kv-row"><span>自然象 / 家族 / 五行</span><strong>${escapeHtml(selected.nature)} · ${escapeHtml(selected.family)} · ${escapeHtml(selected.element)}</strong></div>
      <div class="kv-row"><span>管辖三山</span><strong>${escapeHtml(selected.mountains)}</strong></div>
      <p class="backup-hint" style="margin:10px 0 0"><strong>先后天互参：</strong>${escapeHtml(selected.xiantianCounterpart)}</p>`
    : `
      <div class="kv-row"><span>方位 / 先天序数</span><strong>${escapeHtml(selected.direction)} · ${escapeHtml(selected.number)}</strong></div>
      <div class="kv-row"><span>自然象 / 家族 / 五行</span><strong>${escapeHtml(selected.nature)} · ${escapeHtml(selected.family)} · ${escapeHtml(selected.element)}</strong></div>
      <div class="kv-row"><span>对称配对</span><strong>${escapeHtml(selected.pair)}</strong></div>
      <p class="backup-hint" style="margin:10px 0 0"><strong>演化说明：</strong>${escapeHtml(selected.note)}</p>`;

  return `
    ${modeChips}
    <div class="card">
      <div class="dir-banner">传统读图：<strong>上南下北 · 左东右西</strong>（点击任意宫位看详情）</div>
      <div class="palace-grid">${cellsHtml}</div>
      <div class="muted" style="font-size:11.5px;text-align:center;margin-top:8px">
        ${isLuoshu ? '洛书三阶幻方：横、竖、斜任意三数相加皆等于 15' : '先天八卦：乾南坤北、离东坎西，相对卦序之和皆等于 9'}
      </div>
    </div>
    <div class="card">
      <h2 class="card-title">${escapeHtml(selected.symbol)} ${escapeHtml(selected.trigram)}宫（${escapeHtml(selected.number)}）</h2>
      ${detailHtml}
    </div>`;
}

function bindHeluoEvents(containerEl, bundle, helpers) {
  const rerender = () => renderToolsView(containerEl, bundle, helpers);
  containerEl.querySelectorAll('[data-htab]').forEach((b) => {
    b.addEventListener('click', () => {
      heluoTab = b.dataset.htab;
      rerender();
    });
  });
  containerEl.querySelectorAll('[data-palace-id]').forEach((b) => {
    b.addEventListener('click', () => {
      if (heluoTab === 'luoshu') selectedLuoshuId = b.dataset.palaceId;
      else selectedXiantianId = b.dataset.palaceId;
      rerender();
    });
  });
}

/* ==================== 子工具 3：五行生克与干支速查 ==================== */
function renderGanzhiPanel(rt) {
  const wx = rt.wuxing.find((item) => item.name === selectedWuxing) || rt.wuxing[0];
  const wxBtns = rt.wuxing
    .map((item) => {
      let tag = '';
      let cls = '';
      if (item.name === wx.name) cls = 'active';
      else if (item.name === wx.generates) {
        cls = 'rel-gen';
        tag = '我生';
      } else if (item.name === wx.generatedBy) {
        cls = 'rel-genby';
        tag = '生我';
      } else if (item.name === wx.controls) {
        cls = 'rel-ctrl';
        tag = '我克';
      } else if (item.name === wx.controlledBy) {
        cls = 'rel-ctrlby';
        tag = '克我';
      }
      return `
        <button type="button" class="wx-btn ${cls}" data-wx="${escapeHtml(item.name)}">
          <strong>${escapeHtml(item.name)}</strong>
          <span>${tag || escapeHtml(item.direction)}</span>
        </button>`;
    })
    .join('');

  const seasonHtml = Object.entries(wx.seasonStatus)
    .map(([s, v]) => `<div class="season-box"><div class="muted" style="font-size:11px">${escapeHtml(s)}</div><strong>${escapeHtml(v)}</strong></div>`)
    .join('');

  let gzSection = '';
  if (ganzhiTab === 'stems') {
    const cur = rt.stems.find((s) => s.name === selectedStem) || rt.stems[0];
    gzSection = `
      <div class="gz-grid stems">
        ${rt.stems
          .map(
            (s) => `<button type="button" class="gz-btn ${s.name === cur.name ? 'active' : ''}" data-stem="${escapeHtml(s.name)}"><strong>${escapeHtml(s.name)}</strong><span>${escapeHtml(s.element)}</span></button>`
          )
          .join('')}
      </div>
      <div class="gz-detail">
        <div class="kv-row"><span><strong>${escapeHtml(cur.name)}（${escapeHtml(cur.pinyin)}）</strong></span><span class="pill primary">${escapeHtml(cur.yinyang)}${escapeHtml(cur.element)} · ${escapeHtml(cur.direction)}</span></div>
        <div class="kv-row"><span>天干五合</span><strong>${escapeHtml(cur.name)} — ${escapeHtml(cur.combineWith)} 合化${escapeHtml(cur.combineResult)}（${escapeHtml(cur.combineName)}）</strong></div>
      </div>`;
  } else {
    const cur = rt.branches.find((b) => b.name === selectedBranch) || rt.branches[0];
    gzSection = `
      <div class="gz-grid branches">
        ${rt.branches
          .map(
            (b) => `<button type="button" class="gz-btn ${b.name === cur.name ? 'active' : ''}" data-branch="${escapeHtml(b.name)}"><strong>${escapeHtml(b.name)}</strong><span>${escapeHtml(b.zodiac)}</span></button>`
          )
          .join('')}
      </div>
      <div class="gz-detail">
        <div class="kv-row"><span><strong>${escapeHtml(cur.name)}（${escapeHtml(cur.pinyin)}）· ${escapeHtml(cur.zodiac)}</strong></span><span class="pill primary">${escapeHtml(cur.yinyang)}${escapeHtml(cur.element)} · ${escapeHtml(cur.direction)}</span></div>
        <div class="kv-row"><span>节气月建</span><strong>${escapeHtml(cur.monthSolar)}</strong></div>
        <div class="kv-row"><span>对应时辰</span><strong>${escapeHtml(cur.hours)}</strong></div>
        <div class="kv-row"><span>地支三合局</span><strong>${escapeHtml(cur.sanhe)}</strong></div>
        <div class="kv-row"><span>地支六冲</span><strong>${escapeHtml(cur.name)} ↔ ${escapeHtml(cur.chong)} 冲</strong></div>
        <div class="kv-row"><span>地支六合</span><strong>${escapeHtml(cur.name)} — ${escapeHtml(cur.liuhe)}</strong></div>
      </div>`;
  }

  return `
    <div class="card">
      <h2 class="card-title">五行生克与五星峰（点击切换）</h2>
      <div class="wx-row">${wxBtns}</div>
      <div class="season-row">${seasonHtml}</div>
      <p class="backup-hint" style="margin:10px 0 0"><strong>形势派五星峰：</strong>${escapeHtml(wx.starPeak)}</p>
    </div>
    <div class="card">
      <div class="subtabs" style="grid-template-columns:1fr 1fr;margin-bottom:10px">
        <button type="button" class="subtab ${ganzhiTab === 'stems' ? 'active' : ''}" data-gztab="stems">十天干（点查五合）</button>
        <button type="button" class="subtab ${ganzhiTab === 'branches' ? 'active' : ''}" data-gztab="branches">十二地支（三合/六冲/六合）</button>
      </div>
      ${gzSection}
    </div>`;
}

function bindGanzhiEvents(containerEl, bundle, helpers) {
  const rerender = () => renderToolsView(containerEl, bundle, helpers);
  containerEl.querySelectorAll('[data-wx]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedWuxing = b.dataset.wx;
      rerender();
    });
  });
  containerEl.querySelectorAll('[data-gztab]').forEach((b) => {
    b.addEventListener('click', () => {
      ganzhiTab = b.dataset.gztab;
      rerender();
    });
  });
  containerEl.querySelectorAll('[data-stem]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedStem = b.dataset.stem;
      rerender();
    });
  });
  containerEl.querySelectorAll('[data-branch]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedBranch = b.dataset.branch;
      rerender();
    });
  });
}

/* ==================== 子工具 4：易错字注音与必背口诀 ==================== */
/** 使用占位符单遍替换，防止关键词碰撞破坏已生成 HTML 标签 */
function renderMnemonicText(m) {
  if (!clozeEnabled) return escapeHtml(m.text);
  const tokens = [];
  let text = String(m.text);
  for (const kw of m.clozeKeywords) {
    const idx = text.indexOf(kw);
    if (idx === -1) continue;
    const key = `${m.id}:${kw}`;
    const revealed = revealedClozeKeys.has(key);
    const tokenIdx = tokens.length;
    tokens.push(
      `<button type="button" class="cloze-chip ${revealed ? 'revealed' : ''}" data-cloze="${escapeHtml(key)}">${revealed ? escapeHtml(kw) : '点击揭晓'}</button>`
    );
    text = text.slice(0, idx) + `\u0000CLZ${tokenIdx}\u0000` + text.slice(idx + kw.length);
  }
  return escapeHtml(text).replace(/\u0000CLZ(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
}

function renderCheatsheetPanel(rt) {
  const groups = [...new Set(rt.pronunciations.map((p) => p.group))];
  const pronHtml = groups
    .map(
      (g) => `
        <div class="card">
          <h2 class="card-title">${escapeHtml(g)} · 易错字注音</h2>
          <div class="pron-grid">
            ${rt.pronunciations
              .filter((p) => p.group === g)
              .map(
                (p) => `
                  <div class="pron-card">
                    <div class="pron-char">${escapeHtml(p.char)}</div>
                    <div class="pron-py">${escapeHtml(p.pinyin)}</div>
                    <div class="pron-tip">${escapeHtml(p.tip)}</div>
                  </div>`
              )
              .join('')}
          </div>
        </div>`
    )
    .join('');

  const mnHtml = rt.mnemonics
    .map(
      (m) => `
        <div class="mn-item">
          <div class="mn-head">
            <strong>${escapeHtml(m.title)}</strong>
            <span class="pill">${escapeHtml(m.category)}</span>
          </div>
          <p class="mn-text">${renderMnemonicText(m)}</p>
        </div>`
    )
    .join('');

  return `
    <div class="card">
      <div class="card-title">
        <span>核心必背口诀卡</span>
        <button type="button" class="btn btn-sm ${clozeEnabled ? 'btn-primary' : ''}" id="btnToggleCloze">${clozeEnabled ? '关闭背诵遮罩' : '开启背诵遮罩'}</button>
      </div>
      ${clozeEnabled ? '<p class="backup-hint" style="margin-bottom:8px">点击下方遮罩按钮即可逐条揭晓核对。</p>' : ''}
      ${mnHtml}
    </div>
    ${pronHtml}`;
}

function bindCheatsheetEvents(containerEl, bundle, helpers) {
  const rerender = () => renderToolsView(containerEl, bundle, helpers);
  const btnCloze = containerEl.querySelector('#btnToggleCloze');
  if (btnCloze) {
    btnCloze.addEventListener('click', () => {
      clozeEnabled = !clozeEnabled;
      revealedClozeKeys.clear();
      rerender();
    });
  }
  containerEl.querySelectorAll('[data-cloze]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.cloze;
      if (revealedClozeKeys.has(k)) revealedClozeKeys.delete(k);
      else revealedClozeKeys.add(k);
      rerender();
    });
  });
}

/**
 * 堪舆精读 · 移动端 PWA 交互核心（零外部依赖 ES Module）
 */

import { renderToolsView, stopCompassSensor } from './tools.js';

const STORAGE_KEY = 'fengshui_kb_state_v1';
const FONT_ORDER = ['sm', 'md', 'lg'];
const FONT_LABELS = { sm: 'A-', md: 'A', lg: 'A+' };
const OPTION_KEYS = ['A', 'B', 'C', 'D'];
const MASTER_LABELS = {
  hard: '需再背',
  fuzzy: '模糊',
  mastered: '已掌握'
};

let bundle = null;
let state = loadState();
let activeTab = 'plan';
let currentDocId = '01-01';
let scrollSaveTimer = null;

// 巩固页会话态
let practiceMode = 'quiz'; // 'quiz' | 'wrong' | 'flash'
let quizFilter = 'all';
let quizSession = null; // { queue: [], index: 0, answered: null, correctCount: 0, finished: false, isWrongRetry: false }
let flashFilter = 'all'; // 'all' | 'unseen' | 'hard' | 'fuzzy' | 'mastered'
let flashQueue = [];
let flashIndex = 0;
let flashFlipped = false;

// 词典页检索态
let glossaryQuery = '';
let glossaryModule = 'all';

function defaultState() {
  return {
    theme: 'light',
    fontSize: 'md',
    completedLessons: [],
    checkInDates: [],
    wrongQuizIds: [],
    quizStats: { totalAnswered: 0, totalCorrect: 0 },
    flashMastery: {}, // { termId: 'hard' | 'fuzzy' | 'mastered' }
    readScroll: {}, // { docId: scrollY }
    lastDocId: '01-01'
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getTodayStr(offsetDays = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function sanitizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    theme: raw.theme === 'dark' ? 'dark' : 'light',
    fontSize: FONT_ORDER.includes(raw.fontSize) ? raw.fontSize : 'md',
    completedLessons: Array.isArray(raw.completedLessons)
      ? [...new Set(raw.completedLessons.filter((x) => typeof x === 'string'))]
      : [],
    checkInDates: Array.isArray(raw.checkInDates)
      ? [...new Set(raw.checkInDates.filter((x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)))].sort()
      : [],
    wrongQuizIds: Array.isArray(raw.wrongQuizIds)
      ? [...new Set(raw.wrongQuizIds.filter((x) => typeof x === 'string'))]
      : [],
    quizStats: (() => {
      const answered = Number.isFinite(raw.quizStats?.totalAnswered) && raw.quizStats.totalAnswered >= 0
        ? Math.floor(raw.quizStats.totalAnswered)
        : 0;
      const correct = Number.isFinite(raw.quizStats?.totalCorrect) && raw.quizStats.totalCorrect >= 0
        ? Math.min(Math.floor(raw.quizStats.totalCorrect), answered)
        : 0;
      return { totalAnswered: answered, totalCorrect: correct };
    })(),
    flashMastery:
      raw.flashMastery && typeof raw.flashMastery === 'object' && !Array.isArray(raw.flashMastery)
        ? Object.fromEntries(
            Object.entries(raw.flashMastery).filter(
              ([k, v]) => typeof k === 'string' && ['hard', 'fuzzy', 'mastered'].includes(v)
            )
          )
        : {},
    readScroll:
      raw.readScroll && typeof raw.readScroll === 'object' && !Array.isArray(raw.readScroll)
        ? Object.fromEntries(
            Object.entries(raw.readScroll).filter(([k, v]) => typeof k === 'string' && Number.isFinite(v) && v >= 0)
          )
        : {},
    lastDocId: typeof raw.lastDocId === 'string' ? raw.lastDocId : '01-01'
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return sanitizeState(JSON.parse(raw));
  } catch {
    return defaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 隐私模式下可能配额受限，不中断正常使用
  }
  updateWrongBadge();
}

function computeStreak() {
  const set = new Set(state.checkInDates);
  let cursor = set.has(getTodayStr(0)) ? 0 : set.has(getTodayStr(-1)) ? -1 : null;
  if (cursor === null) return 0;
  let streak = 0;
  while (set.has(getTodayStr(cursor))) {
    streak += 1;
    cursor -= 1;
  }
  return streak;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    el.hidden = true;
  }, 2200);
}

function applyAppearance() {
  document.documentElement.setAttribute('data-theme', state.theme);
  document.documentElement.setAttribute('data-font', state.fontSize);
  const meta = document.getElementById('metaThemeColor');
  if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#171614' : '#9E3B33');
  const btnTheme = document.getElementById('btnThemeToggle');
  if (btnTheme) btnTheme.textContent = state.theme === 'dark' ? '昼' : '夜';
  const btnFont = document.getElementById('btnFontCycle');
  if (btnFont) btnFont.textContent = FONT_LABELS[state.fontSize] || 'A';
}

function updateWrongBadge() {
  const badge = document.getElementById('wrongBadge');
  if (!badge) return;
  const count = state.wrongQuizIds.length;
  badge.hidden = count === 0;
  badge.textContent = count > 99 ? '99+' : String(count);
}

function getDoc(id) {
  return bundle.docs.find((d) => d.id === id) || bundle.docs[0];
}

function switchTab(tab, options = {}) {
  if (!['plan', 'read', 'practice', 'tools', 'glossary'].includes(tab)) return;
  if (tab !== 'tools') stopCompassSensor();
  clearTimeout(scrollSaveTimer);
  activeTab = tab;
  for (const sec of document.querySelectorAll('.tab-view')) {
    const isTarget = sec.id === `view-${tab}`;
    sec.hidden = !isTarget;
    sec.classList.toggle('active', isTarget);
  }
  for (const btn of document.querySelectorAll('.tab-item')) {
    const isTarget = btn.dataset.tab === tab;
    btn.classList.toggle('active', isTarget);
    btn.setAttribute('aria-selected', String(isTarget));
  }

  const sub = document.getElementById('topbarSubtitle');
  const subMap = {
    plan: '五阶段学习路线与打卡',
    read: '原典讲义阅读器',
    practice: '测验 · 错题 · 闪卡',
    tools: '模拟罗盘与核心速查',
    glossary: '随身术语速查辞典'
  };
  if (sub) sub.textContent = subMap[tab] || '随身学习空间';

  if (tab === 'plan') {
    renderPlan();
    if (!options.keepScroll) window.scrollTo(0, 0);
  } else if (tab === 'read') {
    if (options.docId) {
      currentDocId = options.docId;
      state.lastDocId = currentDocId;
      saveState();
    }
    renderReader();
    const savedY = options.resetScroll ? 0 : state.readScroll[currentDocId] || 0;
    requestAnimationFrame(() => window.scrollTo(0, savedY));
  } else if (tab === 'practice') {
    renderPractice();
    if (!options.keepScroll) window.scrollTo(0, 0);
  } else if (tab === 'tools') {
    renderToolsView(document.getElementById('view-tools'), bundle, { showToast });
    if (!options.keepScroll) window.scrollTo(0, 0);
  } else if (tab === 'glossary') {
    renderGlossary();
    if (!options.keepScroll) window.scrollTo(0, 0);
  }
}

/* ==================== 底部抽屉 ==================== */
function openSheet(title, htmlContent) {
  document.getElementById('sheetTitle').textContent = title;
  document.getElementById('sheetBody').innerHTML = htmlContent;
  document.getElementById('sheetBackdrop').hidden = false;
}

function closeSheet() {
  document.getElementById('sheetBackdrop').hidden = true;
}

/* ==================== 模块 1：计划 ==================== */
function renderPlan() {
  const el = document.getElementById('view-plan');
  const lessons = bundle.docs.filter((d) => d.isLesson);
  const doneCount = lessons.filter((d) => state.completedLessons.includes(d.id)).length;
  const totalLessons = lessons.length;
  const progressPct = totalLessons ? Math.round((doneCount / totalLessons) * 100) : 0;
  const todayDone = state.checkInDates.includes(getTodayStr(0));
  const streak = computeStreak();
  const acc = state.quizStats.totalAnswered
    ? Math.round((state.quizStats.totalCorrect / state.quizStats.totalAnswered) * 100)
    : 0;
  const nextLesson = lessons.find((d) => !state.completedLessons.includes(d.id)) || lessons[0];

  const stageCards = bundle.stages
    .map((st) => {
      const stDocs = bundle.docs.filter((d) => d.stageId === st.id);
      const stLessons = stDocs.filter((d) => d.isLesson);
      const stDone = stLessons.filter((d) => state.completedLessons.includes(d.id)).length;
      const badge =
        st.status === 'ready'
          ? stLessons.length > 0 && stDone === stLessons.length
            ? `<span class="pill secondary">已完成</span>`
            : `<span class="pill primary">进行中 ${stDone}/${stLessons.length}</span>`
          : `<span class="pill">待开启</span>`;

      const rows = stDocs
        .map((d) => {
          const isDone = state.completedLessons.includes(d.id);
          return `
            <div class="lesson-row">
              <button type="button" class="check-circle ${isDone ? 'done' : ''}" data-toggle-lesson="${escapeHtml(d.id)}" aria-label="标记完成 ${escapeHtml(d.title)}">
                ${isDone ? '✓' : ''}
              </button>
              <button type="button" class="lesson-main" data-open-doc="${escapeHtml(d.id)}">
                <div class="lesson-title">${escapeHtml(d.title)}</div>
                <div class="lesson-meta">${escapeHtml(d.category)} · 约 ${d.readMinutes} 分钟${d.isLesson ? ' · 必修' : ' · 导读/工具'}</div>
              </button>
              <span class="muted" aria-hidden="true">›</span>
            </div>`;
        })
        .join('');

      return `
        <div class="card stage-block">
          <div class="stage-header">
            <div class="stage-name"><span class="stage-code">${escapeHtml(st.code)}</span>${escapeHtml(st.title)}</div>
            ${badge}
          </div>
          <div class="stage-sub">${escapeHtml(st.subtitle)}</div>
          ${rows}
        </div>`;
    })
    .join('');

  el.innerHTML = `
    <div class="card hero-card">
      <div class="hero-top">
        <div>
          <h1 class="hero-title">中国风水学 · 精读计划</h1>
          <p class="hero-desc">先补工具箱 → 再通原典形势 → 切入阳宅专题</p>
        </div>
        <button type="button" class="checkin-btn ${todayDone ? 'done' : ''}" id="btnCheckIn">
          ${todayDone ? '今日已打卡' : '每日打卡'}
        </button>
      </div>
      <div class="progress-track" aria-label="总进度 ${progressPct}%">
        <div class="progress-fill" style="width:${progressPct}%"></div>
      </div>
      <div class="stats-grid">
        <div class="stat-box">
          <div class="stat-num">${doneCount}/${totalLessons}</div>
          <div class="stat-label">已学必修课</div>
        </div>
        <div class="stat-box">
          <div class="stat-num">${streak} 天</div>
          <div class="stat-label">连续打卡</div>
        </div>
        <div class="stat-box">
          <div class="stat-num">${state.quizStats.totalAnswered ? `${acc}%` : '--'}</div>
          <div class="stat-label">答题正确率</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="next-task">
        <div class="next-task-info">
          <div class="next-task-kicker">今日推荐任务</div>
          <div class="next-task-title">${escapeHtml(nextLesson.title)}</div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-open-doc="${escapeHtml(nextLesson.id)}">开始阅读</button>
      </div>
    </div>

    ${stageCards}

    <div class="card">
      <h2 class="card-title">学习记录备份与同步</h2>
      <p class="backup-hint">进度保存在本机浏览器中。换手机或清理缓存前，可导出 JSON 备份存到 Google Drive 或微信收藏，随时一键恢复。</p>
      <div class="btn-row">
        <button type="button" class="btn btn-sm" id="btnExportState">导出进度备份</button>
        <button type="button" class="btn btn-sm" id="btnImportState">导入进度备份</button>
        <button type="button" class="btn btn-sm" id="btnGoWrongQuick">错题本 (${state.wrongQuizIds.length})</button>
      </div>
    </div>
  `;

  el.querySelector('#btnCheckIn').addEventListener('click', () => {
    const today = getTodayStr(0);
    if (!state.checkInDates.includes(today)) {
      state.checkInDates.push(today);
      state.checkInDates.sort();
      saveState();
      showToast('打卡成功，坚持精读！');
      renderPlan();
    } else {
      showToast('今天已经打过卡啦');
    }
  });

  el.querySelectorAll('[data-toggle-lesson]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleLesson;
      if (state.completedLessons.includes(id)) {
        state.completedLessons = state.completedLessons.filter((x) => x !== id);
        showToast('已取消完成标记');
      } else {
        state.completedLessons.push(id);
        showToast('已标记完成！');
      }
      saveState();
      renderPlan();
    });
  });

  el.querySelectorAll('[data-open-doc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab('read', { docId: btn.dataset.openDoc, resetScroll: true });
    });
  });

  el.querySelector('#btnExportState').addEventListener('click', exportProgress);
  el.querySelector('#btnImportState').addEventListener('click', () => {
    document.getElementById('importFileInput').click();
  });
  el.querySelector('#btnGoWrongQuick').addEventListener('click', () => {
    practiceMode = 'wrong';
    switchTab('practice');
  });
}

function exportProgress() {
  const payload = {
    app: 'fengshui-kb',
    version: 1,
    exportedAt: new Date().toISOString(),
    state
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `堪舆精读进度_${getTodayStr(0)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('已导出进度备份文件');
}

function handleImportFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const candidate = parsed && parsed.state ? parsed.state : parsed;
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        throw new Error('格式无效');
      }
      state = sanitizeState(candidate);
      pruneStateAgainstBundle();
      saveState();
      applyAppearance();
      showToast('进度已成功恢复');
      switchTab(activeTab, { keepScroll: true });
    } catch {
      showToast('备份文件格式无效，请选择导出的 JSON');
    }
  };
  reader.readAsText(file, 'utf-8');
}

/* ==================== 模块 2：讲义阅读器 ==================== */
function renderReader() {
  const el = document.getElementById('view-read');
  const doc = getDoc(currentDocId);
  currentDocId = doc.id;
  const idx = bundle.docs.findIndex((d) => d.id === doc.id);
  const prevDoc = idx > 0 ? bundle.docs[idx - 1] : null;
  const nextDoc = idx < bundle.docs.length - 1 ? bundle.docs[idx + 1] : null;
  const isDone = state.completedLessons.includes(doc.id);
  const hasLessonQuiz = bundle.quizzes.some((q) => q.lessonId === doc.id);

  el.innerHTML = `
    <div class="reader-toolbar">
      <button type="button" class="btn reader-picker-btn" id="btnPickDoc">
        <span>${escapeHtml(doc.shortTitle || doc.title)}</span>
        <span aria-hidden="true">▾</span>
      </button>
      <button type="button" class="btn" id="btnOpenToc">目录</button>
    </div>

    <article class="card article-card" id="readerContent">
      ${doc.html}
    </article>

    <div class="card article-footer">
      <div class="btn-row">
        <button type="button" class="btn ${isDone ? 'btn-secondary' : 'btn-primary'}" style="flex:1" id="btnToggleCurrentDone">
          ${isDone ? '✓ 本篇已学' : '标记本篇已学'}
        </button>
        ${
          hasLessonQuiz
            ? `<button type="button" class="btn" style="flex:1" id="btnGoLessonQuiz">去做本章测验</button>`
            : ''
        }
      </div>
      <div class="btn-row">
        <button type="button" class="btn btn-sm" style="flex:1" id="btnPrevDoc" ${prevDoc ? '' : 'disabled'}>
          ← ${prevDoc ? escapeHtml(prevDoc.shortTitle) : '已是首篇'}
        </button>
        <button type="button" class="btn btn-sm" style="flex:1" id="btnNextDoc" ${nextDoc ? '' : 'disabled'}>
          ${nextDoc ? escapeHtml(nextDoc.shortTitle) : '已是末篇'} →
        </button>
      </div>
    </div>
  `;

  el.querySelector('#btnPickDoc').addEventListener('click', () => {
    const html = bundle.docs
      .map(
        (d) => `
          <button type="button" class="sheet-item ${d.id === doc.id ? 'active' : ''}" data-pick-doc="${escapeHtml(d.id)}">
            <span>${escapeHtml(d.title)}</span>
            <span class="muted">${state.completedLessons.includes(d.id) ? '✓' : escapeHtml(d.category)}</span>
          </button>`
      )
      .join('');
    openSheet('切换讲义', html);
    document.querySelectorAll('[data-pick-doc]').forEach((b) => {
      b.addEventListener('click', () => {
        closeSheet();
        switchTab('read', { docId: b.dataset.pickDoc, resetScroll: true });
      });
    });
  });

  el.querySelector('#btnOpenToc').addEventListener('click', () => {
    if (!doc.toc || doc.toc.length === 0) {
      openSheet('本篇目录', '<div class="empty-state">当前文档暂无分节标题</div>');
      return;
    }
    const html = doc.toc
      .map(
        (h) => `
          <button type="button" class="sheet-item ${h.level === 3 ? 'sub' : ''}" data-toc-id="${escapeHtml(h.id)}">
            <span>${escapeHtml(h.text)}</span>
          </button>`
      )
      .join('');
    openSheet('本篇目录', html);
    document.querySelectorAll('[data-toc-id]').forEach((b) => {
      b.addEventListener('click', () => {
        closeSheet();
        const target = document.getElementById(b.dataset.tocId);
        if (target) {
          const topbarH = document.querySelector('.topbar')?.getBoundingClientRect().height || 56;
          const toolbarH = document.querySelector('.reader-toolbar')?.getBoundingClientRect().height || 58;
          const top = target.getBoundingClientRect().top + window.scrollY - (topbarH + toolbarH + 8);
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        }
      });
    });
  });

  // 拦截文内相对 .md 跳转按钮
  el.querySelector('#readerContent').querySelectorAll('[data-doc-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.docId;
      if (targetId === '__plan__') switchTab('plan');
      else if (targetId === '__glossary__') switchTab('glossary');
      else switchTab('read', { docId: targetId, resetScroll: true });
    });
  });

  el.querySelector('#btnToggleCurrentDone').addEventListener('click', () => {
    if (state.completedLessons.includes(doc.id)) {
      state.completedLessons = state.completedLessons.filter((x) => x !== doc.id);
      showToast('已取消本篇完成标记');
    } else {
      state.completedLessons.push(doc.id);
      showToast('已标记本篇完成！');
    }
    saveState();
    renderReader();
  });

  const btnQuiz = el.querySelector('#btnGoLessonQuiz');
  if (btnQuiz) {
    btnQuiz.addEventListener('click', () => {
      practiceMode = 'quiz';
      quizFilter = doc.id;
      startQuizSession(false);
      switchTab('practice');
    });
  }

  if (prevDoc) {
    el.querySelector('#btnPrevDoc').addEventListener('click', () => {
      switchTab('read', { docId: prevDoc.id, resetScroll: true });
    });
  }
  if (nextDoc) {
    el.querySelector('#btnNextDoc').addEventListener('click', () => {
      switchTab('read', { docId: nextDoc.id, resetScroll: true });
    });
  }
}

/* ==================== 模块 3：巩固（测验 / 错题本 / 闪卡） ==================== */
function getFilteredQuizzes(filter) {
  if (filter === 'all') return bundle.quizzes;
  return bundle.quizzes.filter((q) => q.lessonId === filter);
}

function startQuizSession(isWrongRetry = false) {
  const source = isWrongRetry
    ? bundle.quizzes.filter((q) => state.wrongQuizIds.includes(q.id))
    : getFilteredQuizzes(quizFilter);
  quizSession = {
    queue: source.map((q) => q.id),
    index: 0,
    answered: null,
    correctCount: 0,
    finished: false,
    isWrongRetry
  };
}

function buildFlashQueue() {
  flashQueue = bundle.glossary
    .filter((t) => {
      const m = state.flashMastery[t.id] || 'unseen';
      if (flashFilter === 'all') return true;
      return m === flashFilter;
    })
    .map((t) => t.id);
  flashIndex = 0;
  flashFlipped = false;
}

function renderPractice() {
  const el = document.getElementById('view-practice');
  const subtabsHtml = `
    <div class="subtabs" role="tablist">
      <button type="button" class="subtab ${practiceMode === 'quiz' ? 'active' : ''}" data-pmode="quiz">随堂测验</button>
      <button type="button" class="subtab ${practiceMode === 'wrong' ? 'active' : ''}" data-pmode="wrong">错题本 (${state.wrongQuizIds.length})</button>
      <button type="button" class="subtab ${practiceMode === 'flash' ? 'active' : ''}" data-pmode="flash">术语闪卡</button>
    </div>`;

  if (practiceMode === 'quiz') {
    if (!quizSession || quizSession.isWrongRetry) startQuizSession(false);
    el.innerHTML = subtabsHtml + renderQuizView();
  } else if (practiceMode === 'wrong') {
    el.innerHTML = subtabsHtml + renderWrongView();
  } else {
    if (flashQueue.length === 0 && flashFilter === 'all') buildFlashQueue();
    el.innerHTML = subtabsHtml + renderFlashView();
  }

  el.querySelectorAll('[data-pmode]').forEach((b) => {
    b.addEventListener('click', () => {
      practiceMode = b.dataset.pmode;
      if (practiceMode === 'quiz') startQuizSession(false);
      if (practiceMode === 'flash') buildFlashQueue();
      renderPractice();
    });
  });

  if (practiceMode === 'quiz') bindQuizEvents(el);
  else if (practiceMode === 'wrong') bindWrongEvents(el);
  else bindFlashEvents(el);
}

function renderQuizView() {
  const lessonIds = [...new Set(bundle.quizzes.map((q) => q.lessonId))];
  const filters = [
    { id: 'all', label: `全部 (${bundle.quizzes.length})` },
    ...lessonIds.map((id) => {
      const doc = bundle.docs.find((d) => d.id === id);
      const count = bundle.quizzes.filter((q) => q.lessonId === id).length;
      return { id, label: `${doc ? doc.shortTitle : id} (${count})` };
    })
  ];

  const chips = `
    <div class="chip-scroll">
      ${filters
        .map(
          (f) => `<button type="button" class="chip ${quizFilter === f.id ? 'active' : ''}" data-qfilter="${escapeHtml(f.id)}">${escapeHtml(f.label)}</button>`
        )
        .join('')}
    </div>`;

  if (!quizSession || quizSession.queue.length === 0) {
    return `${chips}<div class="card empty-state">当前范围暂无题目</div>`;
  }

  if (quizSession.finished) {
    const total = quizSession.queue.length;
    const rate = Math.round((quizSession.correctCount / total) * 100);
    return `
      ${chips}
      <div class="card">
        <h2 class="card-title" style="justify-content:center">${quizSession.isWrongRetry ? '错题重练完成' : '本轮测验完成'}</h2>
        <div class="summary-score">${rate}%</div>
        <p style="text-align:center;color:var(--muted);margin:0 0 16px">答对 ${quizSession.correctCount} / ${total} 题 · 错题本现有 ${state.wrongQuizIds.length} 题</p>
        <div class="btn-row">
          <button type="button" class="btn btn-primary" style="flex:1" id="btnQuizRestart">再来一轮</button>
          ${
            state.wrongQuizIds.length > 0
              ? `<button type="button" class="btn" style="flex:1" id="btnQuizGoWrong">复习错题</button>`
              : ''
          }
        </div>
      </div>`;
  }

  const qId = quizSession.queue[quizSession.index];
  const q = bundle.quizzes.find((item) => item.id === qId);
  const picked = quizSession.answered;
  const isAnswered = picked !== null;
  const isCorrect = picked === q.answerIndex;

  const optsHtml = q.options
    .map((opt, idx) => {
      let cls = 'option-btn';
      if (isAnswered) {
        if (idx === q.answerIndex) cls += ' correct';
        else if (idx === picked) cls += ' wrong';
      }
      return `
        <button type="button" class="${cls}" data-answer-idx="${idx}" ${isAnswered ? 'disabled' : ''}>
          <span class="option-key">${OPTION_KEYS[idx]}</span>
          <span>${escapeHtml(opt)}</span>
        </button>`;
    })
    .join('');

  const explainHtml = isAnswered
    ? `
      <div class="explain-box ${isCorrect ? '' : 'is-wrong'}">
        <strong>${isCorrect ? '✓ 回答正确' : `× 正确答案：${OPTION_KEYS[q.answerIndex]}`}</strong>
        <p style="margin:6px 0 8px">${escapeHtml(q.explanation)}</p>
        <button type="button" class="inline-doc-link" data-jump-lesson="${escapeHtml(q.lessonId)}">回看对应讲义 →</button>
      </div>
      <div style="margin-top:12px">
        <button type="button" class="btn btn-primary btn-block" id="btnNextQuestion">
          ${quizSession.index < quizSession.queue.length - 1 ? '下一题' : '查看本轮成绩'}
        </button>
      </div>`
    : '';

  return `
    ${quizSession.isWrongRetry ? '<div class="pill warn" style="margin-bottom:8px">错题专项重练中</div>' : chips}
    <div class="card">
      <div class="quiz-progress">
        <span class="pill primary">${escapeHtml(q.topic)}</span>
        <span>第 ${quizSession.index + 1} / ${quizSession.queue.length} 题</span>
      </div>
      <p class="quiz-question">${escapeHtml(q.question)}</p>
      <div class="option-list">${optsHtml}</div>
      ${explainHtml}
    </div>`;
}

function bindQuizEvents(el) {
  el.querySelectorAll('[data-qfilter]').forEach((b) => {
    b.addEventListener('click', () => {
      quizFilter = b.dataset.qfilter;
      startQuizSession(false);
      renderPractice();
    });
  });

  el.querySelectorAll('[data-answer-idx]').forEach((b) => {
    b.addEventListener('click', () => {
      if (quizSession.answered !== null) return;
      const picked = Number(b.dataset.answerIdx);
      const q = bundle.quizzes.find((item) => item.id === quizSession.queue[quizSession.index]);
      const isCorrect = picked === q.answerIndex;
      quizSession.answered = picked;
      state.quizStats.totalAnswered += 1;
      if (isCorrect) {
        quizSession.correctCount += 1;
        state.quizStats.totalCorrect += 1;
        if (quizSession.isWrongRetry) {
          state.wrongQuizIds = state.wrongQuizIds.filter((id) => id !== q.id);
        }
      } else if (!state.wrongQuizIds.includes(q.id)) {
        state.wrongQuizIds.push(q.id);
      }
      saveState();
      renderPractice();
    });
  });

  const btnNext = el.querySelector('#btnNextQuestion');
  if (btnNext) {
    btnNext.addEventListener('click', () => {
      if (quizSession.index < quizSession.queue.length - 1) {
        quizSession.index += 1;
        quizSession.answered = null;
      } else {
        quizSession.finished = true;
      }
      renderPractice();
    });
  }

  const jumpLesson = el.querySelector('[data-jump-lesson]');
  if (jumpLesson) {
    jumpLesson.addEventListener('click', () => {
      switchTab('read', { docId: jumpLesson.dataset.jumpLesson, resetScroll: true });
    });
  }

  const btnRestart = el.querySelector('#btnQuizRestart');
  if (btnRestart) {
    btnRestart.addEventListener('click', () => {
      startQuizSession(quizSession.isWrongRetry && state.wrongQuizIds.length > 0);
      renderPractice();
    });
  }

  const btnGoWrong = el.querySelector('#btnQuizGoWrong');
  if (btnGoWrong) {
    btnGoWrong.addEventListener('click', () => {
      quizSession = null;
      practiceMode = 'wrong';
      renderPractice();
    });
  }
}

function renderWrongView() {
  if (quizSession && quizSession.isWrongRetry && quizSession.queue.length > 0) {
    return renderQuizView();
  }
  const wrongItems = bundle.quizzes.filter((q) => state.wrongQuizIds.includes(q.id));
  if (wrongItems.length === 0) {
    return `
      <div class="card empty-state">
        <p style="font-size:16px;font-weight:700;color:var(--secondary);margin:0 0 6px">错题本空空如也</p>
        <p style="margin:0 0 14px">目前没有待复习的错题。去做一轮随堂测验巩固一下吧！</p>
        <button type="button" class="btn btn-primary btn-sm" id="btnWrongToQuiz">去随堂测验</button>
      </div>`;
  }

  const rows = wrongItems
    .map(
      (q) => `
        <div class="card">
          <div class="quiz-progress">
            <span class="pill warn">${escapeHtml(q.topic)}</span>
            <button type="button" class="inline-doc-link" data-remove-wrong="${escapeHtml(q.id)}">移出错题本</button>
          </div>
          <p style="font-weight:700;font-size:14.5px;margin:0 0 8px;line-height:1.5">${escapeHtml(q.question)}</p>
          <div class="muted" style="font-size:13px;line-height:1.55">
            <strong>正确答案：${OPTION_KEYS[q.answerIndex]}. ${escapeHtml(q.options[q.answerIndex])}</strong><br>
            ${escapeHtml(q.explanation)}
          </div>
        </div>`
    )
    .join('');

  return `
    <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
      <div style="font-size:14px;font-weight:700">共 ${wrongItems.length} 道错题待巩固</div>
      <button type="button" class="btn btn-primary btn-sm" id="btnRetryWrong">一键专项重练</button>
    </div>
    ${rows}`;
}

function bindWrongEvents(el) {
  const btnToQuiz = el.querySelector('#btnWrongToQuiz');
  if (btnToQuiz) {
    btnToQuiz.addEventListener('click', () => {
      practiceMode = 'quiz';
      startQuizSession(false);
      renderPractice();
    });
  }

  const btnRetry = el.querySelector('#btnRetryWrong');
  if (btnRetry) {
    btnRetry.addEventListener('click', () => {
      startQuizSession(true);
      renderPractice();
    });
  }

  el.querySelectorAll('[data-remove-wrong]').forEach((b) => {
    b.addEventListener('click', () => {
      state.wrongQuizIds = state.wrongQuizIds.filter((id) => id !== b.dataset.removeWrong);
      saveState();
      showToast('已移出错题本');
      renderPractice();
    });
  });

  if (quizSession && quizSession.isWrongRetry) {
    bindQuizEvents(el);
  }
}

function renderFlashView() {
  const counts = { all: bundle.glossary.length, unseen: 0, hard: 0, fuzzy: 0, mastered: 0 };
  for (const t of bundle.glossary) {
    const m = state.flashMastery[t.id] || 'unseen';
    counts[m] += 1;
  }

  const filters = [
    { id: 'all', label: `全部 ${counts.all}` },
    { id: 'unseen', label: `未背 ${counts.unseen}` },
    { id: 'hard', label: `需再背 ${counts.hard}` },
    { id: 'fuzzy', label: `模糊 ${counts.fuzzy}` },
    { id: 'mastered', label: `已掌握 ${counts.mastered}` }
  ];

  const chips = `
    <div class="chip-scroll">
      ${filters
        .map(
          (f) => `<button type="button" class="chip ${flashFilter === f.id ? 'active' : ''}" data-ffilter="${escapeHtml(f.id)}">${escapeHtml(f.label)}</button>`
        )
        .join('')}
    </div>`;

  if (flashQueue.length === 0) {
    return `${chips}<div class="card empty-state">当前分类下暂无术语卡片</div>`;
  }

  if (flashIndex >= flashQueue.length) flashIndex = 0;
  const term = bundle.glossary.find((t) => t.id === flashQueue[flashIndex]);
  const currentMastery = state.flashMastery[term.id];

  return `
    ${chips}
    <div class="quiz-progress" style="padding:0 2px">
      <span class="pill">${escapeHtml(term.school)}</span>
      <span>${flashIndex + 1} / ${flashQueue.length}${currentMastery ? ` · ${MASTER_LABELS[currentMastery]}` : ''}</span>
    </div>
    <div class="flash-stage">
      <div class="flash-card ${flashFlipped ? 'flipped' : ''}" id="flashCard" role="button" tabindex="0" aria-label="点击翻转卡片查看释义">
        <div class="flash-face flash-front">
          <div class="flash-term">${escapeHtml(term.term)}</div>
          <div class="flash-pinyin">${escapeHtml(term.pinyin)}</div>
          <div class="flash-hint">点击卡片翻转查看释义</div>
        </div>
        <div class="flash-face flash-back">
          <div>
            <div style="font-size:15px;font-weight:700;color:var(--primary)">${escapeHtml(term.term)} <span class="muted" style="font-weight:400;font-size:12px">${escapeHtml(term.pinyin)}</span></div>
            <div class="flash-def">${escapeHtml(term.definition)}</div>
          </div>
          <div class="muted" style="font-size:12px">归属：${escapeHtml(term.school)} · ${escapeHtml(term.module)}</div>
        </div>
      </div>
    </div>
    <div class="rate-row">
      <button type="button" class="rate-btn hard" data-rate="hard">需再背</button>
      <button type="button" class="rate-btn fuzzy" data-rate="fuzzy">模糊</button>
      <button type="button" class="rate-btn mastered" data-rate="mastered">已掌握</button>
    </div>
    <div class="btn-row" style="margin-top:10px">
      <button type="button" class="btn btn-sm" style="flex:1" id="btnFlashPrev">← 上一张</button>
      <button type="button" class="btn btn-sm" style="flex:1" id="btnFlashFlip">${flashFlipped ? '翻回正面' : '查看释义'}</button>
      <button type="button" class="btn btn-sm" style="flex:1" id="btnFlashNext">下一张 →</button>
    </div>`;
}

function bindFlashEvents(el) {
  el.querySelectorAll('[data-ffilter]').forEach((b) => {
    b.addEventListener('click', () => {
      flashFilter = b.dataset.ffilter;
      buildFlashQueue();
      renderPractice();
    });
  });

  const toggleFlip = () => {
    flashFlipped = !flashFlipped;
    const card = el.querySelector('#flashCard');
    if (card) card.classList.toggle('flipped', flashFlipped);
    const btnFlip = el.querySelector('#btnFlashFlip');
    if (btnFlip) btnFlip.textContent = flashFlipped ? '翻回正面' : '查看释义';
  };

  const card = el.querySelector('#flashCard');
  if (card) {
    card.addEventListener('click', toggleFlip);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleFlip();
      }
    });
  }

  const btnFlip = el.querySelector('#btnFlashFlip');
  if (btnFlip) btnFlip.addEventListener('click', toggleFlip);

  const btnPrev = el.querySelector('#btnFlashPrev');
  if (btnPrev) {
    btnPrev.addEventListener('click', () => {
      flashIndex = (flashIndex - 1 + flashQueue.length) % flashQueue.length;
      flashFlipped = false;
      renderPractice();
    });
  }

  const btnNext = el.querySelector('#btnFlashNext');
  if (btnNext) {
    btnNext.addEventListener('click', () => {
      flashIndex = (flashIndex + 1) % flashQueue.length;
      flashFlipped = false;
      renderPractice();
    });
  }

  el.querySelectorAll('[data-rate]').forEach((b) => {
    b.addEventListener('click', () => {
      const termId = flashQueue[flashIndex];
      const rating = b.dataset.rate;
      state.flashMastery[termId] = rating;
      saveState();
      showToast(`已标记「${MASTER_LABELS[rating]}」`);
      if (flashFilter !== 'all' && flashFilter !== rating) {
        buildFlashQueue();
      } else {
        flashIndex = (flashIndex + 1) % flashQueue.length;
        flashFlipped = false;
      }
      renderPractice();
    });
  });
}

/* ==================== 模块 4：术语词典 ==================== */
function renderGlossary() {
  const el = document.getElementById('view-glossary');
  const modules = ['all', ...new Set(bundle.glossary.map((t) => t.module))];

  // 仅首次渲染输入框，避免输入时丢失焦点
  if (!el.querySelector('#glossarySearch')) {
    el.innerHTML = `
      <input type="search" id="glossarySearch" class="search-input" placeholder="搜索术语、拼音或释义（如：洛书、sān hé）" value="${escapeHtml(glossaryQuery)}">
      <div class="chip-scroll" id="glossaryChips"></div>
      <div id="glossaryList"></div>`;

    const input = el.querySelector('#glossarySearch');
    input.addEventListener('input', (e) => {
      glossaryQuery = e.target.value.trim().toLowerCase();
      renderGlossaryList(el);
    });
  }

  const chipWrap = el.querySelector('#glossaryChips');
  chipWrap.innerHTML = modules
    .map(
      (m) => `<button type="button" class="chip ${glossaryModule === m ? 'active' : ''}" data-gmod="${escapeHtml(m)}">${m === 'all' ? '全部' : escapeHtml(m)}</button>`
    )
    .join('');

  chipWrap.querySelectorAll('[data-gmod]').forEach((b) => {
    b.addEventListener('click', () => {
      glossaryModule = b.dataset.gmod;
      renderGlossary();
    });
  });

  renderGlossaryList(el);
}

function renderGlossaryList(rootEl) {
  const listEl = rootEl.querySelector('#glossaryList');
  const q = glossaryQuery;
  const matched = bundle.glossary.filter((t) => {
    if (glossaryModule !== 'all' && t.module !== glossaryModule) return false;
    if (!q) return true;
    return (
      t.term.toLowerCase().includes(q) ||
      t.pinyin.toLowerCase().includes(q) ||
      t.definition.toLowerCase().includes(q) ||
      t.school.toLowerCase().includes(q)
    );
  });

  if (matched.length === 0) {
    listEl.innerHTML = '<div class="card empty-state">未找到匹配术语，换个关键词试试</div>';
    return;
  }

  listEl.innerHTML = matched
    .map((t) => {
      const m = state.flashMastery[t.id];
      return `
        <div class="card">
          <div class="term-item-head">
            <div>
              <span class="term-item-title">${escapeHtml(t.term)}</span>
              <span class="term-item-pinyin">${escapeHtml(t.pinyin)}</span>
            </div>
            ${m ? `<span class="pill ${m === 'mastered' ? 'secondary' : m === 'hard' ? 'primary' : 'warn'}">${MASTER_LABELS[m]}</span>` : ''}
          </div>
          <p class="term-item-def">${escapeHtml(t.definition)}</p>
          <div class="term-item-foot">
            <span>${escapeHtml(t.school)}</span>
            <button type="button" class="inline-doc-link" data-flash-term="${escapeHtml(t.id)}">闪卡复习 →</button>
          </div>
        </div>`;
    })
    .join('');

  listEl.querySelectorAll('[data-flash-term]').forEach((b) => {
    b.addEventListener('click', () => {
      practiceMode = 'flash';
      flashFilter = 'all';
      buildFlashQueue();
      const pos = flashQueue.indexOf(b.dataset.flashTerm);
      flashIndex = pos >= 0 ? pos : 0;
      flashFlipped = false;
      switchTab('practice');
    });
  });
}

function pruneStateAgainstBundle() {
  if (!bundle) return;
  const docIds = new Set(bundle.docs.map((d) => d.id));
  const quizIds = new Set(bundle.quizzes.map((q) => q.id));
  state.completedLessons = state.completedLessons.filter((id) => docIds.has(id));
  state.wrongQuizIds = state.wrongQuizIds.filter((id) => quizIds.has(id));
  updateWrongBadge();
}

/* ==================== 启动与全局事件 ==================== */
async function init() {
  applyAppearance();
  updateWrongBadge();

  document.getElementById('btnThemeToggle').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyAppearance();
    saveState();
  });

  document.getElementById('btnFontCycle').addEventListener('click', () => {
    const idx = FONT_ORDER.indexOf(state.fontSize);
    state.fontSize = FONT_ORDER[(idx + 1) % FONT_ORDER.length];
    applyAppearance();
    saveState();
    showToast(`字号已切换为：${state.fontSize === 'sm' ? '小' : state.fontSize === 'lg' ? '大' : '标准'}`);
  });

  document.querySelectorAll('.tab-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('btnSheetClose').addEventListener('click', closeSheet);
  document.getElementById('sheetBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'sheetBackdrop') closeSheet();
  });

  document.getElementById('importFileInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    handleImportFile(file);
    e.target.value = '';
  });

  // 记忆讲义阅读滚动位置
  window.addEventListener(
    'scroll',
    () => {
      if (activeTab !== 'read') return;
      clearTimeout(scrollSaveTimer);
      scrollSaveTimer = setTimeout(() => {
        state.readScroll[currentDocId] = Math.round(window.scrollY);
        saveState();
      }, 220);
    },
    { passive: true }
  );

  // 加载数据包
  try {
    const res = await fetch('./data/bundle.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    bundle = await res.json();
    pruneStateAgainstBundle();
    currentDocId = state.lastDocId && bundle.docs.some((d) => d.id === state.lastDocId)
      ? state.lastDocId
      : bundle.docs.find((d) => d.isLesson && d.stageId === 'stage-1')?.id || bundle.docs[0].id;
    switchTab('plan');
  } catch (err) {
    document.getElementById('view-plan').innerHTML = `
      <div class="card empty-state">
        <p style="font-weight:700;color:var(--danger)">数据包加载失败</p>
        <p>${escapeHtml(err.message)}。请确认已通过 HTTP 服务访问（勿直接双击 HTML 文件）。</p>
      </div>`;
  }

  // 注册 Service Worker（支持离线使用）
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 忽略注册异常以保证主流程可用
    });
  }
}

init();

/* Open Chess Opening Trainer — Application Controller */
(function () {
  'use strict';

  const { Engine, Pieces, Audio, Repertoire, Explorer, Bot, GameAnalyzer } = window.OT;

  const LS_KEYS = {
    settings: 'ot_settings_v1',
    progress: 'ot_progress_v1',
    stats: 'ot_stats_v1',
    custom: 'ot_custom_courses_v1',
    profile: 'ot_profile_v1',
    examBest: 'ot_exam_best_v1'
  };

  const DEFAULT_SETTINGS = {
    theme: 'emerald',
    coords: true,
    sound: true,
    autoHint: true,
    autoPlay: true
  };

  const ARROW_COLORS = {
    G: 'rgba(34, 197, 94, 0.85)',
    R: 'rgba(239, 68, 68, 0.85)',
    B: 'rgba(56, 189, 248, 0.85)',
    Y: 'rgba(245, 158, 11, 0.88)'
  };

  const CIRCLE_COLORS = {
    G: 'rgba(34, 197, 94, 0.85)',
    R: 'rgba(239, 68, 68, 0.85)',
    B: 'rgba(56, 189, 248, 0.85)',
    Y: 'rgba(245, 158, 11, 0.88)'
  };

  /* ---- Persistent State Helpers ---- */
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, s => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[s]));
  }

  /* ---- Global App State ---- */
  const state = {
    settings: { ...DEFAULT_SETTINGS, ...loadJSON(LS_KEYS.settings, {}) },
    progress: loadJSON(LS_KEYS.progress, {}),
    stats: loadJSON(LS_KEYS.stats, { reviewedToday: 0, lastDate: todayStr(), streak: 0, totalCorrect: 0, totalErrors: 0, history: {} }),
    customCourses: loadJSON(LS_KEYS.custom, []),
    profile: loadJSON(LS_KEYS.profile, { platform: 'chess.com', username: '' }),
    lastAnalysis: null,
    gamesTab: 'deviations',
    explorerDb: 'lichess',
    explorerTimer: null,
    explorerReqId: 0,
    filter: 'all',

    view: 'home',
    currentCourseId: null,
    currentChapterId: null,
    mode: 'theory', // 'theory' | 'drill' | 'free'
    noteTab: 'summary',

    flipped: false,
    boardState: Engine.loadFEN(Engine.START_FEN),
    currentNode: null,
    nodePath: [], // array of nodes from root to currentNode
    activeBranchChoices: {}, // { [nodeId]: childIndex }
    lastMove: null, // { from, to }

    // Selection & drag
    selectedSq: null,
    legalForSelected: [],
    pendingPromo: null, // { from, to, moves, onSelect }

    // Drawings (user right-click arrows/circles)
    userArrows: [],
    userCircles: [],
    rightDragFrom: null,

    // Drill state
    drill: {
      lines: [],       // array of arrays of nodes [n1, n2, ...] (excluding root)
      lineIdx: 0,
      stepIdx: 0,      // index of next expected node inside lines[lineIdx]
      ok: 0,
      errors: 0,
      stepErrors: 0,
      hintLevel: 0,    // 0 none, 1 highlight piece, 2 arrow
      shuffle: false,
      mistakesOnly: false,
      sessionMistakes: [], // nodeIds missed in current drill session
      busy: false,
      wrongFlashSq: null,
      timer: null,
      finished: false
    },

    // Free play state
    freeHistory: [], // [{ state, lastMove, san }]

    // Engine Eval Bar & Best Move
    eval: {
      scoreCp: 0,
      mate: null,
      bestFrom: null,
      bestTo: null,
      bestSan: null,
      source: 'local',
      showBestArrow: false,
      reqId: 0,
      timer: null
    },

    // Play vs Bot state
    bot: {
      level: 1600,
      userSide: 'w',
      history: [], // [{ state, lastMove, san }]
      thinking: false,
      gameOver: false,
      hintArrow: null,
      startFen: null,
      startLastMove: null,
      timer: null
    },

    // Smooth piece animation
    pendingAnim: null, // { from, to, castle }

    // Exam (mixed sprint / 3 lives) state
    exam: {
      active: false,
      format: 'survival', // 'survival' | '10' | '20'
      source: 'all',
      color: 'both',
      pool: [],
      index: 0,
      score: 0,
      right: 0,
      wrong: 0,
      lives: 3,
      hintLevel: 0,
      answered: false,
      currentItem: null,
      autoTimer: null,
      best: loadJSON(LS_KEYS.examBest, 0)
    }
  };

  /* ---- DOM References ---- */
  const $ = id => document.getElementById(id);
  const dom = {
    viewHome: $('viewHome'),
    viewCourse: $('viewCourse'),
    viewTrainer: $('viewTrainer'),
    dueBadge: $('dueBadge'),
    soundIcon: $('soundIcon'),
    courseGrid: $('courseGrid'),
    courseFilters: $('courseFilters'),
    courseCrumbTitle: $('courseCrumbTitle'),
    courseHeader: $('courseHeader'),
    chapterList: $('chapterList'),
    chapterTitle: $('chapterTitle'),
    chapterSubtitle: $('chapterSubtitle'),
    chessBoard: $('chessBoard'),
    boardWrap: $('boardWrap'),
    boardOverlay: $('boardOverlay'),
    promotionDialog: $('promotionDialog'),
    drillToast: $('drillToast'),
    stripTop: $('stripTop'),
    dotTop: $('dotTop'),
    labelTop: $('labelTop'),
    turnTop: $('turnTop'),
    capTop: $('capTop'),
    dotBottom: $('dotBottom'),
    labelBottom: $('labelBottom'),
    turnBottom: $('turnBottom'),
    capBottom: $('capBottom'),
    theoryControls: $('theoryControls'),
    drillControls: $('drillControls'),
    examControls: $('examControls'),
    botControls: $('botControls'),
    engineMiniBar: $('engineMiniBar'),
    btnToggleBestArrow: $('btnToggleBestArrow'),
    evalBar: $('evalBar'),
    evalFill: $('evalFill'),
    evalLabel: $('evalLabel'),
    evalSourceTag: $('evalSourceTag'),
    drillStatusCard: $('drillStatusCard'),
    examStatusCard: $('examStatusCard'),
    botStatusCard: $('botStatusCard'),
    drillLineLabel: $('drillLineLabel'),
    drillPrompt: $('drillPrompt'),
    drillOkCount: $('drillOkCount'),
    drillErrCount: $('drillErrCount'),
    drillProgressBar: $('drillProgressBar'),
    variationsCard: $('variationsCard'),
    variationChips: $('variationChips'),
    commentMoveLabel: $('commentMoveLabel'),
    commentNag: $('commentNag'),
    commentBody: $('commentBody'),
    moveList: $('moveList'),
    notesBody: $('notesBody'),
    explorerCard: $('explorerCard'),
    explorerBody: $('explorerBody'),
    weeklyChart: $('weeklyChart'),
    btnFirst: $('btnFirst'),
    btnPrev: $('btnPrev'),
    btnNext: $('btnNext'),
    btnLast: $('btnLast'),
    btnPrevChapter: $('btnPrevChapter'),
    btnNextChapter: $('btnNextChapter'),
    btnDrillUndo: $('btnDrillUndo'),
    btnShuffleDrill: $('btnShuffleDrill'),
    btnMistakesDrill: $('btnMistakesDrill'),
    btnCompleteMistakes: $('btnCompleteMistakes'),
    importModal: $('importModal'),
    settingsModal: $('settingsModal'),
    completeModal: $('completeModal'),
    gamesModal: $('gamesModal'),
    examModal: $('examModal'),
    examResultModal: $('examResultModal')
  };

  /* ---- Courses & Lookup ---- */
  function getAllCourses() {
    return [...Repertoire.BUILT_IN_COURSES, ...state.customCourses];
  }
  function getCourse(id) {
    return getAllCourses().find(c => c.id === id) || null;
  }
  function getChapter(courseId, chapterId) {
    const c = getCourse(courseId);
    if (!c) return null;
    return c.chapters.find(ch => ch.id === chapterId) || null;
  }
  function getCurrentChapter() {
    return getChapter(state.currentCourseId, state.currentChapterId);
  }

  /* ---- Spaced Repetition & Stats ---- */
  function ensureTodayStats() {
    const t = todayStr();
    if (state.stats.lastDate !== t) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
      if (state.stats.lastDate !== yStr) {
        state.stats.streak = 0;
      }
      state.stats.reviewedToday = 0;
      state.stats.lastDate = t;
      saveJSON(LS_KEYS.stats, state.stats);
    }
  }

  function recordChapterCompletion(chapterId, ok, errors) {
    ensureTodayStats();
    const total = Math.max(1, ok + errors);
    const acc = Math.round((ok / total) * 100);
    const prev = state.progress[chapterId] || { attempts: 0, correct: 0, errors: 0, mastery: 0, intervalDays: 0, nextReview: 0 };

    let intervalDays = 1;
    if (acc >= 95) {
      intervalDays = prev.intervalDays >= 1 ? Math.min(30, Math.round(prev.intervalDays * 2.5)) : 3;
    } else if (acc >= 80) {
      intervalDays = prev.intervalDays >= 1 ? Math.min(21, Math.round(prev.intervalDays * 1.6)) : 1;
    } else {
      intervalDays = 0; // review soon
    }

    const mastery = Math.min(100, Math.max(prev.mastery, acc));
    const nextReview = intervalDays > 0 ? Date.now() + intervalDays * 86400000 : Date.now() + 60000;

    state.progress[chapterId] = {
      ...prev,
      attempts: prev.attempts + 1,
      correct: prev.correct + ok,
      errors: prev.errors + errors,
      lastAccuracy: acc,
      mastery,
      intervalDays,
      nextReview,
      lastStudied: Date.now()
    };
    saveJSON(LS_KEYS.progress, state.progress);

    if (state.stats.reviewedToday === 0) {
      state.stats.streak = (state.stats.streak || 0) + 1;
    }
    state.stats.reviewedToday += 1;
    state.stats.totalCorrect += ok;
    state.stats.totalErrors += errors;
    recordDailyHistory(ok, errors);
    saveJSON(LS_KEYS.stats, state.stats);

    return { acc, intervalDays };
  }

  function recordDailyHistory(ok, errors) {
    if (!state.stats.history) state.stats.history = {};
    const t = todayStr();
    const cur = state.stats.history[t] || { correct: 0, errors: 0 };
    cur.correct += ok;
    cur.errors += errors;
    state.stats.history[t] = cur;
  }

  function renderWeeklyChart() {
    if (!dom.weeklyChart) return;
    const dayNames = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const rec = state.stats.history?.[key] || { correct: 0, errors: 0 };
      const total = rec.correct + rec.errors;
      const acc = total > 0 ? Math.round((rec.correct / total) * 100) : null;
      days.push({ label: dayNames[d.getDay()], total, acc, isToday: i === 0 });
    }

    const maxTotal = Math.max(5, ...days.map(d => d.total));
    const W = 560, H = 132, padL = 24, padR = 24, padT = 18, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const step = plotW / 7;

    const bars = days.map((d, i) => {
      const cx = padL + step * i + step / 2;
      const bh = d.total > 0 ? Math.max(6, (d.total / maxTotal) * plotH) : 2;
      const y = padT + plotH - bh;
      const fill = d.total > 0 ? (d.isToday ? '#4ade80' : 'rgba(34, 197, 94, 0.55)') : 'rgba(148, 163, 184, 0.16)';
      return `
        <rect x="${cx - 16}" y="${y}" width="32" height="${bh}" rx="5" fill="${fill}" />
        ${d.total > 0 ? `<text x="${cx}" y="${y - 4}" text-anchor="middle" font-size="10" fill="#cbd5e1">${d.total}</text>` : ''}
        <text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="11" font-weight="${d.isToday ? '700' : '500'}" fill="${d.isToday ? '#86efac' : '#93a1b5'}">${d.label}</text>
      `;
    }).join('');

    const pts = [];
    days.forEach((d, i) => {
      if (d.acc === null) return;
      const cx = padL + step * i + step / 2;
      const cy = padT + plotH - (d.acc / 100) * plotH;
      pts.push({ cx, cy, acc: d.acc });
    });

    const lineSvg = pts.length > 1
      ? `<polyline fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pts.map(p => `${p.cx},${p.cy}`).join(' ')}" />`
      : '';
    const dotsSvg = pts.map(p => `<circle cx="${p.cx}" cy="${p.cy}" r="4" fill="#38bdf8" stroke="#0f1318" stroke-width="1.5"><title>${p.acc}%</title></circle>`).join('');

    dom.weeklyChart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="rgba(255,255,255,0.08)" />
      ${bars}${lineSvg}${dotsSvg}
    </svg>`;
  }

  function getDueChapters() {
    const now = Date.now();
    const due = [];
    for (const course of getAllCourses()) {
      for (const ch of course.chapters) {
        const p = state.progress[ch.id];
        if (p && p.nextReview && p.nextReview <= now) {
          due.push({ course, ch, priority: p.lastAccuracy < 80 ? 0 : 1 });
        }
      }
    }
    due.sort((a, b) => a.priority - b.priority);
    return due;
  }

  function formatInterval(days) {
    if (days <= 0) return 'сегодня';
    if (days === 1) return 'через 1 дн.';
    return `через ${days} дн.`;
  }

  /* ---- Move Tree Utilities ---- */
  function collectAllLines(rootNode) {
    const lines = [];
    function dfs(node, acc) {
      if (!node.children || node.children.length === 0) {
        if (acc.length > 0) lines.push(acc.slice());
        return;
      }
      for (const child of node.children) {
        acc.push(child);
        dfs(child, acc);
        acc.pop();
      }
    }
    dfs(rootNode, []);
    return lines;
  }

  function getChosenChild(node) {
    if (!node || !node.children || node.children.length === 0) return null;
    const idx = state.activeBranchChoices[node.id] || 0;
    return node.children[Math.min(idx, node.children.length - 1)];
  }

  function getMainPathFromRoot(chapter) {
    const path = [chapter.root];
    let cur = chapter.root;
    while (cur && cur.children && cur.children.length > 0) {
      const next = getChosenChild(cur);
      path.push(next);
      cur = next;
    }
    return path;
  }

  function buildPathToNode(root, targetId) {
    const path = [];
    function dfs(node) {
      path.push(node);
      if (node.id === targetId) return true;
      for (const ch of (node.children || [])) {
        if (dfs(ch)) return true;
      }
      path.pop();
      return false;
    }
    return dfs(root) ? path : [root];
  }

  /* ---- Apply Settings ---- */
  function applySettings() {
    document.body.dataset.theme = state.settings.theme || 'emerald';
    Audio.setEnabled(state.settings.sound);
    dom.soundIcon.textContent = state.settings.sound ? '🔊' : '🔇';
    $('optCoords').checked = !!state.settings.coords;
    $('optSound').checked = !!state.settings.sound;
    $('optAutoHint').checked = !!state.settings.autoHint;
    $('optAutoPlay').checked = !!state.settings.autoPlay;
    document.querySelectorAll('#boardThemeGrid .theme-swatch').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.theme === state.settings.theme);
    });
    if (state.view === 'trainer') renderBoard();
  }

  /* ---- View Switching ---- */
  function showView(name) {
    clearDrillTimer();
    clearBotTimer();
    clearExamTimer();
    state.view = name;
    dom.viewHome.hidden = name !== 'home';
    dom.viewCourse.hidden = name !== 'course';
    dom.viewTrainer.hidden = name !== 'trainer';
    window.scrollTo({ top: 0, behavior: 'instant' });
    updateDueBadge();
    if (name === 'home') renderHome();
    if (name === 'course') renderCourse();
    if (name === 'trainer') renderTrainer();
  }

  function updateDueBadge() {
    const due = getDueChapters();
    dom.dueBadge.textContent = due.length;
    dom.dueBadge.hidden = due.length === 0;
  }

  /* ---- Mistake Tracking Helpers ---- */
  function getChapterMistakesMap(chId) {
    return (state.progress[chId] && state.progress[chId].mistakes) ? state.progress[chId].mistakes : {};
  }

  function recordMistake(chId, nodeId) {
    if (!state.progress[chId]) {
      state.progress[chId] = { attempts: 0, correct: 0, errors: 0, mastery: 0, intervalDays: 0, nextReview: 0, mistakes: {} };
    }
    if (!state.progress[chId].mistakes) state.progress[chId].mistakes = {};
    state.progress[chId].mistakes[nodeId] = (state.progress[chId].mistakes[nodeId] || 0) + 1;
    saveJSON(LS_KEYS.progress, state.progress);
  }

  function clearMistake(chId, nodeId) {
    const map = state.progress[chId]?.mistakes;
    if (map && map[nodeId]) {
      delete map[nodeId];
      saveJSON(LS_KEYS.progress, state.progress);
    }
  }

  function getMistakeCount(chId) {
    return Object.keys(getChapterMistakesMap(chId)).length;
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function buildSmartHint(expectedNode) {
    if (!expectedNode) return 'Попробуйте другой ход';
    if (expectedNode.checkmate) return 'Ищите матовый удар!';
    if (expectedNode.check) return 'Ищите ход с шахом!';
    if (expectedNode.castle === 'K' || expectedNode.castle === 'k') return 'Пора спрятать короля (короткая рокировка)';
    if (expectedNode.castle === 'Q' || expectedNode.castle === 'q') return 'Подумайте о длинной рокировке';
    if (expectedNode.capture) return 'Обратите внимание на выгодное взятие';
    const san = expectedNode.san || '';
    if (san.startsWith('N')) return 'Ищите активный ход конём';
    if (san.startsWith('B')) return 'Ищите сильный ход слоном';
    if (san.startsWith('Q')) return 'Обратите внимание на ход ферзём';
    if (san.startsWith('R')) return 'Подумайте об активизации ладьи';
    return 'Ищите ключевой пешечный ход';
  }

  /* ---- HOME VIEW ---- */
  function renderHome() {
    ensureTodayStats();
    const courses = getAllCourses();
    let totalChapters = 0;
    let masteredCount = 0;
    for (const c of courses) {
      for (const ch of c.chapters) {
        totalChapters++;
        if ((state.progress[ch.id]?.mastery || 0) >= 80) masteredCount++;
      }
    }

    $('statMastered').textContent = `${masteredCount} / ${totalChapters}`;
    $('statMasteredBar').style.width = totalChapters ? `${Math.round((masteredCount / totalChapters) * 100)}%` : '0%';

    const totMoves = state.stats.totalCorrect + state.stats.totalErrors;
    $('statAccuracy').textContent = totMoves > 0 ? `${Math.round((state.stats.totalCorrect / totMoves) * 100)}%` : '—';
    $('statToday').textContent = state.stats.reviewedToday || 0;
    $('statStreak').textContent = `${state.stats.streak || 0} дн.`;
    renderWeeklyChart();

    // Filter
    const filtered = courses.filter(c => {
      if (state.filter === 'all') return true;
      if (state.filter === 'traps') return c.id === 'opening-traps' || c.badge === 'Ловушки';
      if (state.filter === 'endgames') return c.id === 'endgames' || c.badge === 'Эндшпиль';
      if (state.filter === 'custom') return !!c.isCustom;
      if (state.filter === 'w') return c.chapters.some(ch => ch.side === 'w');
      if (state.filter === 'b') return c.chapters.some(ch => ch.side === 'b');
      return true;
    });

    if (filtered.length === 0) {
      dom.courseGrid.innerHTML = `<div class="empty-state">
        <p>${state.filter === 'custom' ? 'У вас пока нет импортированных курсов. Нажмите «Импорт PGN», чтобы загрузить любую студию Lichess или свой файл!' : 'Курсов по этому фильтру не найдено.'}</p>
      </div>`;
      return;
    }

    dom.courseGrid.innerHTML = filtered.map(c => {
      const done = c.chapters.filter(ch => (state.progress[ch.id]?.mastery || 0) >= 80).length;
      const pct = c.chapters.length ? Math.round((done / c.chapters.length) * 100) : 0;
      const totalLines = c.chapters.reduce((s, ch) => s + Engine.countLines(ch.root), 0);
      const badgeCls = c.isCustom ? 'badge-custom' : `badge-${c.color || 'emerald'}`;
      return `
        <div class="course-card" data-course-id="${esc(c.id)}" role="button" tabindex="0">
          <div class="course-card-top">
            <span class="course-badge ${badgeCls}">${esc(c.badge || (c.isCustom ? 'Мой PGN' : 'Курс'))}</span>
            <span class="course-level">${esc(c.level || `${c.chapters.length} гл.`)} ${c.isCustom ? `<button class="course-delete-btn" data-delete-course="${esc(c.id)}" title="Удалить курс">🗑</button>` : ''}</span>
          </div>
          <h3>${esc(c.title)}</h3>
          <p>${esc(c.description)}</p>
          <div class="course-card-foot">
            <div class="course-meta-row">
              <span>${c.chapters.length} гл. • ${totalLines} вар.</span>
              <span>${done}/${c.chapters.length} освоено</span>
            </div>
            <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
          </div>
        </div>
      `;
    }).join('');

    dom.courseGrid.querySelectorAll('.course-card').forEach(card => {
      card.addEventListener('click', e => {
        const delBtn = e.target.closest('[data-delete-course]');
        if (delBtn) {
          e.stopPropagation();
          const id = delBtn.dataset.deleteCourse;
          if (confirm('Удалить этот импортированный курс?')) {
            state.customCourses = state.customCourses.filter(cc => cc.id !== id);
            saveJSON(LS_KEYS.custom, state.customCourses);
            renderHome();
            updateDueBadge();
          }
          return;
        }
        state.currentCourseId = card.dataset.courseId;
        showView('course');
      });
    });
  }

  /* ---- COURSE VIEW ---- */
  function renderCourse() {
    const course = getCourse(state.currentCourseId);
    if (!course) { showView('home'); return; }

    dom.courseCrumbTitle.textContent = course.title;
    const done = course.chapters.filter(ch => (state.progress[ch.id]?.mastery || 0) >= 80).length;
    dom.courseHeader.innerHTML = `
      <div>
        <span class="course-badge ${course.isCustom ? 'badge-custom' : `badge-${course.color || 'emerald'}`}">${esc(course.badge || 'Курс')}</span>
        <h1>${esc(course.title)}</h1>
        <p>${esc(course.description)}</p>
      </div>
      <div>
        <button class="btn btn-primary" id="btnStartNextInCourse">
          ${done < course.chapters.length ? '▶ Продолжить обучение' : '↻ Повторить курс'}
        </button>
      </div>
    `;

    $('btnStartNextInCourse').addEventListener('click', () => {
      const nextCh = course.chapters.find(ch => (state.progress[ch.id]?.mastery || 0) < 80) || course.chapters[0];
      openChapter(course.id, nextCh.id, 'theory');
    });

    const now = Date.now();
    dom.chapterList.innerHTML = course.chapters.map((ch, idx) => {
      const p = state.progress[ch.id];
      const lines = Engine.countLines(ch.root);
      const isMastered = p && p.mastery >= 80;
      const isDue = p && p.nextReview && p.nextReview <= now;
      let statusHtml = `<div class="ch-status"><strong>Не изучена</strong><span>Готово к старту</span></div>`;
      if (isDue) {
        statusHtml = `<div class="ch-status due"><strong>Пора повторить</strong><span>Лучшее: ${p.mastery}%</span></div>`;
      } else if (isMastered) {
        statusHtml = `<div class="ch-status mastered"><strong>Освоена (${p.mastery}%)</strong><span>Повтор: ${formatInterval(p.intervalDays)}</span></div>`;
      } else if (p) {
        statusHtml = `<div class="ch-status"><strong>В процессе (${p.mastery}%)</strong><span>Попыток: ${p.attempts}</span></div>`;
      }
      return `
        <div class="chapter-row">
          <div class="chapter-num ${isMastered ? 'done' : ''}">${isMastered ? '✓' : idx + 1}</div>
          <div class="chapter-info">
            <h3>${esc(ch.title)}</h3>
            <div class="ch-sub">
              <span class="side-tag ${ch.side}">${ch.side === 'w' ? 'Белые' : 'Чёрные'}</span>
              <span>${esc(ch.subtitle || '')}</span>
              <span>${lines} вар.</span>
            </div>
          </div>
          ${statusHtml}
          <div class="ch-actions">
            ${getMistakeCount(ch.id) > 0 ? `<button class="btn btn-danger btn-sm" data-open-mode="mistakes" data-ch="${esc(ch.id)}" title="Отработать только варианты с ошибками">🎯 Ошибки (${getMistakeCount(ch.id)})</button>` : ''}
            <button class="btn btn-secondary btn-sm" data-open-mode="theory" data-ch="${esc(ch.id)}">Теория</button>
            <button class="btn btn-primary btn-sm" data-open-mode="drill" data-ch="${esc(ch.id)}">Закрепить</button>
          </div>
        </div>
      `;
    }).join('');

    dom.chapterList.querySelectorAll('[data-open-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const m = btn.dataset.openMode;
        if (m === 'mistakes') {
          openChapter(course.id, btn.dataset.ch, 'drill', { mistakesOnly: true });
        } else {
          openChapter(course.id, btn.dataset.ch, m);
        }
      });
    });
  }

  /* ---- OPEN CHAPTER & MODES ---- */
  function openChapter(courseId, chapterId, mode = 'theory', opts = {}) {
    const ch = getChapter(courseId, chapterId);
    if (!ch) return;
    clearDrillTimer();
    clearBotTimer();
    clearExamTimer();
    state.currentCourseId = courseId;
    state.currentChapterId = chapterId;
    state.mode = mode;
    state.flipped = ch.side === 'b';
    state.selectedSq = null;
    state.legalForSelected = [];
    state.userArrows = [];
    state.userCircles = [];
    state.activeBranchChoices = {};
    state.freeHistory = [];
    state.currentNode = ch.root;
    state.nodePath = [ch.root];
    state.boardState = Engine.loadFEN(ch.fen || Engine.START_FEN);
    state.lastMove = null;
    hideToast();
    hidePromo();

    if (mode === 'drill') {
      state.drill.lines = collectAllLines(ch.root);
      state.drill.lineIdx = 0;
      state.drill.stepIdx = 0;
      state.drill.ok = 0;
      state.drill.errors = 0;
      state.drill.stepErrors = 0;
      state.drill.hintLevel = 0;
      state.drill.shuffle = !!opts.shuffle;
      state.drill.mistakesOnly = !!opts.mistakesOnly;
      state.drill.sessionMistakes = [];
      state.drill.busy = false;
      state.drill.finished = false;
    } else if (mode === 'free') {
      state.freeHistory = [{ state: state.boardState, lastMove: null, san: null }];
    }
    showView('trainer');
    if (mode === 'drill') {
      startDrill({ shuffle: !!opts.shuffle, mistakesOnly: !!opts.mistakesOnly });
    } else if (mode === 'theory' && opts.startNodeId) {
      const path = buildPathToNode(ch.root, opts.startNodeId);
      state.nodePath = path;
      state.currentNode = path[path.length - 1];
      state.boardState = Engine.loadFEN(state.currentNode.fen);
      state.lastMove = state.currentNode.from ? { from: state.currentNode.from, to: state.currentNode.to } : null;
      renderTrainer();
    }
  }

  function switchMode(newMode) {
    if (state.mode === newMode) return;
    const ch = getCurrentChapter();
    if (!ch) return;
    clearDrillTimer();
    clearBotTimer();
    hideToast();
    hidePromo();
    state.mode = newMode;
    state.selectedSq = null;
    state.legalForSelected = [];
    state.userArrows = [];
    state.userCircles = [];

    if (newMode === 'drill') {
      startDrill();
    } else if (newMode === 'bot') {
      startBotFromCurrent(ch.side);
    } else if (newMode === 'theory') {
      state.currentNode = ch.root;
      state.nodePath = [ch.root];
      state.boardState = Engine.loadFEN(ch.fen || Engine.START_FEN);
      state.lastMove = null;
    } else if (newMode === 'free') {
      state.freeHistory = [{ state: state.boardState, lastMove: state.lastMove, san: state.currentNode?.san || null }];
    }
    renderTrainer();
  }

  /* ---- DRILL ENGINE ---- */
  function clearDrillTimer() {
    if (state.drill.timer) {
      clearTimeout(state.drill.timer);
      state.drill.timer = null;
    }
  }

  function startDrill(opts = {}) {
    const ch = getCurrentChapter();
    if (!ch) return;
    clearDrillTimer();
    const useShuffle = opts.shuffle !== undefined ? !!opts.shuffle : !!state.drill.shuffle;
    const useMistakes = opts.mistakesOnly !== undefined ? !!opts.mistakesOnly : false;
    let lines = collectAllLines(ch.root);
    let actualMistakesOnly = useMistakes;

    if (useMistakes) {
      const mMap = getChapterMistakesMap(ch.id);
      const filtered = lines.filter(line => line.some(n => mMap[n.id]));
      if (filtered.length > 0) {
        lines = filtered;
      } else {
        actualMistakesOnly = false;
        showToast('Ошибок по этой главе нет — запускаем все варианты!', 'info', 1400);
      }
    }
    if (useShuffle && lines.length > 1) {
      lines = shuffleArray(lines);
    }

    state.drill = {
      lines,
      lineIdx: 0,
      stepIdx: 0,
      ok: 0,
      errors: 0,
      stepErrors: 0,
      hintLevel: 0,
      shuffle: useShuffle,
      mistakesOnly: actualMistakesOnly,
      sessionMistakes: [],
      busy: false,
      wrongFlashSq: null,
      timer: null,
      finished: false
    };
    loadDrillLine(0);
  }

  function findPrevUserStepIdx(line, fromIdx, side) {
    for (let i = fromIdx - 1; i >= 0; i--) {
      if (line[i].turn === side) return i;
    }
    return -1;
  }

  function canUndoDrill() {
    if (state.mode !== 'drill') return false;
    const ch = getCurrentChapter();
    const line = state.drill.lines[state.drill.lineIdx];
    if (!ch || !line) return false;
    return findPrevUserStepIdx(line, state.drill.stepIdx, ch.side) >= 0;
  }

  function undoDrillMove() {
    if (state.mode !== 'drill') return;
    const ch = getCurrentChapter();
    const line = state.drill.lines[state.drill.lineIdx];
    if (!ch || !line) return;
    const targetIdx = findPrevUserStepIdx(line, state.drill.stepIdx, ch.side);
    if (targetIdx < 0) return;

    clearDrillTimer();
    hideToast();
    state.drill.finished = false;
    state.drill.busy = false;
    state.drill.stepIdx = targetIdx;
    state.drill.stepErrors = 0;
    state.drill.hintLevel = 0;
    state.drill.wrongFlashSq = null;
    state.selectedSq = null;
    state.legalForSelected = [];
    state.userArrows = [];
    state.userCircles = [];

    if (targetIdx === 0) {
      state.currentNode = ch.root;
      state.nodePath = [ch.root];
      state.boardState = Engine.loadFEN(ch.fen || Engine.START_FEN);
      state.lastMove = null;
    } else {
      const prevNode = line[targetIdx - 1];
      playNodeTransition(prevNode, true);
    }
    Audio.play('move');
    showToast('↩ Ход возвращён', 'info', 900);
    renderTrainer();
  }

  function loadDrillLine(idx) {
    const ch = getCurrentChapter();
    if (!ch || !state.drill.lines[idx]) return;
    clearDrillTimer();
    state.drill.lineIdx = idx;
    state.drill.stepIdx = 0;
    state.drill.stepErrors = 0;
    state.drill.hintLevel = 0;
    state.drill.busy = false;
    state.currentNode = ch.root;
    state.nodePath = [ch.root];
    state.boardState = Engine.loadFEN(ch.fen || Engine.START_FEN);
    state.lastMove = null;
    state.selectedSq = null;
    state.legalForSelected = [];
    state.userArrows = [];
    state.userCircles = [];
    advanceOpponentMoves();
  }

  function advanceOpponentMoves() {
    const ch = getCurrentChapter();
    const line = state.drill.lines[state.drill.lineIdx];
    if (!ch || !line) return;

    if (state.drill.stepIdx >= line.length) {
      finishCurrentDrillLine();
      return;
    }

    const nextNode = line[state.drill.stepIdx];
    if (nextNode.turn !== ch.side) {
      state.drill.busy = true;
      const delay = state.settings.autoPlay ? 360 : 80;
      state.drill.timer = setTimeout(() => {
        playNodeTransition(nextNode, false);
        state.drill.stepIdx += 1;
        state.drill.busy = false;
        renderTrainer();
        // Chain if still opponent's turn or line ended
        advanceOpponentMoves();
      }, delay);
    } else {
      state.drill.busy = false;
      renderTrainer();
    }
  }

  function playNodeTransition(node, silent) {
    state.currentNode = node;
    state.nodePath = buildPathToNode(getCurrentChapter().root, node.id);
    state.boardState = Engine.loadFEN(node.fen);
    state.lastMove = node.from && node.to ? { from: node.from, to: node.to } : null;
    if (!silent && node.from && node.to) {
      state.pendingAnim = { from: node.from, to: node.to, castle: node.castle || null };
    }
    if (!silent) {
      if (node.check) Audio.play('check');
      else if (node.castle) Audio.play('castle');
      else if (node.capture) Audio.play('capture');
      else Audio.play('move');
    }
  }

  function finishCurrentDrillLine() {
    const nextIdx = state.drill.lineIdx + 1;
    if (nextIdx < state.drill.lines.length) {
      showToast(`✓ Вариант ${nextIdx} из ${state.drill.lines.length} пройден!`, 'ok');
      Audio.play('correct');
      state.drill.busy = true;
      state.drill.timer = setTimeout(() => {
        hideToast();
        loadDrillLine(nextIdx);
        renderTrainer();
      }, 950);
    } else {
      // All lines done!
      state.drill.finished = true;
      state.drill.busy = false;
      const ch = getCurrentChapter();
      const res = recordChapterCompletion(ch.id, state.drill.ok, state.drill.errors);
      Audio.play('complete');
      updateDueBadge();
      $('completeScore').textContent = `${res.acc}%`;
      $('cmpCorrect').textContent = state.drill.ok;
      $('cmpErrors').textContent = state.drill.errors;
      $('cmpNextReview').textContent = formatInterval(res.intervalDays);
      $('completeDesc').textContent = res.acc >= 90
        ? 'Блестяще! Вы уверенно знаете все варианты этой главы.'
        : res.acc >= 75
          ? 'Хороший результат! Повторите главу по расписанию.'
          : 'Отличное начало! Попробуйте ещё раз для 100% точности.';
      const hasMistakes = getMistakeCount(ch.id) > 0;
      dom.btnCompleteMistakes.hidden = !hasMistakes;
      if (hasMistakes) {
        dom.btnCompleteMistakes.textContent = `🎯 Ошибки (${getMistakeCount(ch.id)})`;
      }
      dom.completeModal.hidden = false;
    }
  }

  function handleDrillUserMove(moveObj) {
    if (state.drill.busy || state.drill.finished) return;
    const line = state.drill.lines[state.drill.lineIdx];
    const expected = line && line[state.drill.stepIdx];
    if (!expected) return;

    const uci = Engine.moveToUCI(moveObj);
    // Also accept any sibling alternative at the SAME parent node that belongs to user's side? No, drill current line strictly, OR notify if it's another branch!
    if (uci === expected.uci) {
      const ch = getCurrentChapter();
      state.drill.ok += 1;
      if (state.drill.stepErrors === 0) {
        clearMistake(ch.id, expected.id);
      }
      state.drill.stepErrors = 0;
      state.drill.hintLevel = 0;
      state.selectedSq = null;
      state.legalForSelected = [];
      state.userArrows = [];
      state.userCircles = [];
      playNodeTransition(expected, false);
      state.drill.stepIdx += 1;
      showToast(`✓ Верно: ${expected.san}`, 'ok', 750);
      renderTrainer();
      advanceOpponentMoves();
    } else {
      // Check if it's a valid alternative from the chapter tree
      const altMatch = (state.currentNode.children || []).find(c => c.uci === uci && c.id !== expected.id);
      if (altMatch) {
        showToast(`Тоже хорошо (${altMatch.san}), но сейчас отрабатываем ${expected.san}`, 'info', 1400);
        Audio.play('move');
        return;
      }
      const ch = getCurrentChapter();
      state.drill.errors += 1;
      state.drill.stepErrors += 1;
      recordMistake(ch.id, expected.id);
      if (!state.drill.sessionMistakes.includes(expected.id)) {
        state.drill.sessionMistakes.push(expected.id);
      }
      state.selectedSq = null;
      state.legalForSelected = [];
      const toSq = Engine.indexToSq(moveObj.to);
      state.drill.wrongFlashSq = toSq;
      dom.boardWrap.classList.remove('shake');
      void dom.boardWrap.offsetWidth;
      dom.boardWrap.classList.add('shake');
      Audio.play('wrong');
      const smartTip = state.drill.stepErrors >= 2
        ? `✗ ${buildSmartHint(expected)}`
        : '✗ Не тот ход — попробуйте снова';
      showToast(smartTip, 'err', state.drill.stepErrors >= 2 ? 1700 : 1100);
      if (state.settings.autoHint && state.drill.stepErrors >= 2 && state.drill.hintLevel < 1) {
        state.drill.hintLevel = 1;
      }
      renderTrainer();
      setTimeout(() => {
        if (state.drill.wrongFlashSq === toSq) {
          state.drill.wrongFlashSq = null;
          renderBoard();
        }
      }, 500);
    }
  }

  /* ---- Toast & Promotion ---- */
  let toastTimer = null;
  function showToast(msg, kind = 'info', dur = 1600) {
    clearTimeout(toastTimer);
    dom.drillToast.textContent = msg;
    dom.drillToast.className = `drill-toast ${kind}`;
    dom.drillToast.hidden = false;
    toastTimer = setTimeout(hideToast, dur);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    dom.drillToast.hidden = true;
  }

  function showPromotionDialog(color, choices, onSelect) {
    const order = ['q', 'r', 'b', 'n'];
    dom.promotionDialog.innerHTML = `
      <div class="promo-box">
        <p>Превращение пешки</p>
        <div class="promo-choices">
          ${order.map(pt => {
            const pChar = color === 'w' ? pt.toUpperCase() : pt;
            return `<button class="promo-btn" data-promo="${pt}">${Pieces.getPieceSVG(pChar)}</button>`;
          }).join('')}
        </div>
      </div>
    `;
    dom.promotionDialog.hidden = false;
    dom.promotionDialog.querySelectorAll('.promo-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const picked = choices.find(m => m.promotion === btn.dataset.promo) || choices[0];
        hidePromo();
        onSelect(picked);
      });
    });
  }
  function hidePromo() {
    dom.promotionDialog.hidden = true;
  }

  /* ---- Attempt Move from UI ---- */
  function tryPlayMove(fromIdx, toIdx) {
    if (state.mode === 'bot') {
      if (state.bot.thinking || state.bot.gameOver || state.boardState.turn !== state.bot.userSide) return;
      const legal = Engine.generateLegalMoves(state.boardState, fromIdx);
      const matching = legal.filter(m => m.to === toIdx);
      if (matching.length === 0) return;
      if (matching.length > 1 && matching[0].promotion) {
        showPromotionDialog(state.boardState.turn, matching, handleBotUserMove);
      } else {
        handleBotUserMove(matching[0]);
      }
      return;
    }
    if (state.mode === 'exam') {
      if (state.exam.answered || !state.exam.currentItem) return;
      const legal = Engine.generateLegalMoves(state.boardState, fromIdx);
      const matching = legal.filter(m => m.to === toIdx);
      if (matching.length === 0) return;
      if (matching.length > 1 && matching[0].promotion) {
        showPromotionDialog(state.boardState.turn, matching, handleExamUserMove);
      } else {
        handleExamUserMove(matching[0]);
      }
      return;
    }
    if (state.mode === 'drill' && (state.drill.busy || state.drill.finished)) return;
    const ch = getCurrentChapter();
    if (state.mode === 'drill' && state.boardState.turn !== ch.side) return;

    const legal = Engine.generateLegalMoves(state.boardState, fromIdx);
    const matching = legal.filter(m => m.to === toIdx);
    if (matching.length === 0) return;

    const finalize = (moveObj) => {
      if (state.mode === 'drill') {
        handleDrillUserMove(moveObj);
      } else if (state.mode === 'theory') {
        // If move matches a child node in theory, follow it!
        const uci = Engine.moveToUCI(moveObj);
        const childIdx = (state.currentNode.children || []).findIndex(c => c.uci === uci);
        if (childIdx !== -1) {
          state.activeBranchChoices[state.currentNode.id] = childIdx;
          const next = state.currentNode.children[childIdx];
          state.selectedSq = null;
          state.legalForSelected = [];
          state.userArrows = [];
          state.userCircles = [];
          playNodeTransition(next, false);
          renderTrainer();
        } else {
          // Otherwise jump cleanly into free exploration from here
          const applied = Engine.applyMove(state.boardState, moveObj);
          state.mode = 'free';
          state.freeHistory = [
            { state: state.boardState, lastMove: state.lastMove, san: state.currentNode?.san || null },
            { state: applied.state, lastMove: { from: applied.from, to: applied.to }, san: applied.san }
          ];
          state.boardState = applied.state;
          state.lastMove = { from: applied.from, to: applied.to };
          state.pendingAnim = { from: applied.from, to: applied.to, castle: applied.castle || null };
          state.selectedSq = null;
          state.legalForSelected = [];
          playAppliedSound(applied);
          renderTrainer();
        }
      } else if (state.mode === 'free') {
        const applied = Engine.applyMove(state.boardState, moveObj);
        state.freeHistory.push({ state: applied.state, lastMove: { from: applied.from, to: applied.to }, san: applied.san });
        state.boardState = applied.state;
        state.lastMove = { from: applied.from, to: applied.to };
        state.pendingAnim = { from: applied.from, to: applied.to, castle: applied.castle || null };
        state.selectedSq = null;
        state.legalForSelected = [];
        playAppliedSound(applied);
        renderTrainer();
      }
    };

    if (matching.length > 1 && matching[0].promotion) {
      showPromotionDialog(state.boardState.turn, matching, finalize);
    } else {
      finalize(matching[0]);
    }
  }

  function playAppliedSound(applied) {
    if (applied.check) Audio.play('check');
    else if (applied.castle) Audio.play('castle');
    else if (applied.capture) Audio.play('capture');
    else Audio.play('move');
  }

  /* ---- CAPTURED PIECES & MATERIAL ---- */
  function computeMaterial(board) {
    const start = { P: 8, N: 2, B: 2, R: 2, Q: 1, p: 8, n: 2, b: 2, r: 2, q: 1 };
    const values = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    const counts = { P: 0, N: 0, B: 0, R: 0, Q: 0, p: 0, n: 0, b: 0, r: 0, q: 0 };
    for (const p of board) {
      if (p && counts[p] !== undefined) counts[p]++;
    }
    const order = ['q', 'r', 'b', 'n', 'p'];
    const capturedByWhite = []; // black pieces missing
    const capturedByBlack = []; // white pieces missing
    let wMat = 0, bMat = 0;

    for (const pt of order) {
      const wMissing = Math.max(0, start[pt.toUpperCase()] - counts[pt.toUpperCase()]);
      const bMissing = Math.max(0, start[pt] - counts[pt]);
      for (let i = 0; i < bMissing; i++) capturedByWhite.push(pt);
      for (let i = 0; i < wMissing; i++) capturedByBlack.push(pt.toUpperCase());
      wMat += counts[pt.toUpperCase()] * values[pt];
      bMat += counts[pt] * values[pt];
    }
    return {
      capturedByWhite,
      capturedByBlack,
      diff: wMat - bMat // >0 white up, <0 black up
    };
  }

  function renderCapturedStrips() {
    if (!dom.capTop || !dom.capBottom) return;
    const mat = computeMaterial(state.boardState.board);
    const bottomColor = state.flipped ? 'b' : 'w';
    const topColor = Engine.oppColor(bottomColor);

    const buildHTML = (color) => {
      const list = color === 'w' ? mat.capturedByWhite : mat.capturedByBlack;
      const adv = color === 'w' ? mat.diff : -mat.diff;
      const icons = list.map(p => `<span class="cap-piece">${Pieces.getPieceSVG(p)}</span>`).join('');
      const badge = adv > 0 ? `<span class="mat-badge">+${adv}</span>` : '';
      return icons + badge;
    };

    dom.capTop.innerHTML = buildHTML(topColor);
    dom.capBottom.innerHTML = buildHTML(bottomColor);
  }

  /* ---- EXAM MODE (MIXED SPRINT / 3 LIVES + BLITZ TIMER) ---- */
  function clearExamTimer() {
    if (state.exam.autoTimer) {
      clearTimeout(state.exam.autoTimer);
      state.exam.autoTimer = null;
    }
    if (state.exam.tickTimer) {
      clearInterval(state.exam.tickTimer);
      state.exam.tickTimer = null;
    }
  }

  function startExamTurnTimer() {
    if (state.exam.tickTimer) {
      clearInterval(state.exam.tickTimer);
      state.exam.tickTimer = null;
    }
    const sec = state.exam.timerSec || 0;
    const badge = $('examTimerBadge');
    const wrap = $('examTimerBarWrap');
    const bar = $('examTimerBar');
    if (sec <= 0 || state.exam.answered) {
      if (badge) badge.hidden = true;
      if (wrap) wrap.hidden = true;
      return;
    }
    state.exam.timerEnd = Date.now() + sec * 1000;
    if (badge) badge.hidden = false;
    if (wrap) wrap.hidden = false;

    const tick = () => {
      if (state.mode !== 'exam' || state.exam.answered) {
        clearInterval(state.exam.tickTimer);
        state.exam.tickTimer = null;
        return;
      }
      const leftMs = Math.max(0, state.exam.timerEnd - Date.now());
      const leftSec = Math.ceil(leftMs / 1000);
      const pct = Math.max(0, Math.min(100, (leftMs / (sec * 1000)) * 100));
      if (badge) {
        badge.textContent = `⏱ ${leftSec}с`;
        badge.classList.toggle('urgent', leftSec <= 3);
      }
      if (bar) {
        bar.style.width = `${pct}%`;
        bar.classList.toggle('urgent', leftSec <= 3);
      }
      if (leftMs <= 0) {
        clearInterval(state.exam.tickTimer);
        state.exam.tickTimer = null;
        handleExamTimeout();
      }
    };
    tick();
    state.exam.tickTimer = setInterval(tick, 100);
  }

  function handleExamTimeout() {
    const item = state.exam.currentItem;
    if (!item || state.exam.answered) return;
    state.exam.answered = true;
    state.exam.wrong += 1;
    if (state.exam.format === 'survival') state.exam.lives -= 1;
    state.exam.hintLevel = 2;
    state.selectedSq = null;
    state.legalForSelected = [];
    $('btnExamNext').disabled = false;
    Audio.play('wrong');
    showToast(`⏱ Время вышло! Ответ: ${item.expected.san}`, 'err', 1800);
    renderTrainer();
    if (state.exam.format === 'survival' && state.exam.lives <= 0) {
      state.exam.autoTimer = setTimeout(finishExamSession, 1250);
    }
  }

  function buildExamPool(source, color) {
    const courses = getAllCourses();
    const chosenCourses = courses.filter(c => {
      if (source === 'traps') return c.id === 'opening-traps' || c.badge === 'Ловушки';
      if (source === 'custom') return !!c.isCustom;
      return true;
    });

    const pool = [];
    for (const course of chosenCourses) {
      for (const ch of course.chapters) {
        if (source === 'studied' && !state.progress[ch.id]) continue;
        if (color !== 'both' && ch.side !== color) continue;
        const lines = collectAllLines(ch.root);
        const seenParents = new Set();
        for (const line of lines) {
          for (let i = 0; i < line.length; i++) {
            const node = line[i];
            if (node.turn !== ch.side) continue;
            // Skip trivial 1.e4/1.d4 first moves in giant mixed pool unless trap/custom
            if (i === 0 && ch.side === 'w' && source === 'all' && course.id !== 'opening-traps') continue;
            const parentNode = i === 0 ? ch.root : line[i - 1];
            const key = `${ch.id}:${parentNode.id}`;
            if (seenParents.has(key)) continue;
            seenParents.add(key);
            pool.push({ course, ch, parentNode, expected: node });
          }
        }
      }
    }
    return shuffleArray(pool);
  }

  function startExamSession() {
    clearDrillTimer();
    clearExamTimer();
    const source = $('examSource').value;
    const color = $('examColor').value;
    const format = $('examFormat').value;
    const timerSec = parseInt($('examTimerSec').value, 10) || 0;
    let pool = buildExamPool(source, color);

    if (pool.length === 0) {
      showToast('Нет позиций для выбранного фильтра — запустили микс по всем курсам', 'info', 2000);
      pool = buildExamPool('all', 'both');
    }
    const maxItems = format === 'survival' ? pool.length : Math.min(pool.length, parseInt(format, 10) || 10);

    state.exam = {
      active: true,
      format,
      source,
      color,
      pool: pool.slice(0, maxItems),
      index: 0,
      score: 0,
      right: 0,
      wrong: 0,
      lives: format === 'survival' ? 3 : 99,
      hintLevel: 0,
      answered: false,
      currentItem: null,
      autoTimer: null,
      timerSec,
      timerEnd: 0,
      tickTimer: null,
      best: loadJSON(LS_KEYS.examBest, 0)
    };
    state.mode = 'exam';
    dom.examModal.hidden = true;
    loadExamItem(0);
    showView('trainer');
  }

  function loadExamItem(idx) {
    clearExamTimer();
    hideToast();
    hidePromo();
    const item = state.exam.pool[idx];
    if (!item) {
      finishExamSession();
      return;
    }
    state.exam.index = idx;
    state.exam.currentItem = item;
    state.exam.answered = false;
    state.exam.hintLevel = 0;
    state.currentCourseId = item.course.id;
    state.currentChapterId = item.ch.id;
    state.flipped = item.ch.side === 'b';
    state.currentNode = item.parentNode;
    state.nodePath = buildPathToNode(item.ch.root, item.parentNode.id);
    state.boardState = Engine.loadFEN(item.parentNode.fen);
    state.lastMove = item.parentNode.from ? { from: item.parentNode.from, to: item.parentNode.to } : null;
    state.pendingAnim = null;
    state.selectedSq = null;
    state.legalForSelected = [];
    state.userArrows = [];
    state.userCircles = [];
    $('btnExamNext').disabled = true;
    renderTrainer();
    startExamTurnTimer();
  }

  function handleExamUserMove(moveObj) {
    const item = state.exam.currentItem;
    if (!item || state.exam.answered) return;
    const uci = Engine.moveToUCI(moveObj);
    const matchesAny = (item.parentNode.children || []).find(c => c.uci === uci);
    state.exam.answered = true;
    state.selectedSq = null;
    state.legalForSelected = [];
    $('btnExamNext').disabled = false;

    if (matchesAny) {
      state.exam.right += 1;
      state.exam.score += 1;
      if (state.exam.score > state.exam.best) {
        state.exam.best = state.exam.score;
        saveJSON(LS_KEYS.examBest, state.exam.best);
      }
      playNodeTransition(matchesAny, false);
      Audio.play('correct');
      showToast(`✓ Верно: ${matchesAny.san}`, 'ok', 950);
      renderTrainer();
      state.exam.autoTimer = setTimeout(() => {
        if (state.mode !== 'exam' || !state.exam.answered) return;
        loadExamItem(state.exam.index + 1);
      }, 1050);
    } else {
      state.exam.wrong += 1;
      if (state.exam.format === 'survival') state.exam.lives -= 1;
      state.exam.hintLevel = 2;
      state.drill.wrongFlashSq = Engine.indexToSq(moveObj.to);
      dom.boardWrap.classList.remove('shake');
      void dom.boardWrap.offsetWidth;
      dom.boardWrap.classList.add('shake');
      Audio.play('wrong');
      showToast(`✗ Правильный ход: ${item.expected.san}`, 'err', 1700);
      renderTrainer();
      setTimeout(() => {
        state.drill.wrongFlashSq = null;
        if (state.mode === 'exam') renderBoard();
      }, 500);
      if (state.exam.format === 'survival' && state.exam.lives <= 0) {
        state.exam.autoTimer = setTimeout(finishExamSession, 1250);
      }
    }
  }

  function finishExamSession() {
    clearExamTimer();
    recordDailyHistory(state.exam.right, state.exam.wrong);
    state.stats.totalCorrect += state.exam.right;
    state.stats.totalErrors += state.exam.wrong;
    saveJSON(LS_KEYS.stats, state.stats);
    const total = Math.max(1, state.exam.right + state.exam.wrong);
    const acc = Math.round((state.exam.right / total) * 100);
    $('examResScore').textContent = state.exam.score;
    $('examResRight').textContent = state.exam.right;
    $('examResWrong').textContent = state.exam.wrong;
    $('examResBest').textContent = state.exam.best;
    $('examResultTitle').textContent = state.exam.format === 'survival' && state.exam.lives <= 0
      ? '💔 Жизни закончились'
      : '🏁 Экзамен завершён!';
    $('examResDesc').textContent = `Точность ответов: ${acc}%.${state.exam.score >= state.exam.best && state.exam.score > 0 ? ' Новый личный рекорд!' : ''}`;
    dom.examResultModal.hidden = false;
  }

  /* ---- PLAY VS BOT & ENGINE EVAL BAR ---- */
  function clearBotTimer() {
    if (state.bot.timer) {
      clearTimeout(state.bot.timer);
      state.bot.timer = null;
    }
  }

  function startBotFromCurrent(userSide) {
    clearBotTimer();
    clearDrillTimer();
    clearExamTimer();
    const startFen = Engine.toFEN(state.boardState);
    const side = userSide || state.boardState.turn;
    const level = parseInt($('botLevelSelect')?.value, 10) || state.bot.level || 1600;
    state.bot = {
      level,
      userSide: side,
      history: [{ state: state.boardState, lastMove: state.lastMove, san: null }],
      thinking: false,
      gameOver: false,
      hintArrow: null,
      startFen,
      startLastMove: state.lastMove
    };
    state.flipped = side === 'b';
    state.mode = 'bot';
    state.selectedSq = null;
    state.legalForSelected = [];
    state.userArrows = [];
    state.userCircles = [];
    renderTrainer();
    maybeRunBotTurn();
  }

  function checkBotGameOver() {
    const legal = Engine.generateLegalMoves(state.boardState);
    if (legal.length === 0) {
      state.bot.gameOver = true;
      if (Engine.isInCheck(state.boardState, state.boardState.turn)) {
        const userWon = state.boardState.turn !== state.bot.userSide;
        Audio.play(userWon ? 'complete' : 'wrong');
        showToast(userWon ? '🎉 МАТ! Вы победили бота!' : 'Мат — бот выиграл. Попробуйте ещё!', userWon ? 'ok' : 'err', 3500);
      } else {
        Audio.play('move');
        showToast('½–½ Пат (ничья)', 'info', 3000);
      }
      return true;
    }
    if (state.boardState.halfmove >= 100) {
      state.bot.gameOver = true;
      showToast('½–½ Ничья по правилу 50 ходов', 'info', 3000);
      return true;
    }
    return false;
  }

  function handleBotUserMove(moveObj) {
    const applied = Engine.applyMove(state.boardState, moveObj);
    state.bot.history.push({ state: applied.state, lastMove: { from: applied.from, to: applied.to }, san: applied.san });
    state.boardState = applied.state;
    state.lastMove = { from: applied.from, to: applied.to };
    state.pendingAnim = { from: applied.from, to: applied.to, castle: applied.castle || null };
    state.bot.hintArrow = null;
    state.selectedSq = null;
    state.legalForSelected = [];
    playAppliedSound(applied);
    checkBotGameOver();
    renderTrainer();
    if (!state.bot.gameOver) maybeRunBotTurn();
  }

  function maybeRunBotTurn() {
    if (state.mode !== 'bot' || state.bot.gameOver || state.boardState.turn === state.bot.userSide) return;
    state.bot.thinking = true;
    renderTrainer();
    state.bot.timer = setTimeout(() => {
      if (state.mode !== 'bot' || state.bot.gameOver) return;
      const res = Bot.searchLocal(state.boardState, { level: state.bot.level });
      state.bot.thinking = false;
      if (!res || !res.bestMove) {
        checkBotGameOver();
        renderTrainer();
        return;
      }
      const applied = Engine.applyMove(state.boardState, res.bestMove);
      state.bot.history.push({ state: applied.state, lastMove: { from: applied.from, to: applied.to }, san: applied.san });
      state.boardState = applied.state;
      state.lastMove = { from: applied.from, to: applied.to };
      state.pendingAnim = { from: applied.from, to: applied.to, castle: applied.castle || null };
      state.bot.hintArrow = null;
      playAppliedSound(applied);
      checkBotGameOver();
      renderTrainer();
    }, 320);
  }

  function renderEvalBarUI() {
    const show = state.mode === 'theory' || state.mode === 'free' || state.mode === 'bot';
    if (dom.evalBar) dom.evalBar.hidden = !show;
    if (!show) return;

    const pct = Bot.evalToWhitePct(state.eval.scoreCp, state.eval.mate);
    const label = Bot.formatEval(state.eval.scoreCp, state.eval.mate);
    dom.evalBar.classList.toggle('flipped', state.flipped);
    dom.evalFill.style.height = `${pct}%`;
    dom.evalLabel.textContent = label;
    const blackAdv = state.eval.mate !== null ? state.eval.mate < 0 : (state.eval.scoreCp || 0) < -5;
    dom.evalLabel.classList.toggle('neg', blackAdv);

    const srcText = state.eval.source === 'cloud' ? 'Stockfish ☁' : 'Локальный';
    if (dom.evalSourceTag) dom.evalSourceTag.textContent = srcText;
    if ($('botEvalBadge')) $('botEvalBadge').textContent = label;
    if ($('botSourceTag')) $('botSourceTag').textContent = srcText;
    if ($('botBestMoveHint')) {
      $('botBestMoveHint').textContent = state.eval.bestSan
        ? `Лучший ход: ${state.eval.bestSan}`
        : 'Анализ позиции…';
    }
    if (dom.btnToggleBestArrow) {
      dom.btnToggleBestArrow.classList.toggle('active-toggle', !!state.eval.showBestArrow);
    }
  }

  function scheduleEvalUpdate() {
    const show = state.mode === 'theory' || state.mode === 'free' || state.mode === 'bot';
    if (dom.evalBar) dom.evalBar.hidden = !show;
    if (!show) return;
    if (state.eval.timer) clearTimeout(state.eval.timer);

    const fen = Engine.toFEN(state.boardState);
    const snapState = state.boardState;
    const myReq = ++state.eval.reqId;

    state.eval.timer = setTimeout(async () => {
      // 1. Instant local alpha-beta eval (works 100% offline!)
      const localRes = Bot.searchLocal(snapState, { depth: 2, maxMs: 220, wantEval: true });
      if (myReq !== state.eval.reqId) return;
      state.eval.scoreCp = localRes.scoreCp;
      state.eval.mate = localRes.mate;
      state.eval.bestFrom = localRes.from || null;
      state.eval.bestTo = localRes.to || null;
      state.eval.bestSan = localRes.san || null;
      state.eval.source = 'local';
      renderEvalBarUI();
      if (state.eval.showBestArrow) renderOverlay();

      // 2. Upgrade to Lichess Stockfish Cloud Eval if online!
      const cloudRes = await Bot.fetchCloudEval(fen);
      if (myReq !== state.eval.reqId || !cloudRes) return;
      state.eval.scoreCp = cloudRes.scoreCp;
      state.eval.mate = cloudRes.mate;
      state.eval.bestFrom = cloudRes.from;
      state.eval.bestTo = cloudRes.to;
      state.eval.bestSan = cloudRes.san;
      state.eval.source = 'cloud';
      renderEvalBarUI();
      if (state.eval.showBestArrow) renderOverlay();
    }, 180);
  }

  /* ---- TRAINER RENDERING ---- */
  function renderTrainer() {
    const course = getCourse(state.currentCourseId);
    const ch = getCurrentChapter();
    if (!course || !ch) { showView('home'); return; }

    const isExam = state.mode === 'exam';
    const isBot = state.mode === 'bot';
    dom.chapterTitle.textContent = isExam ? 'Экзамен вперемешку' : (isBot ? `Спаринг с ботом (${state.bot.level})` : ch.title);
    dom.chapterSubtitle.textContent = isExam
      ? `Вопрос ${state.exam.index + 1}${state.exam.format !== 'survival' ? ' из ' + state.exam.pool.length : ''}`
      : (isBot ? `${ch.title}` : (ch.subtitle || course.title));

    // Mode tabs
    document.querySelectorAll('.mode-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.mode === state.mode);
      tab.hidden = isExam;
    });

    // Strips
    const bottomColor = state.flipped ? 'b' : 'w';
    const topColor = Engine.oppColor(bottomColor);
    const activeUserSide = isBot ? state.bot.userSide : ch.side;
    dom.dotTop.className = `side-dot ${topColor}`;
    dom.dotBottom.className = `side-dot ${bottomColor}`;
    dom.labelTop.textContent = `${topColor === 'w' ? 'Белые' : 'Чёрные'}${topColor === activeUserSide ? ' (Вы)' : (isBot ? ` (Бот ${state.bot.level})` : ' (Соперник)')}`;
    dom.labelBottom.textContent = `${bottomColor === 'w' ? 'Белые' : 'Чёрные'}${bottomColor === activeUserSide ? ' (Вы)' : (isBot ? ` (Бот ${state.bot.level})` : ' (Соперник)')}`;
    dom.turnTop.hidden = state.boardState.turn !== topColor;
    dom.turnBottom.hidden = state.boardState.turn !== bottomColor;
    renderCapturedStrips();

    // Controls visibility
    dom.theoryControls.hidden = state.mode === 'drill' || isExam || isBot;
    dom.engineMiniBar.hidden = !(state.mode === 'theory' || state.mode === 'free');
    dom.drillControls.hidden = state.mode !== 'drill';
    dom.examControls.hidden = !isExam;
    dom.botControls.hidden = !isBot;
    dom.drillStatusCard.hidden = state.mode !== 'drill';
    dom.examStatusCard.hidden = !isExam;
    dom.botStatusCard.hidden = !isBot;
    $('notesCard').hidden = (isExam && !state.exam.answered) || isBot;
    document.querySelector('.chapter-nav-footer').hidden = isExam || isBot;

    if (isBot) {
      $('botKicker').textContent = `Спаринг с ботом ${state.bot.level}`;
      $('botPrompt').textContent = state.bot.gameOver
        ? 'Партия завершена'
        : (state.bot.thinking ? 'Бот думает…' : `Ваш ход за ${state.bot.userSide === 'w' ? 'белых' : 'чёрных'}`);
      $('btnBotUndo').disabled = state.bot.history.length <= 1;
      $('botLevelSelect').value = String(state.bot.level);
      renderEvalBarUI();
    }

    if (isExam) {
      const item = state.exam.currentItem;
      $('examKicker').textContent = state.exam.format === 'survival'
        ? `🏁 Выживание • Ход ${state.exam.index + 1}`
        : `🏁 Спринт ${state.exam.index + 1} / ${state.exam.pool.length}`;
      $('examPrompt').textContent = state.exam.answered
        ? `Ответ: ${item?.expected?.san || ''}`
        : `Ваш ход за ${ch.side === 'w' ? 'белых' : 'чёрных'}`;
      $('examLives').hidden = state.exam.format !== 'survival';
      $('examLives').textContent = '❤️'.repeat(Math.max(0, state.exam.lives)) + '🖤'.repeat(Math.max(0, 3 - state.exam.lives));
      $('examScore').textContent = `✓ ${state.exam.score}`;
      $('examSourceLabel').textContent = state.exam.answered && item ? item.ch.title : (state.exam.source === 'traps' ? 'Дебютная ловушка' : 'Какой дебют?');
      $('examBest').textContent = state.exam.best;
    }

    if (state.mode === 'drill') {
      const line = state.drill.lines[state.drill.lineIdx] || [];
      const totalUserSteps = line.filter(n => n.turn === ch.side).length;
      const doneUserSteps = line.slice(0, state.drill.stepIdx).filter(n => n.turn === ch.side).length;
      dom.drillLineLabel.textContent = `${state.drill.mistakesOnly ? '🎯 Ошибки • ' : ''}${state.drill.shuffle ? '🔀 ' : ''}Вариант ${state.drill.lineIdx + 1} из ${state.drill.lines.length}`;
      dom.drillPrompt.textContent = state.boardState.turn === ch.side
        ? `Ваш ход за ${ch.side === 'w' ? 'белых' : 'чёрных'}`
        : 'Ход соперника…';
      dom.drillOkCount.textContent = `✓ ${state.drill.ok}`;
      dom.drillErrCount.textContent = `✗ ${state.drill.errors}`;
      const overallPct = state.drill.lines.length
        ? Math.round(((state.drill.lineIdx + (totalUserSteps ? doneUserSteps / totalUserSteps : 1)) / state.drill.lines.length) * 100)
        : 0;
      dom.drillProgressBar.style.width = `${overallPct}%`;

      if (dom.btnDrillUndo) dom.btnDrillUndo.disabled = !canUndoDrill();
      if (dom.btnShuffleDrill) dom.btnShuffleDrill.classList.toggle('active-toggle', !!state.drill.shuffle);
      const mCount = getMistakeCount(ch.id);
      if (dom.btnMistakesDrill) {
        dom.btnMistakesDrill.hidden = mCount === 0 && !state.drill.mistakesOnly;
        dom.btnMistakesDrill.classList.toggle('active-toggle', !!state.drill.mistakesOnly);
        dom.btnMistakesDrill.textContent = state.drill.mistakesOnly ? '🎯 Все' : `🎯 Ошибки (${mCount})`;
      }
    }

    // Navigation buttons
    if (state.mode === 'theory') {
      const fullPath = getMainPathFromRoot(ch);
      const curIdx = fullPath.findIndex(n => n.id === state.currentNode.id);
      dom.btnFirst.disabled = curIdx <= 0;
      dom.btnPrev.disabled = curIdx <= 0;
      dom.btnNext.disabled = !state.currentNode.children || state.currentNode.children.length === 0;
      dom.btnLast.disabled = !state.currentNode.children || state.currentNode.children.length === 0;
    } else if (state.mode === 'free') {
      dom.btnFirst.disabled = state.freeHistory.length <= 1;
      dom.btnPrev.disabled = state.freeHistory.length <= 1;
      dom.btnNext.disabled = true;
      dom.btnLast.disabled = true;
    }

    // Variations selector (theory mode)
    const nextChoices = state.mode === 'theory' ? (state.currentNode.children || []) : [];
    const parentNode = state.nodePath.length >= 2 ? state.nodePath[state.nodePath.length - 2] : null;
    const siblingChoices = state.mode === 'theory' && parentNode && parentNode.children.length > 1 ? parentNode.children : [];

    if (siblingChoices.length > 1) {
      dom.variationsCard.hidden = false;
      dom.variationChips.innerHTML = siblingChoices.map((sib, i) => `
        <button class="var-chip ${sib.id === state.currentNode.id ? 'active' : ''}" data-sib-idx="${i}">
          ${Math.ceil(sib.ply / 2)}${sib.turn === 'w' ? '.' : '...'} ${esc(sib.san)}${i === 0 ? ' (Осн.)' : ''}
        </button>
      `).join('');
      dom.variationChips.querySelectorAll('[data-sib-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const i = parseInt(btn.dataset.sibIdx, 10);
          state.activeBranchChoices[parentNode.id] = i;
          playNodeTransition(parentNode.children[i], false);
          renderTrainer();
        });
      });
    } else if (nextChoices.length > 1) {
      dom.variationsCard.hidden = false;
      dom.variationChips.innerHTML = nextChoices.map((nx, i) => `
        <button class="var-chip ${(state.activeBranchChoices[state.currentNode.id] || 0) === i ? 'active' : ''}" data-next-idx="${i}">
          ${Math.ceil(nx.ply / 2)}${nx.turn === 'w' ? '.' : '...'} ${esc(nx.san)}${i === 0 ? ' (Осн.)' : ''}
        </button>
      `).join('');
      dom.variationChips.querySelectorAll('[data-next-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const i = parseInt(btn.dataset.nextIdx, 10);
          state.activeBranchChoices[state.currentNode.id] = i;
          playNodeTransition(nextChoices[i], false);
          renderTrainer();
        });
      });
    } else {
      dom.variationsCard.hidden = true;
    }

    // Comment box
    if (state.mode === 'bot') {
      const last = state.bot.history[state.bot.history.length - 1];
      dom.commentMoveLabel.textContent = last?.san ? `Последний ход: ${last.san}` : `Спаринг против бота ${state.bot.level}`;
      dom.commentNag.hidden = true;
      dom.commentBody.textContent = state.bot.gameOver
        ? 'Партия окончена! Нажмите «↻», чтобы переиграть с этой позиции, или вернитесь в «Теорию».'
        : 'Вы можете переключать силу бота (800–2000), отменять ходы («↩ Назад») или смотреть подсказку движка («✨ Ход»).';
    } else if (state.mode === 'exam') {
      const item = state.exam.currentItem;
      if (state.exam.answered && item) {
        dom.commentMoveLabel.textContent = `${item.ch.title} • ${item.expected.san}`;
        dom.commentNag.hidden = true;
        dom.commentBody.textContent = item.expected.comment || 'Отличный ориентир! Жмите «Следующая позиция →».';
      } else {
        dom.commentMoveLabel.textContent = 'Неизвестная позиция';
        dom.commentNag.hidden = true;
        dom.commentBody.textContent = 'Определите дебют по доске и найдите точный ход по теории.';
      }
    } else if (state.mode === 'free') {
      const last = state.freeHistory[state.freeHistory.length - 1];
      dom.commentMoveLabel.textContent = last?.san ? `Свободный разбор: ${last.san}` : 'Свободный разбор';
      dom.commentNag.hidden = true;
      dom.commentBody.textContent = 'Вы можете делать любые легальные ходы на доске, чтобы проверить свои идеи. Нажмите «◀», чтобы вернуться назад, или перейдите на вкладку «Теория».';
    } else if (state.mode === 'drill') {
      const prevNode = state.currentNode;
      dom.commentMoveLabel.textContent = prevNode?.san
        ? `${Math.ceil(prevNode.ply / 2)}${prevNode.turn === 'w' ? '.' : '...'} ${prevNode.san}`
        : 'Начало варианта';
      dom.commentNag.hidden = true;
      dom.commentBody.textContent = state.boardState.turn === ch.side
        ? 'Сделайте правильный ход на доске. Застряли? Используйте «Подсказку».'
        : 'Соперник отвечает по теории…';
    } else {
      const n = state.currentNode;
      if (n && n.san) {
        dom.commentMoveLabel.textContent = `${Math.ceil(n.ply / 2)}${n.turn === 'w' ? '.' : '...'} ${n.san}`;
        if (n.nag) {
          dom.commentNag.textContent = n.nag;
          dom.commentNag.hidden = false;
        } else {
          dom.commentNag.hidden = true;
        }
        dom.commentBody.textContent = n.comment || 'Продолжайте изучать линию кнопкой «▶» или переходите к закреплению.';
      } else {
        dom.commentMoveLabel.textContent = 'Начальная позиция';
        dom.commentNag.hidden = true;
        dom.commentBody.textContent = ch.summary || 'Нажмите «▶» или стрелку вправо, чтобы пошагово изучить главу.';
      }
    }

    renderMoveList(ch);
    renderNotes(ch);
    renderBoard();
    scheduleExplorerUpdate();
    scheduleEvalUpdate();

    // Prev / next chapter footer
    const cIdx = course.chapters.findIndex(x => x.id === ch.id);
    dom.btnPrevChapter.disabled = cIdx <= 0;
    dom.btnNextChapter.disabled = cIdx >= course.chapters.length - 1;
  }

  function renderMoveList(ch) {
    if (state.mode === 'bot') {
      const botMoves = state.bot.history.slice(1);
      if (botMoves.length === 0) {
        dom.moveList.innerHTML = '<div style="grid-column:1/-1;color:#7c8aa0;font-size:12.5px;padding:6px;">Сделайте первый ход против бота…</div>';
        return;
      }
      const rows = [];
      botMoves.forEach((bm, idx) => {
        const moveNum = Math.floor(idx / 2) + 1;
        const isWhiteMove = bm.state.turn === 'b';
        if (rows.length === 0 || (isWhiteMove && rows[rows.length - 1].w)) {
          rows.push({ num: moveNum, w: isWhiteMove ? bm.san : null, b: isWhiteMove ? null : bm.san });
        } else {
          rows[rows.length - 1].b = bm.san;
        }
      });
      dom.moveList.innerHTML = rows.map(r =>
        `<div class="mv-num">${r.num}.</div><span class="mv-btn">${esc(r.w || '')}</span><span class="mv-btn">${esc(r.b || '')}</span>`
      ).join('');
      dom.moveList.scrollTop = dom.moveList.scrollHeight;
      return;
    }
    const path = state.mode === 'drill'
      ? [ch.root, ...state.drill.lines[state.drill.lineIdx].slice(0, state.drill.stepIdx)]
      : getMainPathFromRoot(ch);
    const moves = path.slice(1);
    if (moves.length === 0) {
      dom.moveList.innerHTML = '<div style="grid-column:1/-1;color:#93a1b5;font-size:13px;padding:6px;">Сделайте первый ход…</div>';
      return;
    }

    // Group into rows by fullmove number
    const rows = [];
    for (const m of moves) {
      const num = Math.ceil(m.ply / 2);
      let row = rows[rows.length - 1];
      if (!row || row.num !== num) {
        row = { num, w: null, b: null };
        rows.push(row);
      }
      if (m.turn === 'w') row.w = m;
      else row.b = m;
    }

    const activeId = state.currentNode?.id;
    dom.moveList.innerHTML = rows.map(r => {
      const renderCell = (n) => {
        if (!n) return '<span></span>';
        const hasAlt = n.children && n.children.length > 1;
        return `<button class="mv-btn ${n.id === activeId ? 'active' : ''}" data-node-id="${esc(n.id)}" ${state.mode === 'drill' ? 'disabled' : ''}>
          ${esc(n.san)}${n.nag ? `<span style="color:#fcd34d">${esc(n.nag)}</span>` : ''}${hasAlt ? '<span class="mv-alt-badge">⎇</span>' : ''}
        </button>`;
      };
      return `<div class="mv-num">${r.num}.</div>${renderCell(r.w)}${renderCell(r.b)}`;
    }).join('');

    if (state.mode !== 'drill') {
      dom.moveList.querySelectorAll('.mv-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const targetId = btn.dataset.nodeId;
          const p = buildPathToNode(ch.root, targetId);
          state.nodePath = p;
          state.currentNode = p[p.length - 1];
          state.boardState = Engine.loadFEN(state.currentNode.fen);
          state.lastMove = state.currentNode.from ? { from: state.currentNode.from, to: state.currentNode.to } : null;
          state.mode = 'theory';
          state.userArrows = [];
          state.userCircles = [];
          Audio.play('move');
          renderTrainer();
        });
      });
    }

    const activeBtn = dom.moveList.querySelector('.mv-btn.active');
    if (activeBtn && dom.moveList.scrollHeight > dom.moveList.clientHeight) {
      const box = dom.moveList;
      const btnRect = activeBtn.getBoundingClientRect();
      const boxRect = box.getBoundingClientRect();
      if (btnRect.top < boxRect.top) {
        box.scrollTop -= (boxRect.top - btnRect.top);
      } else if (btnRect.bottom > boxRect.bottom) {
        box.scrollTop += (btnRect.bottom - boxRect.bottom);
      }
    }
  }

  function renderNotes(ch) {
    document.querySelectorAll('.notes-tab').forEach(t => {
      t.classList.toggle('active', t.dataset.note === state.noteTab);
    });
    if (state.noteTab === 'summary') {
      const plansHtml = (ch.plans && ch.plans.length)
        ? `<ul>${ch.plans.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`
        : '';
      dom.notesBody.innerHTML = `<p>${esc(ch.summary || '')}</p>${plansHtml}`;
    } else {
      dom.notesBody.innerHTML = (ch.traps && ch.traps.length)
        ? `<ul>${ch.traps.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`
        : '<p class="muted">Для этой главы нет отдельных заметок о ловушках.</p>';
    }
  }

  /* ---- LIVE OPENING EXPLORER (LICHESS API) ---- */
  function scheduleExplorerUpdate() {
    if (!dom.explorerCard || !dom.explorerBody) return;
    const show = state.mode === 'theory' || state.mode === 'free';
    dom.explorerCard.hidden = !show;
    if (!show) return;

    document.querySelectorAll('.exp-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.expDb === state.explorerDb);
    });

    if (state.explorerTimer) clearTimeout(state.explorerTimer);
    const fen = Engine.toFEN(state.boardState);
    const db = state.explorerDb;
    const myReq = ++state.explorerReqId;

    state.explorerTimer = setTimeout(async () => {
      try {
        dom.explorerBody.innerHTML = '<div class="muted" style="padding:4px 0">Загружаем статистику…</div>';
        const data = await Explorer.fetchPosition(fen, db);
        if (myReq !== state.explorerReqId || !data) return;
        if (data.total === 0 || data.moves.length === 0) {
          dom.explorerBody.innerHTML = '<div class="muted">Нет партий в базе для этой позиции.</div>';
          return;
        }
        const openingTitle = data.openingName
          ? `<div class="explorer-opening">${data.eco ? esc(data.eco) + ' • ' : ''}${esc(data.openingName)} <span class="muted">(${Explorer.formatCount(data.total)})</span></div>`
          : `<div class="muted" style="margin-bottom:4px">Партий в базе: ${Explorer.formatCount(data.total)}</div>`;

        const rows = data.moves.map(m => `
          <button class="exp-row" data-exp-san="${esc(m.san)}" title="Сыграть ${esc(m.san)} на доске">
            <span class="exp-san">${esc(m.san)}</span>
            <span class="exp-cnt">${Explorer.formatCount(m.total)}</span>
            <span class="wdl-bar">
              ${m.wPct > 0 ? `<span class="wdl-w" style="width:${m.wPct}%">${m.wPct >= 18 ? m.wPct + '%' : ''}</span>` : ''}
              ${m.dPct > 0 ? `<span class="wdl-d" style="width:${m.dPct}%">${m.dPct >= 18 ? m.dPct + '%' : ''}</span>` : ''}
              ${m.bPct > 0 ? `<span class="wdl-b" style="width:${m.bPct}%">${m.bPct >= 18 ? m.bPct + '%' : ''}</span>` : ''}
            </span>
          </button>
        `).join('');

        dom.explorerBody.innerHTML = openingTitle + rows;
        dom.explorerBody.querySelectorAll('[data-exp-san]').forEach(btn => {
          btn.addEventListener('click', () => {
            const mv = Engine.parseSAN(state.boardState, btn.dataset.expSan);
            if (mv) tryPlayMove(mv.from, mv.to);
          });
        });
      } catch (err) {
        if (myReq !== state.explorerReqId) return;
        dom.explorerBody.innerHTML = `<div class="muted">${esc(err.message || 'Нет связи с Explorer — работает офлайн')}</div>`;
      }
    }, 220);
  }

  /* ---- BOARD RENDERING ---- */
  function renderBoard() {
    const s = state.boardState;
    const checkSq = Engine.isInCheck(s, s.turn) ? s.board.indexOf(s.turn === 'w' ? 'K' : 'k') : -1;
    const legalToSet = new Set(state.legalForSelected.map(m => m.to));
    const legalCapSet = new Set(state.legalForSelected.filter(m => m.capture).map(m => m.to));

    // Hint square in drill or exam
    let hintFrom = null;
    if (state.mode === 'drill' && state.drill.hintLevel >= 1 && !state.drill.finished) {
      const exp = state.drill.lines[state.drill.lineIdx]?.[state.drill.stepIdx];
      if (exp) hintFrom = exp.from;
    } else if (state.mode === 'exam' && state.exam.hintLevel >= 1 && state.exam.currentItem) {
      hintFrom = state.exam.currentItem.expected.from;
    }

    const html = [];
    for (let vr = 0; vr < 8; vr++) {
      for (let vf = 0; vf < 8; vf++) {
        const r = state.flipped ? 7 - vr : vr;
        const f = state.flipped ? 7 - vf : vf;
        const idx = r * 8 + f;
        const sqName = Engine.indexToSq(idx);
        const isLight = (r + f) % 2 === 0;
        const p = s.board[idx];

        const cls = ['sq', isLight ? 'light' : 'dark'];
        if (state.lastMove && (state.lastMove.from === sqName || state.lastMove.to === sqName)) cls.push('last-move');
        if (state.selectedSq === idx) cls.push('selected');
        if (checkSq === idx) cls.push('in-check');
        if (hintFrom === sqName) cls.push('hint-sq');
        if (state.drill.wrongFlashSq === sqName) cls.push('wrong-flash');

        let inner = '';
        if (state.settings.coords) {
          if (vf === 0) inner += `<span class="coord-rank">${8 - r}</span>`;
          if (vr === 7) inner += `<span class="coord-file">${Engine.FILES[f]}</span>`;
        }
        if (legalToSet.has(idx)) {
          inner += legalCapSet.has(idx) ? '<span class="legal-ring"></span>' : '<span class="legal-dot"></span>';
        }
        if (p) {
          inner += `<div class="piece-el">${Pieces.getPieceSVG(p)}</div>`;
        }

        html.push(`<div class="${cls.join(' ')}" data-idx="${idx}" data-sq="${sqName}">${inner}</div>`);
      }
    }
    dom.chessBoard.innerHTML = html.join('');

    // Smooth FLIP slide animation for single piece moves (and castling rook)
    if (state.pendingAnim) {
      const anim = state.pendingAnim;
      state.pendingAnim = null;
      const slidePiece = (fromSq, toSq) => {
        const fromIdx = Engine.sqToIndex(fromSq);
        const toIdx = Engine.sqToIndex(toSq);
        if (fromIdx < 0 || toIdx < 0) return;
        const fromEl = dom.chessBoard.querySelector(`.sq[data-idx="${fromIdx}"]`);
        const toSqEl = dom.chessBoard.querySelector(`.sq[data-idx="${toIdx}"]`);
        const pieceEl = toSqEl?.querySelector('.piece-el');
        if (!fromEl || !toSqEl || !pieceEl) return;
        const r1 = fromEl.getBoundingClientRect();
        const r2 = toSqEl.getBoundingClientRect();
        const dx = r1.left - r2.left;
        const dy = r1.top - r2.top;
        if (!dx && !dy) return;
        pieceEl.style.transform = `translate(${dx}px, ${dy}px)`;
        void pieceEl.offsetWidth;
        pieceEl.classList.add('piece-sliding');
        pieceEl.style.transform = 'translate(0, 0)';
      };
      slidePiece(anim.from, anim.to);
      if (anim.castle === 'K') slidePiece('h1', 'f1');
      else if (anim.castle === 'Q') slidePiece('a1', 'd1');
      else if (anim.castle === 'k') slidePiece('h8', 'f8');
      else if (anim.castle === 'q') slidePiece('a8', 'd8');
    }

    renderOverlay();
  }

  function sqCenter(sqName) {
    const idx = Engine.sqToIndex(sqName);
    if (idx < 0) return null;
    const r = Math.floor(idx / 8);
    const f = idx % 8;
    const vr = state.flipped ? 7 - r : r;
    const vf = state.flipped ? 7 - f : f;
    return { x: vf * 100 + 50, y: vr * 100 + 50 };
  }

  function renderOverlay() {
    const arrows = [];
    const circles = [];

    if (state.mode === 'theory' && state.currentNode) {
      if (state.currentNode.arrows) arrows.push(...state.currentNode.arrows);
      if (state.currentNode.circles) circles.push(...state.currentNode.circles);
    }
    if (state.mode === 'drill' && state.drill.hintLevel >= 2 && !state.drill.finished) {
      const exp = state.drill.lines[state.drill.lineIdx]?.[state.drill.stepIdx];
      if (exp) arrows.push({ color: 'Y', from: exp.from, to: exp.to });
    }
    if (state.mode === 'exam' && state.exam.hintLevel >= 2 && state.exam.currentItem) {
      const exp = state.exam.currentItem.expected;
      arrows.push({ color: 'Y', from: exp.from, to: exp.to });
    }
    if ((state.mode === 'theory' || state.mode === 'free') && state.eval.showBestArrow && state.eval.bestFrom && state.eval.bestTo) {
      arrows.push({ color: 'B', from: state.eval.bestFrom, to: state.eval.bestTo });
    }
    if (state.mode === 'bot' && state.bot.hintArrow) {
      arrows.push({ color: 'B', from: state.bot.hintArrow.from, to: state.bot.hintArrow.to });
    }
    arrows.push(...state.userArrows);
    circles.push(...state.userCircles);

    const defs = Object.entries(ARROW_COLORS).map(([k, col]) =>
      `<marker id="ah-${k}" markerWidth="4" markerHeight="4" refX="2.3" refY="2" orient="auto">
        <path d="M0,0 L4,2 L0,4 Z" fill="${col}" />
      </marker>`
    ).join('');

    const circleEls = circles.map(ci => {
      const pt = sqCenter(ci.sq);
      if (!pt) return '';
      const col = CIRCLE_COLORS[ci.color] || CIRCLE_COLORS.G;
      return `<circle cx="${pt.x}" cy="${pt.y}" r="43" fill="none" stroke="${col}" stroke-width="6.5" />`;
    }).join('');

    const arrowEls = arrows.map(ar => {
      const a = sqCenter(ar.from);
      const b = sqCenter(ar.to);
      if (!a || !b || (a.x === b.x && a.y === b.y)) return '';
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const padStart = 12;
      const padEnd = 24;
      const x1 = a.x + (dx / dist) * padStart;
      const y1 = a.y + (dy / dist) * padStart;
      const x2 = b.x - (dx / dist) * padEnd;
      const y2 = b.y - (dy / dist) * padEnd;
      const colKey = ARROW_COLORS[ar.color] ? ar.color : 'G';
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${ARROW_COLORS[colKey]}" stroke-width="14" stroke-linecap="round" marker-end="url(#ah-${colKey})" />`;
    }).join('');

    dom.boardOverlay.innerHTML = `<defs>${defs}</defs>${circleEls}${arrowEls}`;
  }

  /* ---- Pointer Handling (Click-to-move, Drag-and-drop, Right-click Draw) ---- */
  let dragGhost = null;
  let dragFromIdx = null;
  let dragStartPos = null;
  let didDrag = false;

  function getSquareAtPoint(clientX, clientY) {
    const rect = dom.chessBoard.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    const vf = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const vr = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (vf < 0 || vf > 7 || vr < 0 || vr > 7) return null;
    const r = state.flipped ? 7 - vr : vr;
    const f = state.flipped ? 7 - vf : vf;
    return r * 8 + f;
  }

  function pickDrawColor(e) {
    if (e.shiftKey) return 'R';
    if (e.altKey) return 'B';
    if (e.ctrlKey || e.metaKey) return 'Y';
    return 'G';
  }

  dom.chessBoard.addEventListener('contextmenu', e => e.preventDefault());

  dom.chessBoard.addEventListener('pointerdown', e => {
    const sqIdx = getSquareAtPoint(e.clientX, e.clientY);
    if (sqIdx === null) return;

    // Right click drawing
    if (e.button === 2) {
      state.rightDragFrom = Engine.indexToSq(sqIdx);
      return;
    }
    if (e.button !== 0) return;

    // Left click clears user drawings
    if (state.userArrows.length || state.userCircles.length) {
      state.userArrows = [];
      state.userCircles = [];
      renderOverlay();
    }

    const piece = state.boardState.board[sqIdx];
    const ch = getCurrentChapter();
    const turnAllowed = state.mode === 'bot'
      ? (!state.bot.thinking && !state.bot.gameOver && state.boardState.turn === state.bot.userSide)
      : (state.mode !== 'drill' || (!state.drill.busy && !state.drill.finished && state.boardState.turn === ch.side));

    // If clicking a legal target of already-selected piece
    if (state.selectedSq !== null && state.legalForSelected.some(m => m.to === sqIdx)) {
      tryPlayMove(state.selectedSq, sqIdx);
      return;
    }

    if (piece && Engine.pieceColor(piece) === state.boardState.turn && turnAllowed) {
      state.selectedSq = sqIdx;
      state.legalForSelected = Engine.generateLegalMoves(state.boardState, sqIdx);
      dragFromIdx = sqIdx;
      dragStartPos = { x: e.clientX, y: e.clientY };
      didDrag = false;
      renderBoard();
    } else {
      state.selectedSq = null;
      state.legalForSelected = [];
      renderBoard();
    }
  });

  window.addEventListener('pointermove', e => {
    if (dragFromIdx === null) return;
    if (!didDrag && Math.hypot(e.clientX - dragStartPos.x, e.clientY - dragStartPos.y) > 5) {
      didDrag = true;
      const p = state.boardState.board[dragFromIdx];
      if (p) {
        dragGhost = document.createElement('div');
        dragGhost.className = 'drag-ghost';
        dragGhost.innerHTML = Pieces.getPieceSVG(p);
        document.body.appendChild(dragGhost);
        const srcEl = dom.chessBoard.querySelector(`.sq[data-idx="${dragFromIdx}"] .piece-el`);
        if (srcEl) srcEl.style.opacity = '0.25';
      }
    }
    if (dragGhost) {
      dragGhost.style.left = e.clientX + 'px';
      dragGhost.style.top = e.clientY + 'px';
    }
  });

  window.addEventListener('pointerup', e => {
    // Right-click release -> arrow or circle
    if (state.rightDragFrom) {
      const toIdx = getSquareAtPoint(e.clientX, e.clientY);
      const fromSq = state.rightDragFrom;
      state.rightDragFrom = null;
      if (toIdx !== null) {
        const toSq = Engine.indexToSq(toIdx);
        const color = pickDrawColor(e);
        if (fromSq === toSq) {
          const exists = state.userCircles.findIndex(c => c.sq === toSq);
          if (exists >= 0) state.userCircles.splice(exists, 1);
          else state.userCircles.push({ color, sq: toSq });
        } else {
          const exists = state.userArrows.findIndex(a => a.from === fromSq && a.to === toSq);
          if (exists >= 0) state.userArrows.splice(exists, 1);
          else state.userArrows.push({ color, from: fromSq, to: toSq });
        }
        renderOverlay();
      }
      return;
    }

    if (dragFromIdx === null) return;
    const fromIdx = dragFromIdx;
    dragFromIdx = null;
    if (dragGhost) {
      dragGhost.remove();
      dragGhost = null;
    }
    if (didDrag) {
      const toIdx = getSquareAtPoint(e.clientX, e.clientY);
      if (toIdx !== null && toIdx !== fromIdx && state.legalForSelected.some(m => m.to === toIdx)) {
        tryPlayMove(fromIdx, toIdx);
      } else {
        renderBoard();
      }
    }
  });

  /* ---- Theory Navigation ---- */
  function stepFirst() {
    const ch = getCurrentChapter();
    if (!ch) return;
    if (state.mode === 'free') {
      state.freeHistory = [state.freeHistory[0]];
      state.boardState = state.freeHistory[0].state;
      state.lastMove = state.freeHistory[0].lastMove;
    } else {
      state.currentNode = ch.root;
      state.nodePath = [ch.root];
      state.boardState = Engine.loadFEN(ch.fen || Engine.START_FEN);
      state.lastMove = null;
    }
    state.selectedSq = null;
    state.legalForSelected = [];
    renderTrainer();
  }

  function stepPrev() {
    if (state.mode === 'free') {
      if (state.freeHistory.length <= 1) return;
      state.freeHistory.pop();
      const top = state.freeHistory[state.freeHistory.length - 1];
      state.boardState = top.state;
      state.lastMove = top.lastMove;
      Audio.play('move');
      renderTrainer();
      return;
    }
    if (state.nodePath.length <= 1) return;
    state.nodePath.pop();
    state.currentNode = state.nodePath[state.nodePath.length - 1];
    state.boardState = Engine.loadFEN(state.currentNode.fen);
    state.lastMove = state.currentNode.from ? { from: state.currentNode.from, to: state.currentNode.to } : null;
    state.selectedSq = null;
    state.legalForSelected = [];
    Audio.play('move');
    renderTrainer();
  }

  function stepNext() {
    if (state.mode !== 'theory') return;
    const next = getChosenChild(state.currentNode);
    if (!next) return;
    state.selectedSq = null;
    state.legalForSelected = [];
    playNodeTransition(next, false);
    renderTrainer();
  }

  function stepLast() {
    if (state.mode !== 'theory') return;
    let next = getChosenChild(state.currentNode);
    while (next) {
      playNodeTransition(next, true);
      next = getChosenChild(state.currentNode);
    }
    Audio.play('move');
    renderTrainer();
  }

  /* ---- Event Bindings ---- */
  $('btnHome').addEventListener('click', () => showView('home'));
  $('btnBackToHome').addEventListener('click', () => showView('home'));
  $('btnBackToCourse').addEventListener('click', () => showView('course'));

  $('btnHeroStart').addEventListener('click', () => {
    const due = getDueChapters();
    if (due.length > 0) {
      openChapter(due[0].course.id, due[0].ch.id, 'drill');
    } else {
      openChapter('e4e5-white', 'italian-piano', 'theory');
    }
  });

  $('btnSmartReview').addEventListener('click', () => {
    const due = getDueChapters();
    if (due.length > 0) {
      openChapter(due[0].course.id, due[0].ch.id, 'drill');
    } else {
      // Pick first unmastered chapter
      for (const c of getAllCourses()) {
        const ch = c.chapters.find(x => (state.progress[x.id]?.mastery || 0) < 80);
        if (ch) { openChapter(c.id, ch.id, 'drill'); return; }
      }
      openChapter('e4e5-white', 'italian-piano', 'drill');
    }
  });

  dom.courseFilters.querySelectorAll('.chip').forEach(btn => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      dom.courseFilters.querySelectorAll('.chip').forEach(b => b.classList.toggle('active', b === btn));
      renderHome();
    });
  });

  // Mode tabs
  document.querySelectorAll('.mode-tab').forEach(tab => {
    tab.addEventListener('click', () => switchMode(tab.dataset.mode));
  });

  // Notes tabs
  document.querySelectorAll('.notes-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      state.noteTab = tab.dataset.note;
      renderNotes(getCurrentChapter());
    });
  });

  // Board controls
  dom.btnFirst.addEventListener('click', stepFirst);
  dom.btnPrev.addEventListener('click', stepPrev);
  dom.btnNext.addEventListener('click', stepNext);
  dom.btnLast.addEventListener('click', stepLast);

  $('btnFlip').addEventListener('click', () => {
    state.flipped = !state.flipped;
    renderTrainer();
  });
  $('btnClearDraw').addEventListener('click', () => {
    state.userArrows = [];
    state.userCircles = [];
    renderOverlay();
  });

  // Drill buttons
  dom.btnDrillUndo.addEventListener('click', undoDrillMove);

  dom.btnShuffleDrill.addEventListener('click', () => {
    const nextShuffle = !state.drill.shuffle;
    startDrill({ shuffle: nextShuffle, mistakesOnly: state.drill.mistakesOnly });
    showToast(nextShuffle ? '🔀 Варианты перемешаны' : 'Порядок вариантов восстановлен', 'info', 1000);
    renderTrainer();
  });

  dom.btnMistakesDrill.addEventListener('click', () => {
    const nextMistakes = !state.drill.mistakesOnly;
    startDrill({ shuffle: state.drill.shuffle, mistakesOnly: nextMistakes });
    renderTrainer();
  });

  $('btnHint').addEventListener('click', () => {
    if (state.mode !== 'drill' || state.drill.finished) return;
    state.drill.hintLevel = Math.min(2, state.drill.hintLevel + 1);
    const exp = state.drill.lines[state.drill.lineIdx]?.[state.drill.stepIdx];
    if (exp) {
      showToast(state.drill.hintLevel === 1 ? `💡 ${buildSmartHint(exp)}` : `Сделайте ход ${exp.san}`, 'info', 1600);
    }
    renderBoard();
  });

  $('btnShowAnswer').addEventListener('click', () => {
    if (state.mode !== 'drill' || state.drill.finished) return;
    const ch = getCurrentChapter();
    const exp = state.drill.lines[state.drill.lineIdx]?.[state.drill.stepIdx];
    if (!exp || !ch) return;
    state.drill.errors += 1;
    recordMistake(ch.id, exp.id);
    if (!state.drill.sessionMistakes.includes(exp.id)) {
      state.drill.sessionMistakes.push(exp.id);
    }
    state.drill.hintLevel = 2;
    showToast(`Правильный ход: ${exp.san}`, 'info', 1800);
    renderTrainer();
  });

  $('btnRestartDrill').addEventListener('click', () => {
    startDrill({ shuffle: state.drill.shuffle, mistakesOnly: state.drill.mistakesOnly });
    renderTrainer();
  });

  // Chess.com / Lichess Games Analyzer
  function openGamesModal() {
    $('gamesPlatform').value = state.profile.platform || 'chess.com';
    $('gamesUsername').value = state.profile.username || '';
    $('gamesUsername').placeholder = $('gamesPlatform').value === 'lichess'
      ? 'Никнейм на Lichess'
      : 'Никнейм на Chess.com';
    $('gamesError').hidden = true;
    dom.gamesModal.hidden = false;
  }
  $('btnOpenGames').addEventListener('click', openGamesModal);
  $('btnHeroGames').addEventListener('click', openGamesModal);
  $('gamesPlatform').addEventListener('change', e => {
    $('gamesUsername').placeholder = e.target.value === 'lichess'
      ? 'Никнейм на Lichess'
      : 'Никнейм на Chess.com';
  });

  function renderGamesAnalysis(analysis, username) {
    state.lastAnalysis = analysis;
    const resultsEl = $('gamesResults');
    const summaryEl = $('gamesSummary');
    const listEl = $('deviationsList');
    const createBtn = $('btnCreateMistakesCourse');

    summaryEl.innerHTML = `
      <div class="gs-card"><strong>${analysis.analyzed}</strong><span>Разобрано партий</span></div>
      <div class="gs-card good"><strong>${analysis.followed.length}</strong><span>По теории</span></div>
      <div class="gs-card warn"><strong>${analysis.deviations.length}</strong><span>Отклонений</span></div>
      <div class="gs-card"><strong>${analysis.unmatched.length}</strong><span>Другие дебюты</span></div>
    `;

    createBtn.hidden = analysis.deviations.length === 0;

    if (analysis.deviations.length === 0) {
      listEl.innerHTML = `<div class="empty-state">
        <p>${analysis.followed.length > 0
          ? '🎉 Отлично! В найденных дебютах вы ни разу не отклонились от теории репертуара!'
          : 'Партии загружены, но ни одна не совпала со встроенными дебютами — загрузите свой репертуар через «Импорт PGN» или расширьте выборку до 40 партий.'}</p>
      </div>`;
    } else {
      listEl.innerHTML = analysis.grouped.map(g => {
        const rows = g.items.map(d => {
          const resLabel = d.game.result === 'win' ? 'Победа' : d.game.result === 'loss' ? 'Поражение' : 'Ничья';
          const expStr = d.expectedMoves.map(m => m.san).join(' / ');
          const sideText = d.game.userColor === 'w' ? 'Белые' : 'Чёрные';
          const oppStr = d.game.opponentRating ? `${d.game.opponent} (${d.game.opponentRating})` : d.game.opponent;
          return `
            <div class="dev-row">
              <div class="dev-meta">
                <span class="dev-res ${d.game.result}">${resLabel}</span>
                <span><strong>${sideText}</strong> vs ${esc(oppStr)}</span>
                <span>Ход ${d.moveNumber}: <span class="mv-bad">${esc(d.userMove.san)}</span> → теория: <span class="mv-good">${esc(expStr)}</span></span>
              </div>
              <div class="dev-actions">
                <button class="btn btn-secondary btn-xs" data-goto-course="${esc(d.course.id)}" data-goto-ch="${esc(d.chapter.id)}" data-goto-node="${esc(d.matchedNode.id)}">К позиции</button>
                <button class="btn btn-primary btn-xs" data-drill-course="${esc(d.course.id)}" data-drill-ch="${esc(d.chapter.id)}">Закрепить</button>
                ${d.game.url ? `<a class="link-btn btn-xs" href="${esc(d.game.url)}" target="_blank" rel="noopener">↗ Партия</a>` : ''}
              </div>
            </div>
          `;
        }).join('');
        return `
          <div class="dev-group">
            <div class="dev-group-head">
              <h4>${esc(g.chapter.title)}</h4>
              <span class="dev-count">${g.items.length} откл.</span>
            </div>
            ${rows}
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('[data-goto-node]').forEach(btn => {
        btn.addEventListener('click', () => {
          dom.gamesModal.hidden = true;
          openChapter(btn.dataset.gotoCourse, btn.dataset.gotoCh, 'theory', { startNodeId: btn.dataset.gotoNode });
        });
      });
      listEl.querySelectorAll('[data-drill-ch]').forEach(btn => {
        btn.addEventListener('click', () => {
          dom.gamesModal.hidden = true;
          openChapter(btn.dataset.drillCourse, btn.dataset.drillCh, 'drill');
        });
      });
    }

    resultsEl.hidden = false;
    renderOpeningStatsList(analysis.openingStats || []);
    switchGamesTab(state.gamesTab);
  }

  function switchGamesTab(tab) {
    state.gamesTab = tab;
    document.querySelectorAll('.games-subtab').forEach(b => {
      b.classList.toggle('active', b.dataset.gamesTab === tab);
    });
    $('gamesTabDeviations').hidden = tab !== 'deviations';
    $('gamesTabOpenings').hidden = tab !== 'openings';
  }

  function renderOpeningStatsList(stats) {
    const el = $('openingsStatsList');
    if (!el) return;
    if (!stats.length) {
      el.innerHTML = '<div class="empty-state"><p>Не удалось определить дебюты в загруженных партиях.</p></div>';
      return;
    }
    el.innerHTML = stats.map((op, i) => {
      const wPct = Math.round((op.wins / op.games) * 100);
      const dPct = Math.round((op.draws / op.games) * 100);
      const lPct = Math.max(0, 100 - wPct - dPct);
      const sideLabel = op.side === 'w' ? 'Белые' : 'Чёрные';
      return `
        <div class="op-stat-row">
          <div class="op-stat-info">
            <strong>${esc(op.name)}</strong>
            <span>${sideLabel} • ${op.games} парт. • Очки: ${op.winRate}% (+${op.wins} =${op.draws} −${op.losses})</span>
          </div>
          <div class="wdl-bar" title="Победы ${wPct}% / Ничьи ${dPct}% / Поражения ${lPct}%">
            ${wPct > 0 ? `<span class="wdl-w" style="width:${wPct}%;background:#22c55e;color:#052010">${wPct >= 18 ? wPct + '%' : ''}</span>` : ''}
            ${dPct > 0 ? `<span class="wdl-d" style="width:${dPct}%">${dPct >= 18 ? dPct + '%' : ''}</span>` : ''}
            ${lPct > 0 ? `<span class="wdl-b" style="width:${lPct}%;background:#ef4444;color:#fef2f2">${lPct >= 18 ? lPct + '%' : ''}</span>` : ''}
          </div>
          <button class="btn btn-secondary btn-xs" data-save-op-idx="${i}">＋ В курс</button>
        </div>
      `;
    }).join('');

    el.querySelectorAll('[data-save-op-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const op = stats[parseInt(btn.dataset.saveOpIdx, 10)];
        if (!op || !op.lines.length) return;
        const root = Engine.buildTreeFromSpec(Engine.START_FEN, op.lines);
        const uname = state.profile.username || 'Chess.com';
        const newCourse = {
          id: `personal-op-${Date.now()}`,
          title: `${op.name} (${uname})`,
          badge: 'Мой PGN',
          color: 'custom',
          level: 'Личный',
          description: `Ваш личный дебют из ${op.games} партий на ${state.profile.platform} (очки: ${op.winRate}%).`,
          isCustom: true,
          isMistakesAuto: true,
          chapters: [{
            id: `pop-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            title: `${op.name} — мои партии`,
            subtitle: `${op.side === 'w' ? 'Белые' : 'Чёрные'} • ${op.games} парт. • ${op.winRate}%`,
            side: op.side,
            fen: Engine.START_FEN,
            summary: `Собрано из ваших реальных партий (+${op.wins} =${op.draws} −${op.losses}).`,
            plans: [],
            traps: [],
            root,
            isCustom: true
          }]
        };
        state.customCourses.push(newCourse);
        saveJSON(LS_KEYS.custom, state.customCourses);
        dom.gamesModal.hidden = true;
        state.currentCourseId = newCourse.id;
        showView('course');
      });
    });
  }

  document.querySelectorAll('.games-subtab').forEach(tab => {
    tab.addEventListener('click', () => switchGamesTab(tab.dataset.gamesTab));
  });

  document.querySelectorAll('.exp-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      state.explorerDb = tab.dataset.expDb;
      scheduleExplorerUpdate();
    });
  });

  $('btnFetchGames').addEventListener('click', async () => {
    const platform = $('gamesPlatform').value;
    const username = $('gamesUsername').value.trim();
    const limit = parseInt($('gamesLimit').value, 10) || 25;
    const errEl = $('gamesError');
    const loadEl = $('gamesLoading');
    const resEl = $('gamesResults');
    errEl.hidden = true;
    resEl.hidden = true;

    if (!username) {
      errEl.textContent = 'Введите ваш никнейм';
      errEl.hidden = false;
      return;
    }

    state.profile = { platform, username };
    saveJSON(LS_KEYS.profile, state.profile);

    loadEl.hidden = false;
    $('btnFetchGames').disabled = true;
    try {
      const games = platform === 'lichess'
        ? await GameAnalyzer.fetchLichessGames(username, limit)
        : await GameAnalyzer.fetchChessComGames(username, limit);
      const analysis = GameAnalyzer.analyzeGamesAgainstCourses(games, getAllCourses());
      renderGamesAnalysis(analysis, username);
    } catch (err) {
      errEl.textContent = err.message || 'Не удалось загрузить партии';
      errEl.hidden = false;
    } finally {
      loadEl.hidden = true;
      $('btnFetchGames').disabled = false;
    }
  });

  $('gamesUsername').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('btnFetchGames').click();
  });

  $('btnCreateMistakesCourse').addEventListener('click', () => {
    const analysis = state.lastAnalysis;
    if (!analysis || analysis.deviations.length === 0) return;

    // Deduplicate by matchedNode + chapter
    const seen = new Set();
    const chapters = [];
    for (const d of analysis.deviations) {
      const key = `${d.chapter.id}:${d.matchedNode.id}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const expected = d.expectedMoves[0];
      if (!expected) continue;
      const spec = d.prefixMoves.map(m => m.san);
      spec.push({
        san: expected.san,
        comment: `В партии против ${d.game.opponent} вы сыграли ${d.userMove.san}. Правильно по теории: ${expected.san}!${expected.comment ? ' ' + expected.comment : ''}`,
        arrows: expected.arrows || [],
        circles: expected.circles || []
      });
      // Append up to 2 continuation moves from theory if present
      let tail = expected;
      for (let k = 0; k < 3 && tail.children && tail.children.length > 0; k++) {
        tail = tail.children[0];
        spec.push({ san: tail.san, comment: tail.comment || '' });
      }
      const root = Engine.buildTreeFromSpec(Engine.START_FEN, [spec]);
      chapters.push({
        id: `gm-${Date.now()}-${chapters.length}-${Math.random().toString(36).slice(2, 5)}`,
        title: `${d.chapter.title} (ход ${d.moveNumber})`,
        subtitle: `В партии было ${d.userMove.san} → нужно ${expected.san}`,
        side: d.game.userColor,
        fen: Engine.START_FEN,
        summary: `Ошибка из вашей реальной партии vs ${d.game.opponent}: вместо ${d.userMove.san} на ${d.moveNumber}-м ходу играйте ${expected.san}.`,
        plans: d.chapter.plans || [],
        traps: d.chapter.traps || [],
        root,
        isCustom: true
      });
    }

    if (chapters.length === 0) return;
    const uname = state.profile.username || 'Chess.com';
    const newCourse = {
      id: `mistakes-course-${Date.now()}`,
      title: `Мои ошибки (${uname})`,
      badge: 'Мой PGN',
      color: 'custom',
      level: `${chapters.length} гл.`,
      description: `Персональный разбор отклонений из ваших реальных партий (${chapters.length} поз.).`,
      isCustom: true,
      isMistakesAuto: true,
      chapters
    };
    state.customCourses.push(newCourse);
    saveJSON(LS_KEYS.custom, state.customCourses);
    dom.gamesModal.hidden = true;
    state.currentCourseId = newCourse.id;
    showView('course');
  });

  // Chapter navigation
  function navigateChapter(delta) {
    const course = getCourse(state.currentCourseId);
    if (!course) return;
    const idx = course.chapters.findIndex(x => x.id === state.currentChapterId);
    const target = course.chapters[idx + delta];
    if (target) openChapter(course.id, target.id, state.mode === 'free' ? 'theory' : state.mode);
  }
  dom.btnPrevChapter.addEventListener('click', () => navigateChapter(-1));
  dom.btnNextChapter.addEventListener('click', () => navigateChapter(1));

  // Complete modal actions
  dom.btnCompleteMistakes.addEventListener('click', () => {
    dom.completeModal.hidden = true;
    startDrill({ shuffle: state.drill.shuffle, mistakesOnly: true });
    renderTrainer();
  });
  $('btnCompleteRetry').addEventListener('click', () => {
    dom.completeModal.hidden = true;
    startDrill({ shuffle: state.drill.shuffle, mistakesOnly: false });
    renderTrainer();
  });
  $('btnCompleteNext').addEventListener('click', () => {
    dom.completeModal.hidden = true;
    const course = getCourse(state.currentCourseId);
    const idx = course.chapters.findIndex(x => x.id === state.currentChapterId);
    if (course.chapters[idx + 1]) {
      openChapter(course.id, course.chapters[idx + 1].id, 'theory');
    } else {
      showView('course');
    }
  });

  // Export PGN
  $('btnExportPgn').addEventListener('click', () => {
    const ch = getCurrentChapter();
    if (!ch) return;
    const pgn = Engine.exportChapterToPGN(ch);
    navigator.clipboard?.writeText(pgn).catch(() => {});
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ch.id}.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('PGN скопирован и скачан!', 'ok', 1500);
  });

  // Import PGN Modal
  const openImport = () => {
    $('importError').hidden = true;
    dom.importModal.hidden = false;
  };
  $('btnOpenImport').addEventListener('click', openImport);
  $('btnHeroImport').addEventListener('click', openImport);

  $('importPgnFile').addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      $('importPgnText').value = String(reader.result || '');
      if (!$('importCourseName').value.trim()) {
        $('importCourseName').value = file.name.replace(/\.pgn$/i, '');
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  $('btnConfirmImport').addEventListener('click', () => {
    const errEl = $('importError');
    errEl.hidden = true;
    const raw = $('importPgnText').value.trim();
    const courseName = $('importCourseName').value.trim() || 'Мой PGN курс';
    const sideChoice = $('importSide').value;

    try {
      const { chapters } = Engine.parsePGN(raw);
      if (sideChoice !== 'auto') {
        chapters.forEach(ch => { ch.side = sideChoice; });
      }
      const nCh = chapters.length;
      const chWord = nCh % 10 === 1 && nCh % 100 !== 11 ? 'глава' : (nCh % 10 >= 2 && nCh % 10 <= 4 && (nCh % 100 < 10 || nCh % 100 >= 20) ? 'главы' : 'глав');
      const newCourse = {
        id: `custom-course-${Date.now()}`,
        title: courseName,
        badge: 'Мой PGN',
        color: 'custom',
        level: `${nCh} гл.`,
        description: `Пользовательский курс, импортированный из PGN (${nCh} ${chWord}).`,
        isCustom: true,
        chapters
      };
      state.customCourses.push(newCourse);
      saveJSON(LS_KEYS.custom, state.customCourses);
      dom.importModal.hidden = true;
      $('importPgnText').value = '';
      $('importCourseName').value = '';
      state.currentCourseId = newCourse.id;
      showView('course');
    } catch (err) {
      errEl.textContent = err.message || 'Ошибка разбора PGN';
      errEl.hidden = false;
    }
  });

  // Sound toggle & Settings modal
  $('btnToggleSound').addEventListener('click', () => {
    state.settings.sound = !state.settings.sound;
    saveJSON(LS_KEYS.settings, state.settings);
    applySettings();
  });
  $('btnOpenSettings').addEventListener('click', () => {
    applySettings();
    dom.settingsModal.hidden = false;
  });

  document.querySelectorAll('#boardThemeGrid .theme-swatch').forEach(btn => {
    btn.addEventListener('click', () => {
      state.settings.theme = btn.dataset.theme;
      saveJSON(LS_KEYS.settings, state.settings);
      applySettings();
    });
  });
  $('optCoords').addEventListener('change', e => {
    state.settings.coords = e.target.checked;
    saveJSON(LS_KEYS.settings, state.settings);
    applySettings();
  });
  $('optSound').addEventListener('change', e => {
    state.settings.sound = e.target.checked;
    saveJSON(LS_KEYS.settings, state.settings);
    applySettings();
  });
  $('optAutoHint').addEventListener('change', e => {
    state.settings.autoHint = e.target.checked;
    saveJSON(LS_KEYS.settings, state.settings);
  });
  $('optAutoPlay').addEventListener('change', e => {
    state.settings.autoPlay = e.target.checked;
    saveJSON(LS_KEYS.settings, state.settings);
  });

  // Engine best move arrow & Play vs Bot buttons
  dom.btnToggleBestArrow.addEventListener('click', () => {
    state.eval.showBestArrow = !state.eval.showBestArrow;
    renderEvalBarUI();
    renderOverlay();
  });
  $('btnPlayFromHere').addEventListener('click', () => {
    const ch = getCurrentChapter();
    startBotFromCurrent(ch ? ch.side : state.boardState.turn);
  });
  $('botLevelSelect').addEventListener('change', e => {
    state.bot.level = parseInt(e.target.value, 10) || 1600;
    showToast(`Сила бота: ${state.bot.level}`, 'info', 1000);
    renderTrainer();
  });
  $('btnBotUndo').addEventListener('click', () => {
    if (state.mode !== 'bot' || state.bot.history.length <= 1) return;
    clearBotTimer();
    state.bot.thinking = false;
    state.bot.gameOver = false;
    state.bot.hintArrow = null;
    // Undo bot move + user move (if possible)
    state.bot.history.pop();
    if (state.bot.history.length > 1 && state.bot.history[state.bot.history.length - 1].state.turn !== state.bot.userSide) {
      state.bot.history.pop();
    }
    const top = state.bot.history[state.bot.history.length - 1];
    state.boardState = top.state;
    state.lastMove = top.lastMove;
    state.selectedSq = null;
    state.legalForSelected = [];
    Audio.play('move');
    renderTrainer();
  });
  $('btnBotHint').addEventListener('click', () => {
    if (state.mode !== 'bot' || state.bot.gameOver) return;
    const res = Bot.searchLocal(state.boardState, { depth: 3, maxMs: 450, wantEval: true });
    if (res && res.from && res.to) {
      state.bot.hintArrow = { from: res.from, to: res.to };
      showToast(`✨ Лучший ход: ${res.san}`, 'info', 1800);
      renderOverlay();
    }
  });
  $('btnBotReset').addEventListener('click', () => {
    if (!state.bot.startFen) return;
    state.boardState = Engine.loadFEN(state.bot.startFen);
    state.lastMove = state.bot.startLastMove;
    startBotFromCurrent(state.bot.userSide);
  });

  // Exam modal & controls
  $('btnOpenExam').addEventListener('click', () => {
    $('examModalBest').textContent = loadJSON(LS_KEYS.examBest, 0);
    dom.examModal.hidden = false;
  });
  $('btnStartExam').addEventListener('click', startExamSession);
  $('btnExamRetry').addEventListener('click', () => {
    dom.examResultModal.hidden = true;
    startExamSession();
  });
  $('btnExamHint').addEventListener('click', () => {
    if (state.mode !== 'exam' || state.exam.answered || !state.exam.currentItem) return;
    state.exam.hintLevel = Math.min(2, state.exam.hintLevel + 1);
    const exp = state.exam.currentItem.expected;
    showToast(state.exam.hintLevel === 1 ? `💡 ${buildSmartHint(exp)}` : `Ход: ${exp.san}`, 'info', 1600);
    renderBoard();
  });
  $('btnExamNext').addEventListener('click', () => {
    if (state.mode !== 'exam') return;
    clearExamTimer();
    if (state.exam.format === 'survival' && state.exam.lives <= 0) {
      finishExamSession();
    } else {
      loadExamItem(state.exam.index + 1);
    }
  });
  $('btnExamExit').addEventListener('click', () => {
    clearExamTimer();
    state.exam.active = false;
    state.mode = 'theory';
    showView('home');
  });

  // Progress Backup Export / Import (PC <-> Phone)
  $('btnExportBackup').addEventListener('click', () => {
    const payload = {
      app: 'open-chess-trainer',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      progress: state.progress,
      stats: state.stats,
      customCourses: state.customCourses,
      profile: state.profile,
      examBest: loadJSON(LS_KEYS.examBest, 0)
    };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `open-chess-backup-${todayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('✓ Резервная копия сохранена', 'ok', 1600);
  });

  $('importBackupFile').addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        if (!data || typeof data !== 'object') throw new Error('Неверный файл');
        if (data.settings) {
          state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
          saveJSON(LS_KEYS.settings, state.settings);
        }
        if (data.progress) {
          state.progress = { ...state.progress, ...data.progress };
          saveJSON(LS_KEYS.progress, state.progress);
        }
        if (data.stats) {
          state.stats = data.stats;
          saveJSON(LS_KEYS.stats, state.stats);
        }
        if (Array.isArray(data.customCourses)) {
          const existingIds = new Set(state.customCourses.map(c => c.id));
          for (const cc of data.customCourses) {
            if (!existingIds.has(cc.id)) state.customCourses.push(cc);
          }
          saveJSON(LS_KEYS.custom, state.customCourses);
        }
        if (data.profile) {
          state.profile = data.profile;
          saveJSON(LS_KEYS.profile, state.profile);
        }
        if (typeof data.examBest === 'number') {
          state.exam.best = Math.max(state.exam.best || 0, data.examBest);
          saveJSON(LS_KEYS.examBest, state.exam.best);
        }
        applySettings();
        updateDueBadge();
        dom.settingsModal.hidden = true;
        if (state.view === 'home') renderHome();
        if (state.view === 'course') renderCourse();
        showToast('✓ Прогресс успешно восстановлен!', 'ok', 1800);
      } catch {
        alert('Не удалось прочитать файл резервной копии JSON.');
      }
      e.target.value = '';
    };
    reader.readAsText(file, 'utf-8');
  });

  $('btnResetProgress').addEventListener('click', () => {
    if (confirm('Точно сбросить весь прогресс по главам и статистику?')) {
      state.progress = {};
      state.stats = { reviewedToday: 0, lastDate: todayStr(), streak: 0, totalCorrect: 0, totalErrors: 0 };
      saveJSON(LS_KEYS.progress, state.progress);
      saveJSON(LS_KEYS.stats, state.stats);
      dom.settingsModal.hidden = true;
      updateDueBadge();
      if (state.view === 'home') renderHome();
      if (state.view === 'course') renderCourse();
    }
  });

  // Close modals
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => { $(btn.dataset.close).hidden = true; });
  });
  document.querySelectorAll('.modal-backdrop').forEach(bd => {
    bd.addEventListener('click', e => {
      if (e.target === bd) bd.hidden = true;
    });
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop').forEach(m => { m.hidden = true; });
      return;
    }
    if (state.view !== 'trainer') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); stepNext(); }
    else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (state.mode === 'drill') undoDrillMove();
      else stepPrev();
    }
    else if (e.key === 'Backspace' && state.mode === 'drill') { e.preventDefault(); undoDrillMove(); }
    else if (e.key === 'Home') { e.preventDefault(); stepFirst(); }
    else if (e.key === 'End') { e.preventDefault(); stepLast(); }
    else if (e.key.toLowerCase() === 'f') { state.flipped = !state.flipped; renderTrainer(); }
    else if (e.key.toLowerCase() === 'h' && state.mode === 'drill') { $('btnHint').click(); }
    else if (e.key.toLowerCase() === 'r' && state.mode === 'drill') { $('btnRestartDrill').click(); }
  });

  /* ---- Init ---- */
  applySettings();
  ensureTodayStats();
  updateDueBadge();
  renderHome();

  // Register PWA service worker (http/https only, never on file://)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

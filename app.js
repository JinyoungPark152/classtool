(() => {
  'use strict';

  const STORAGE_KEY = 'smart_classroom_board_v1';
  const PRESETS_KEY = 'smart_classroom_presets_v1';
  const GRID_SIZE = 24;

  const BG_PRESETS = {
    chalkboard: { css: 'linear-gradient(135deg, #0f2922 0%, #143d32 50%, #0b1f1a 100%)', defaultTheme: 'dark' },
    midnight: { css: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%)', defaultTheme: 'dark' },
    sky: { css: 'linear-gradient(135deg, #bae6fd 0%, #e0f2fe 100%)', defaultTheme: 'light' },
    cream: { css: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)', defaultTheme: 'light' },
    sunset: { css: 'linear-gradient(135deg, #4c1d95 0%, #be185d 100%)', defaultTheme: 'dark' },
    forest: { css: 'linear-gradient(135deg, #064e3b 0%, #0284c7 100%)', defaultTheme: 'dark' },
  };

  const DEFAULT_ROSTER = [
    '김민준', '이서연', '박도윤', '최지우', '정하준',
    '강서윤', '조은우', '윤하은', '장시우', '임지민',
    '한유준', '오수아', '서지호', '신채원', '권도현',
    '황아린', '안예준', '송다은', '류건우', '홍서현',
  ];

  const DEFAULT_SCHEDULE = [
    { time: '08:40~09:00', title: '아침 조회 & 독서', done: false },
    { time: '09:00~09:40', title: '1교시 국어', done: false },
    { time: '09:50~10:30', title: '2교시 수학', done: false },
    { time: '10:40~11:20', title: '3교시 사회', done: false },
    { time: '11:30~12:10', title: '4교시 과학', done: false },
    { time: '12:10~13:00', title: '점심시간', done: false },
    { time: '13:00~13:40', title: '5교시 영어', done: false },
  ];

  let state = {
    widgets: [],
    nextZ: 10,
    gridSnap: false,
    focusMode: false,
    theme: 'dark',
    bgType: 'preset',
    bgValue: 'chalkboard',
    bgDim: 20,
    roster: [...DEFAULT_ROSTER],
  };

  const timerIntervals = new Map();

  const canvasEl = document.getElementById('canvas');
  const bgLayer = document.getElementById('bg-layer');
  const bgDim = document.getElementById('bg-dim');
  const gridOverlay = document.getElementById('grid-overlay');
  const toastEl = document.getElementById('toast');

  const uid = () => 'w_' + Math.random().toString(36).slice(2, 9);

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('opacity-0');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.add('opacity-0'), 2200);
  }

  function snapVal(v) {
    return state.gridSnap ? Math.round(v / GRID_SIZE) * GRID_SIZE : v;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast('저장 공간이 부족합니다. 배경 이미지 크기를 줄여주세요.');
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        state = { ...state, ...JSON.parse(raw) };
        return true;
      }
    } catch (e) {
      console.error(e);
    }
    return false;
  }

  function playChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.12);
        gain.gain.setValueAtTime(0.001, now + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.22, now + i * 0.12 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.12);
        osc.stop(now + i * 0.12 + 0.6);
      });
    } catch (e) {}
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Clock ---
  function updateClock() {
    const now = new Date();
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    document.getElementById('live-date').textContent =
      `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 (${days[now.getDay()]})`;
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    document.getElementById('live-clock').textContent = `${hh}:${mm}:${ss}`;
  }
  setInterval(updateClock, 1000);
  updateClock();

  // --- Background & Theme ---
  function applyVisualSettings() {
    document.body.classList.toggle('theme-light', state.theme === 'light');
    document.body.classList.toggle('focus-mode', state.focusMode);

    if (state.bgType === 'preset' && BG_PRESETS[state.bgValue]) {
      bgLayer.style.background = BG_PRESETS[state.bgValue].css;
      bgLayer.style.backgroundImage = BG_PRESETS[state.bgValue].css;
    } else {
      bgLayer.style.background = `url("${state.bgValue}") center/cover no-repeat`;
    }

    bgDim.style.backgroundColor = `rgba(0, 0, 0, ${state.bgDim / 100})`;
    document.getElementById('input-bg-dim').value = state.bgDim;
    document.getElementById('dim-value-label').textContent = `${state.bgDim}%`;

    gridOverlay.classList.toggle('hidden', !state.gridSnap || state.focusMode);
    document.getElementById('grid-snap-label').textContent = state.gridSnap ? '격자 ON' : '격자 OFF';

    const focusIcon = document.getElementById('focus-icon');
    const focusLabel = document.getElementById('focus-label');
    if (state.focusMode) {
      focusIcon.textContent = '🔓';
      focusLabel.textContent = '편집 모드로 돌아가기 (L)';
    } else {
      focusIcon.textContent = '🔒';
      focusLabel.textContent = '수업 집중 모드';
    }
  }

  // --- Widget Defaults ---
  function createWidgetData(type, overrides = {}) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const offset = (state.widgets.length % 6) * 26;

    const defaults = {
      timer: {
        title: '타이머',
        icon: '⏱️',
        w: 380,
        h: 340,
        minW: 300,
        minH: 280,
        data: {
          mode: 'countdown',
          durationSec: 300,
          remainingSec: 300,
          elapsedSec: 0,
          loopCount: 1,
          running: false,
          sound: true,
        },
      },
      random: {
        title: '뽑기 · 모둠 · 자리',
        icon: '🎲',
        w: 440,
        h: 420,
        minW: 340,
        minH: 340,
        data: {
          tab: 'pick',
          picked: null,
          usedNames: [],
          excludeUsed: true,
          groupCount: 4,
          groups: [],
          rows: 4,
          cols: 5,
          seats: [],
          editingRoster: false,
        },
      },
      poll: {
        title: '학급 투표',
        icon: '📊',
        w: 410,
        h: 390,
        minW: 320,
        minH: 310,
        data: {
          question: '오늘 가장 재미있었던 활동은?',
          options: [
            { id: 'o1', label: '모둠 토의', votes: 0, color: '#38bdf8' },
            { id: 'o2', label: '퀴즈 게임', votes: 0, color: '#34d399' },
            { id: 'o3', label: '발표 시간', votes: 0, color: '#a78bfa' },
          ],
          blind: false,
          chartType: 'bar',
          editing: false,
        },
      },
      calendar: {
        title: '학급 캘린더',
        icon: '📅',
        w: 390,
        h: 390,
        minW: 320,
        minH: 320,
        data: {
          year: new Date().getFullYear(),
          month: new Date().getMonth(),
          selectedDate: null,
          events: {},
        },
      },
      memo: {
        title: '메모 & 판서',
        icon: '✏️',
        w: 430,
        h: 380,
        minW: 300,
        minH: 280,
        data: {
          mode: 'text',
          text: '오늘의 안내사항\n1. 교과서와 필기도구 준비하기\n2. 모둠 활동 시 작은 목소리로 이야기하기',
          fontSize: 24,
          penColor: '#38bdf8',
          penSize: 4,
          drawingData: null,
        },
      },
      schedule: {
        title: '오늘의 시간표',
        icon: '🗓️',
        w: 360,
        h: 410,
        minW: 290,
        minH: 300,
        data: {
          items: JSON.parse(JSON.stringify(DEFAULT_SCHEDULE)),
          editing: false,
        },
      },
    };

    const base = defaults[type];
    const x = snapVal(Math.max(20, Math.min(vw - base.w - 20, Math.round((vw - base.w) / 2) + offset - 60)));
    const y = snapVal(Math.max(68, Math.min(vh - base.h - 90, 90 + offset)));

    return {
      id: uid(),
      type,
      title: base.title,
      icon: base.icon,
      x,
      y,
      w: base.w,
      h: base.h,
      minW: base.minW,
      minH: base.minH,
      z: ++state.nextZ,
      data: JSON.parse(JSON.stringify(base.data)),
      ...overrides,
    };
  }

  // --- Widget Lifecycle ---
  function addWidget(type) {
    const w = createWidgetData(type);
    state.widgets.push(w);
    renderWidget(w);
    saveState();
  }

  function removeWidget(id) {
    stopTimerInterval(id);
    state.widgets = state.widgets.filter((w) => w.id !== id);
    const el = document.getElementById(id);
    if (el) el.remove();
    saveState();
  }

  function bringToFront(w) {
    w.z = ++state.nextZ;
    const el = document.getElementById(w.id);
    if (el) el.style.zIndex = w.z;
  }

  function renderAllWidgets() {
    timerIntervals.forEach((iv) => clearInterval(iv));
    timerIntervals.clear();
    canvasEl.innerHTML = '';
    state.widgets.forEach(renderWidget);
  }

  function renderWidget(w) {
    let el = document.getElementById(w.id);
    if (!el) {
      el = document.createElement('section');
      el.id = w.id;
      el.className = 'widget-card absolute rounded-3xl flex flex-col overflow-hidden animate-pop';
      canvasEl.appendChild(el);
    }
    el.style.left = `${w.x}px`;
    el.style.top = `${w.y}px`;
    el.style.width = `${w.w}px`;
    el.style.height = `${w.h}px`;
    el.style.zIndex = w.z;

    el.innerHTML = `
      <div class="widget-header flex items-center justify-between px-4 py-2.5 border-b border-white/10 cursor-move shrink-0">
        <div class="flex items-center gap-2 font-black text-base tracking-tight truncate">
          <span>${w.icon}</span>
          <span class="truncate">${escapeHtml(w.title)}</span>
        </div>
        <div class="edit-only flex items-center gap-1">
          <button data-action="close" class="w-7 h-7 rounded-full hover:bg-rose-500/25 hover:text-rose-400 flex items-center justify-center text-sm font-bold transition" title="위젯 닫기">✕</button>
        </div>
      </div>
      <div class="widget-body flex-1 p-4 overflow-hidden flex flex-col min-h-0"></div>
      <div class="resize-handle edit-only" title="크기 조절">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M13 4L4 13M13 9L9 13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </div>
    `;

    el.addEventListener('pointerdown', () => bringToFront(w));

    const header = el.querySelector('.widget-header');
    header.addEventListener('pointerdown', (e) => {
      if (state.focusMode || e.target.closest('button')) return;
      startDrag(e, w, el);
    });

    const resizeHandle = el.querySelector('.resize-handle');
    resizeHandle.addEventListener('pointerdown', (e) => {
      if (state.focusMode) return;
      e.stopPropagation();
      startResize(e, w, el);
    });

    el.querySelector('[data-action="close"]').addEventListener('click', () => removeWidget(w.id));
    renderWidgetBody(w, el.querySelector('.widget-body'));
  }

  function startDrag(e, w, el) {
    e.preventDefault();
    el.classList.add('is-dragging');
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = w.x;
    const origY = w.y;

    function onMove(ev) {
      const nx = snapVal(Math.max(0, Math.min(window.innerWidth - 100, origX + ev.clientX - startX)));
      const ny = snapVal(Math.max(54, Math.min(window.innerHeight - 60, origY + ev.clientY - startY)));
      w.x = nx;
      w.y = ny;
      el.style.left = `${nx}px`;
      el.style.top = `${ny}px`;
    }

    function onUp() {
      el.classList.remove('is-dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      saveState();
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function startResize(e, w, el) {
    e.preventDefault();
    el.classList.add('is-dragging');
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = w.w;
    const origH = w.h;

    function onMove(ev) {
      const nw = snapVal(Math.max(w.minW || 280, Math.min(window.innerWidth - w.x - 8, origW + ev.clientX - startX)));
      const nh = snapVal(Math.max(w.minH || 240, Math.min(window.innerHeight - w.y - 8, origH + ev.clientY - startY)));
      w.w = nw;
      w.h = nh;
      el.style.width = `${nw}px`;
      el.style.height = `${nh}px`;
      if (w.type === 'memo' && w.data.mode === 'draw') {
        syncDrawCanvasSize(w, el.querySelector('canvas'));
      }
    }

    function onUp() {
      el.classList.remove('is-dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      saveState();
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function renderWidgetBody(w, body) {
    switch (w.type) {
      case 'timer': return renderTimer(w, body);
      case 'random': return renderRandom(w, body);
      case 'poll': return renderPoll(w, body);
      case 'calendar': return renderCalendar(w, body);
      case 'memo': return renderMemo(w, body);
      case 'schedule': return renderSchedule(w, body);
    }
  }

  // 1. TIMER
  function formatSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function stopTimerInterval(id) {
    if (timerIntervals.has(id)) {
      clearInterval(timerIntervals.get(id));
      timerIntervals.delete(id);
    }
  }

  function startTimerInterval(w, body) {
    stopTimerInterval(w.id);
    const iv = setInterval(() => {
      const d = w.data;
      if (!d.running) return;
      if (d.mode === 'countup') {
        d.elapsedSec += 1;
      } else {
        d.remainingSec -= 1;
        if (d.remainingSec <= 0) {
          if (d.sound) playChime();
          if (d.mode === 'loop') {
            d.loopCount += 1;
            d.remainingSec = d.durationSec;
            showToast(`🔁 루프 ${d.loopCount}회차 시작!`);
          } else {
            d.remainingSec = 0;
            d.running = false;
            stopTimerInterval(w.id);
            showToast('⏱️ 타이머가 종료되었습니다!');
          }
        }
      }
      saveState();
      if (document.getElementById(w.id)) renderTimer(w, body);
      else stopTimerInterval(w.id);
    }, 1000);
    timerIntervals.set(w.id, iv);
  }

  function renderTimer(w, body) {
    const d = w.data;
    const isUp = d.mode === 'countup';
    const displaySec = isUp ? d.elapsedSec : d.remainingSec;
    const pct = isUp ? 100 : (d.durationSec > 0 ? Math.round((d.remainingSec / d.durationSec) * 100) : 0);
    const urgent = !isUp && d.remainingSec <= 10 && d.remainingSec > 0;

    body.innerHTML = `
      <div class="flex items-center justify-between gap-1 mb-2 edit-only">
        <div class="flex bg-black/25 p-1 rounded-xl text-xs font-bold">
          <button data-mode="countdown" class="px-2.5 py-1 rounded-lg ${d.mode === 'countdown' ? 'bg-sky-500 text-slate-950' : 'widget-muted'}">카운트다운</button>
          <button data-mode="countup" class="px-2.5 py-1 rounded-lg ${d.mode === 'countup' ? 'bg-sky-500 text-slate-950' : 'widget-muted'}">스톱워치</button>
          <button data-mode="loop" class="px-2.5 py-1 rounded-lg ${d.mode === 'loop' ? 'bg-sky-500 text-slate-950' : 'widget-muted'}">루프</button>
        </div>
        <button data-action="sound" class="px-2.5 py-1 rounded-xl bg-black/25 text-xs font-bold">${d.sound ? '🔔 소리 ON' : '🔕 무음'}</button>
      </div>

      <div class="flex-1 flex flex-col items-center justify-center my-1">
        ${d.mode === 'loop' ? `<div class="text-xs font-black px-3 py-0.5 rounded-full bg-amber-500/20 text-amber-300 mb-1">🔁 ${d.loopCount}회차 진행 중</div>` : ''}
        <div class="text-6xl font-black tracking-tight tabular-nums ${urgent ? 'text-rose-400 animate-pulse' : ''}">${formatSec(displaySec)}</div>
        ${!isUp ? `
          <div class="w-full h-2.5 bg-black/25 rounded-full overflow-hidden mt-3">
            <div class="h-full transition-all duration-500 rounded-full ${urgent ? 'bg-rose-500' : 'bg-sky-400'}" style="width:${pct}%"></div>
          </div>
        ` : ''}
      </div>

      ${!isUp ? `
        <div class="edit-only flex items-center justify-center gap-1.5 mb-3 flex-wrap">
          ${[60, 180, 300, 600, 900].map(sec => `
            <button data-preset="${sec}" class="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-sky-500/30 text-xs font-bold">${sec / 60}분</button>
          `).join('')}
          <div class="flex items-center gap-1 ml-1">
            <input type="number" min="1" max="180" value="${Math.max(1, Math.round(d.durationSec / 60))}" class="timer-min-input w-12 px-1.5 py-1 rounded-lg bg-black/30 border border-white/15 text-xs font-bold text-center" />
            <span class="text-xs widget-muted">분</span>
          </div>
        </div>
      ` : ''}

      <div class="flex items-center justify-center gap-2.5 shrink-0">
        <button data-action="toggle" class="flex-1 py-2.5 rounded-2xl font-black text-base transition ${d.running ? 'bg-amber-500 hover:bg-amber-400 text-slate-950' : 'bg-sky-500 hover:bg-sky-400 text-slate-950'}">
          ${d.running ? '⏸ 일시정지' : '▶ 시작'}
        </button>
        <button data-action="reset" class="px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 font-bold text-sm transition">↺ 초기화</button>
      </div>
    `;

    if (d.running && !timerIntervals.has(w.id)) startTimerInterval(w, body);

    body.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => {
      stopTimerInterval(w.id);
      d.running = false;
      d.mode = btn.dataset.mode;
      d.remainingSec = d.durationSec;
      d.elapsedSec = 0;
      d.loopCount = 1;
      saveState();
      renderTimer(w, body);
    }));

    body.querySelector('[data-action="sound"]')?.addEventListener('click', () => {
      d.sound = !d.sound;
      saveState();
      renderTimer(w, body);
    });

    body.querySelectorAll('[data-preset]').forEach(btn => btn.addEventListener('click', () => {
      stopTimerInterval(w.id);
      d.running = false;
      d.durationSec = Number(btn.dataset.preset);
      d.remainingSec = d.durationSec;
      saveState();
      renderTimer(w, body);
    }));

    body.querySelector('.timer-min-input')?.addEventListener('change', (e) => {
      const mins = Math.max(1, Math.min(180, Number(e.target.value) || 1));
      stopTimerInterval(w.id);
      d.running = false;
      d.durationSec = mins * 60;
      d.remainingSec = d.durationSec;
      saveState();
      renderTimer(w, body);
    });

    body.querySelector('[data-action="toggle"]').addEventListener('click', () => {
      d.running = !d.running;
      if (d.running) {
        if (d.mode !== 'countup' && d.remainingSec <= 0) d.remainingSec = d.durationSec;
        startTimerInterval(w, body);
      } else {
        stopTimerInterval(w.id);
      }
      saveState();
      renderTimer(w, body);
    });

    body.querySelector('[data-action="reset"]').addEventListener('click', () => {
      stopTimerInterval(w.id);
      d.running = false;
      d.remainingSec = d.durationSec;
      d.elapsedSec = 0;
      d.loopCount = 1;
      saveState();
      renderTimer(w, body);
    });
  }

  // 2. RANDOMIZER
  function shuffle(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function renderRandom(w, body) {
    const d = w.data;
    const roster = state.roster;

    if (d.editingRoster) {
      body.innerHTML = `
        <div class="flex items-center justify-between mb-2">
          <span class="font-bold text-sm">학생 명단 편집 (총 ${roster.length}명)</span>
          <button data-action="done-roster" class="px-3 py-1 rounded-xl bg-sky-500 text-slate-950 font-bold text-xs">저장 후 돌아가기</button>
        </div>
        <p class="text-xs widget-muted mb-2">줄바꿈 또는 쉼표(,)로 구분해 입력하세요. 모든 뽑기/배정 위젯에 공통 적용됩니다.</p>
        <textarea class="roster-textarea flex-1 w-full p-3 rounded-2xl bg-black/30 border border-white/15 text-sm leading-relaxed focus:outline-none focus:border-sky-400 resize-none">${escapeHtml(roster.join('\n'))}</textarea>
      `;
      body.querySelector('[data-action="done-roster"]').addEventListener('click', () => {
        const list = body.querySelector('.roster-textarea').value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
        state.roster = list.length ? list : [...DEFAULT_ROSTER];
        d.editingRoster = false;
        d.usedNames = [];
        saveState();
        renderRandom(w, body);
      });
      return;
    }

    const tabsHtml = `
      <div class="flex items-center justify-between gap-2 mb-3 shrink-0">
        <div class="flex bg-black/25 p-1 rounded-xl text-xs font-bold">
          <button data-tab="pick" class="px-2.5 py-1 rounded-lg ${d.tab === 'pick' ? 'bg-emerald-500 text-slate-950' : 'widget-muted'}">이름 뽑기</button>
          <button data-tab="group" class="px-2.5 py-1 rounded-lg ${d.tab === 'group' ? 'bg-emerald-500 text-slate-950' : 'widget-muted'}">모둠 배정</button>
          <button data-tab="seat" class="px-2.5 py-1 rounded-lg ${d.tab === 'seat' ? 'bg-emerald-500 text-slate-950' : 'widget-muted'}">자리 배치</button>
        </div>
        <button data-action="edit-roster" class="edit-only px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold">👥 명단 (${roster.length})</button>
      </div>
    `;

    let contentHtml = '';
    if (d.tab === 'pick') {
      const available = d.excludeUsed ? roster.filter(n => !d.usedNames.includes(n)) : roster;
      contentHtml = `
        <div class="flex-1 flex flex-col items-center justify-center bg-black/20 rounded-2xl p-4 mb-3">
          <div class="text-xs widget-muted font-bold mb-1">남은 인원: ${available.length} / ${roster.length}명</div>
          <div class="pick-result text-5xl font-black tracking-tight text-emerald-300 my-2 text-center">${d.picked ? escapeHtml(d.picked) : '❓'}</div>
          ${d.usedNames.length ? `<div class="text-xs widget-muted mt-1 text-center line-clamp-2">뽑힌 학생: ${escapeHtml(d.usedNames.join(', '))}</div>` : ''}
        </div>
        <div class="flex items-center justify-between gap-2 shrink-0">
          <label class="edit-only flex items-center gap-1.5 text-xs font-bold cursor-pointer">
            <input type="checkbox" class="chk-exclude accent-emerald-400" ${d.excludeUsed ? 'checked' : ''} /> 중복 제외
          </label>
          <div class="flex gap-2 flex-1 justify-end">
            <button data-action="reset-pick" class="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold">초기화</button>
            <button data-action="do-pick" class="px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm">🎲 뽑기!</button>
          </div>
        </div>
      `;
    } else if (d.tab === 'group') {
      const groupColors = ['border-sky-400/50 bg-sky-500/10', 'border-emerald-400/50 bg-emerald-500/10', 'border-amber-400/50 bg-amber-500/10', 'border-violet-400/50 bg-violet-500/10', 'border-rose-400/50 bg-rose-500/10', 'border-cyan-400/50 bg-cyan-500/10'];
      contentHtml = `
        <div class="edit-only flex items-center justify-between gap-2 mb-2.5 shrink-0">
          <div class="flex items-center gap-2 text-xs font-bold">
            <span>모둠 수:</span>
            <input type="number" min="2" max="10" value="${d.groupCount}" class="input-group-count w-14 px-2 py-1 rounded-lg bg-black/30 border border-white/15 text-center" />
            <span>모둠</span>
          </div>
          <button data-action="do-group" class="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs">🔀 랜덤 배정</button>
        </div>
        <div class="flex-1 overflow-y-auto custom-scroll grid grid-cols-2 gap-2 content-start">
          ${d.groups.length ? d.groups.map((g, idx) => `
            <div class="p-2.5 rounded-2xl border ${groupColors[idx % groupColors.length]}">
              <div class="text-xs font-black mb-1">${idx + 1}모둠 (${g.length}명)</div>
              <div class="text-sm font-bold leading-snug">${escapeHtml(g.join(', '))}</div>
            </div>
          `).join('') : `<div class="col-span-2 text-center widget-muted text-sm py-10">상단의 '랜덤 배정' 버튼을 눌러 모둠을 구성하세요.</div>`}
        </div>
      `;
    } else {
      contentHtml = `
        <div class="edit-only flex items-center justify-between gap-2 mb-2 shrink-0 text-xs font-bold">
          <div class="flex items-center gap-1.5">
            <input type="number" min="2" max="8" value="${d.rows}" class="input-rows w-12 px-1.5 py-1 rounded-lg bg-black/30 border border-white/15 text-center" />행 ×
            <input type="number" min="2" max="8" value="${d.cols}" class="input-cols w-12 px-1.5 py-1 rounded-lg bg-black/30 border border-white/15 text-center" />열
          </div>
          <button data-action="do-seat" class="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs">🪑 자리 섞기</button>
        </div>
        <div class="text-center text-xs font-black py-1 rounded-lg bg-white/10 mb-2 tracking-widest">▲ 칠판 / 교탁 ▲</div>
        <div class="flex-1 overflow-y-auto custom-scroll grid gap-1.5" style="grid-template-columns: repeat(${d.cols}, minmax(0, 1fr));">
          ${d.seats.length ? d.seats.slice(0, d.rows * d.cols).map(name => `
            <div class="rounded-xl bg-black/25 border border-white/10 flex items-center justify-center p-1 text-center font-bold text-xs min-h-[38px]">
              ${name ? escapeHtml(name) : '<span class="widget-muted">-</span>'}
            </div>
          `).join('') : `<div class="col-span-full text-center widget-muted text-sm py-8">'자리 섞기'를 눌러 좌석을 배치하세요.</div>`}
        </div>
      `;
    }

    body.innerHTML = tabsHtml + contentHtml;

    body.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
      d.tab = b.dataset.tab;
      saveState();
      renderRandom(w, body);
    }));
    body.querySelector('[data-action="edit-roster"]')?.addEventListener('click', () => {
      d.editingRoster = true;
      renderRandom(w, body);
    });
    body.querySelector('.chk-exclude')?.addEventListener('change', (e) => {
      d.excludeUsed = e.target.checked;
      saveState();
    });
    body.querySelector('[data-action="reset-pick"]')?.addEventListener('click', () => {
      d.usedNames = [];
      d.picked = null;
      saveState();
      renderRandom(w, body);
    });
    body.querySelector('[data-action="do-pick"]')?.addEventListener('click', () => {
      const pool = d.excludeUsed ? roster.filter(n => !d.usedNames.includes(n)) : roster;
      if (!pool.length) {
        showToast('모든 학생이 한 번씩 뽑혔습니다. 초기화를 눌러주세요!');
        return;
      }
      const resultEl = body.querySelector('.pick-result');
      let ticks = 0;
      const spin = setInterval(() => {
        resultEl.textContent = pool[Math.floor(Math.random() * pool.length)];
        if (++ticks >= 10) {
          clearInterval(spin);
          const chosen = pool[Math.floor(Math.random() * pool.length)];
          d.picked = chosen;
          if (d.excludeUsed && !d.usedNames.includes(chosen)) d.usedNames.push(chosen);
          saveState();
          renderRandom(w, body);
        }
      }, 55);
    });
    body.querySelector('.input-group-count')?.addEventListener('change', (e) => {
      d.groupCount = Math.max(2, Math.min(10, Number(e.target.value) || 4));
      saveState();
    });
    body.querySelector('[data-action="do-group"]')?.addEventListener('click', () => {
      const shuffled = shuffle(roster);
      const groups = Array.from({ length: d.groupCount }, () => []);
      shuffled.forEach((name, i) => groups[i % d.groupCount].push(name));
      d.groups = groups;
      saveState();
      renderRandom(w, body);
    });
    body.querySelector('.input-rows')?.addEventListener('change', (e) => {
      d.rows = Math.max(2, Math.min(8, Number(e.target.value) || 4));
      saveState();
      renderRandom(w, body);
    });
    body.querySelector('.input-cols')?.addEventListener('change', (e) => {
      d.cols = Math.max(2, Math.min(8, Number(e.target.value) || 5));
      saveState();
      renderRandom(w, body);
    });
    body.querySelector('[data-action="do-seat"]')?.addEventListener('click', () => {
      const shuffled = shuffle(roster);
      d.seats = Array.from({ length: d.rows * d.cols }, (_, i) => shuffled[i] || '');
      saveState();
      renderRandom(w, body);
    });
  }

  // 3. POLL
  function renderPoll(w, body) {
    const d = w.data;
    const totalVotes = d.options.reduce((sum, o) => sum + o.votes, 0);

    if (d.editing) {
      body.innerHTML = `
        <div class="flex items-center justify-between mb-2">
          <span class="font-bold text-sm">투표 항목 편집</span>
          <button data-action="save-poll" class="px-3 py-1 rounded-xl bg-violet-500 text-white font-bold text-xs">완료</button>
        </div>
        <input type="text" class="poll-q-input w-full px-3 py-2 rounded-xl bg-black/30 border border-white/15 text-sm font-bold mb-2" value="${escapeHtml(d.question)}" placeholder="투표 질문" />
        <div class="flex-1 overflow-y-auto custom-scroll space-y-1.5 mb-2">
          ${d.options.map((o, idx) => `
            <div class="flex items-center gap-1.5">
              <span class="w-3 h-3 rounded-full shrink-0" style="background:${o.color}"></span>
              <input type="text" data-opt-idx="${idx}" class="poll-opt-input flex-1 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/15 text-xs font-bold" value="${escapeHtml(o.label)}" />
              ${d.options.length > 2 ? `<button data-del-opt="${idx}" class="px-2 py-1 text-rose-400 text-xs font-bold">✕</button>` : ''}
            </div>
          `).join('')}
        </div>
        ${d.options.length < 6 ? `<button data-action="add-opt" class="w-full py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold">+ 선택지 추가</button>` : ''}
      `;
      body.querySelector('[data-action="add-opt"]')?.addEventListener('click', () => {
        const palette = ['#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#f472b6', '#fb7185'];
        d.options.push({ id: uid(), label: `선택지 ${d.options.length + 1}`, votes: 0, color: palette[d.options.length % palette.length] });
        renderPoll(w, body);
      });
      body.querySelectorAll('[data-del-opt]').forEach(b => b.addEventListener('click', () => {
        d.options.splice(Number(b.dataset.delOpt), 1);
        renderPoll(w, body);
      }));
      body.querySelector('[data-action="save-poll"]').addEventListener('click', () => {
        d.question = body.querySelector('.poll-q-input').value.trim() || '학급 투표';
        body.querySelectorAll('.poll-opt-input').forEach(inp => {
          const i = Number(inp.dataset.optIdx);
          d.options[i].label = inp.value.trim() || `선택지 ${i + 1}`;
        });
        d.editing = false;
        saveState();
        renderPoll(w, body);
      });
      return;
    }

    let pieSvg = '';
    if (d.chartType === 'pie' && !d.blind) {
      let acc = 0;
      const slices = totalVotes === 0
        ? `<circle cx="50" cy="50" r="38" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="18"/>`
        : d.options.map(o => {
            const frac = o.votes / totalVotes;
            if (frac <= 0) return '';
            const dash = `${frac * 238.76} 238.76`;
            const rot = acc * 360 - 90;
            acc += frac;
            return `<circle cx="50" cy="50" r="38" fill="none" stroke="${o.color}" stroke-width="18" stroke-dasharray="${dash}" transform="rotate(${rot} 50 50)"/>`;
          }).join('');
      pieSvg = `
        <div class="flex items-center justify-center my-1 shrink-0">
          <svg width="116" height="116" viewBox="0 0 100 100">
            ${slices}
            <text x="50" y="54" text-anchor="middle" fill="currentColor" font-size="14" font-weight="900">${totalVotes}표</text>
          </svg>
        </div>
      `;
    }

    body.innerHTML = `
      <div class="flex items-start justify-between gap-2 mb-2 shrink-0">
        <h3 class="text-lg font-black leading-snug">${escapeHtml(d.question)}</h3>
        <div class="edit-only flex items-center gap-1 shrink-0">
          <button data-action="toggle-blind" class="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold">${d.blind ? '🙈 블라인드' : '👁️ 공개'}</button>
          <button data-action="toggle-chart" class="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold">${d.chartType === 'bar' ? '📊 막대' : '🍩 원형'}</button>
          <button data-action="edit-poll" class="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold">✏️</button>
        </div>
      </div>

      ${pieSvg}

      <div class="flex-1 overflow-y-auto custom-scroll space-y-2 pr-0.5">
        ${d.options.map((o, idx) => {
          const pct = totalVotes > 0 ? Math.round((o.votes / totalVotes) * 100) : 0;
          return `
            <div class="relative rounded-2xl bg-black/25 border border-white/10 overflow-hidden">
              ${!d.blind && d.chartType === 'bar' ? `<div class="absolute inset-y-0 left-0 opacity-30 transition-all duration-300" style="width:${pct}%; background:${o.color}"></div>` : ''}
              <div class="relative flex items-center justify-between px-3 py-2.5 gap-2">
                <button data-vote="${idx}" class="flex-1 text-left flex items-center gap-2 font-bold text-base hover:opacity-80">
                  <span class="w-3 h-3 rounded-full shrink-0" style="background:${o.color}"></span>
                  <span class="truncate">${escapeHtml(o.label)}</span>
                </button>
                <div class="flex items-center gap-1.5 shrink-0">
                  <span class="font-black text-sm tabular-nums">${d.blind ? '?' : `${o.votes}표 (${pct}%)`}</span>
                  <button data-unvote="${idx}" class="edit-only w-6 h-6 rounded-lg bg-white/10 hover:bg-rose-500/30 text-xs font-bold">-</button>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="flex items-center justify-between mt-2 pt-2 border-t border-white/10 text-xs widget-muted shrink-0">
        <span class="font-bold">총 참여: ${totalVotes}표 (항목 클릭 시 +1표)</span>
        <button data-action="reset-poll" class="edit-only text-rose-400 hover:text-rose-300 font-bold">투표 초기화</button>
      </div>
    `;

    body.querySelectorAll('[data-vote]').forEach(b => b.addEventListener('click', () => {
      d.options[Number(b.dataset.vote)].votes += 1;
      saveState();
      renderPoll(w, body);
    }));
    body.querySelectorAll('[data-unvote]').forEach(b => b.addEventListener('click', () => {
      const opt = d.options[Number(b.dataset.unvote)];
      opt.votes = Math.max(0, opt.votes - 1);
      saveState();
      renderPoll(w, body);
    }));
    body.querySelector('[data-action="toggle-blind"]')?.addEventListener('click', () => {
      d.blind = !d.blind;
      saveState();
      renderPoll(w, body);
    });
    body.querySelector('[data-action="toggle-chart"]')?.addEventListener('click', () => {
      d.chartType = d.chartType === 'bar' ? 'pie' : 'bar';
      saveState();
      renderPoll(w, body);
    });
    body.querySelector('[data-action="edit-poll"]')?.addEventListener('click', () => {
      d.editing = true;
      renderPoll(w, body);
    });
    body.querySelector('[data-action="reset-poll"]')?.addEventListener('click', () => {
      d.options.forEach(o => o.votes = 0);
      saveState();
      renderPoll(w, body);
    });
  }

  // 4. CALENDAR
  function renderCalendar(w, body) {
    const d = w.data;
    const today = new Date();
    const firstDay = new Date(d.year, d.month, 1).getDay();
    const daysInMonth = new Date(d.year, d.month + 1, 0).getDate();
    const dayNames = ['일', '월', '화', '수', '목', '금', '토'];

    const cells = [];
    for (let i = 0; i < firstDay; i++) cells.push('');
    for (let day = 1; day <= daysInMonth; day++) cells.push(day);

    const selKey = d.selectedDate;
    const selEvent = selKey ? (d.events[selKey] || '') : '';

    body.innerHTML = `
      <div class="flex items-center justify-between mb-2 shrink-0">
        <div class="text-xl font-black">${d.year}년 ${d.month + 1}월</div>
        <div class="flex items-center gap-1">
          <button data-nav="-1" class="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold">◀</button>
          <button data-nav="today" class="px-2.5 py-1 rounded-xl bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 text-xs font-bold">오늘</button>
          <button data-nav="1" class="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold">▶</button>
        </div>
      </div>

      <div class="grid grid-cols-7 gap-1 text-center text-xs font-black mb-1 shrink-0">
        ${dayNames.map((n, i) => `<div class="${i === 0 ? 'text-rose-400' : i === 6 ? 'text-sky-400' : 'widget-muted'}">${n}</div>`).join('')}
      </div>

      <div class="flex-1 grid grid-cols-7 gap-1 min-h-0">
        ${cells.map(day => {
          if (!day) return `<div></div>`;
          const key = `${d.year}-${String(d.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const isToday = today.getFullYear() === d.year && today.getMonth() === d.month && today.getDate() === day;
          const isSelected = selKey === key;
          const hasEvent = Boolean(d.events[key]);
          return `
            <button data-date="${key}" class="relative rounded-xl flex flex-col items-center justify-center font-bold text-sm transition
              ${isToday ? 'bg-amber-500 text-slate-950 font-black' : isSelected ? 'bg-sky-500/35 border border-sky-400' : 'bg-black/20 hover:bg-white/10'}">
              <span>${day}</span>
              ${hasEvent ? `<span class="w-1.5 h-1.5 rounded-full ${isToday ? 'bg-slate-950' : 'bg-amber-400'} mt-0.5"></span>` : ''}
            </button>
          `;
        }).join('')}
      </div>

      <div class="mt-2 pt-2 border-t border-white/10 shrink-0">
        ${selKey ? `
          <div class="flex items-center gap-1.5">
            <span class="text-xs font-black text-amber-300 shrink-0">${selKey.slice(5)}</span>
            <input type="text" class="cal-event-input flex-1 px-2.5 py-1 rounded-lg bg-black/30 border border-white/15 text-xs font-bold" value="${escapeHtml(selEvent)}" placeholder="일정 메모 입력..." />
            <button data-action="save-event" class="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-xs font-black">저장</button>
          </div>
        ` : `<div class="text-xs widget-muted text-center">날짜를 클릭해 학급 일정을 기록하세요.</div>`}
      </div>
    `;

    body.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => {
      const v = b.dataset.nav;
      if (v === 'today') {
        d.year = today.getFullYear();
        d.month = today.getMonth();
      } else {
        d.month += Number(v);
        if (d.month < 0) { d.month = 11; d.year -= 1; }
        if (d.month > 11) { d.month = 0; d.year += 1; }
      }
      saveState();
      renderCalendar(w, body);
    }));

    body.querySelectorAll('[data-date]').forEach(b => b.addEventListener('click', () => {
      d.selectedDate = b.dataset.date;
      renderCalendar(w, body);
    }));

    body.querySelector('[data-action="save-event"]')?.addEventListener('click', () => {
      const val = body.querySelector('.cal-event-input').value.trim();
      if (val) d.events[selKey] = val;
      else delete d.events[selKey];
      saveState();
      renderCalendar(w, body);
    });
  }

  // 5. MEMO & DRAWING
  function syncDrawCanvasSize(w, canvas) {
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const temp = w.data.drawingData;
    canvas.width = rect.width;
    canvas.height = rect.height;
    if (temp) {
      const img = new Image();
      img.onload = () => canvas.getContext('2d').drawImage(img, 0, 0);
      img.src = temp;
    }
  }

  function renderMemo(w, body) {
    const d = w.data;
    body.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-2 shrink-0">
        <div class="flex bg-black/25 p-1 rounded-xl text-xs font-bold">
          <button data-mode="text" class="px-2.5 py-1 rounded-lg ${d.mode === 'text' ? 'bg-rose-500 text-white' : 'widget-muted'}">📝 텍스트 메모</button>
          <button data-mode="draw" class="px-2.5 py-1 rounded-lg ${d.mode === 'draw' ? 'bg-rose-500 text-white' : 'widget-muted'}">🎨 자유 판서</button>
        </div>
        ${d.mode === 'text' ? `
          <div class="edit-only flex items-center gap-1 text-xs font-bold">
            <button data-fs="-4" class="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20">가-</button>
            <button data-fs="4" class="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20">가+</button>
          </div>
        ` : `
          <div class="flex items-center gap-1.5">
            ${['#38bdf8', '#facc15', '#f43f5e', '#4ade80', '#ffffff'].map(c => `
              <button data-pen="${c}" class="w-5 h-5 rounded-full border-2 ${d.penColor === c ? 'border-white scale-110' : 'border-transparent'}" style="background:${c}"></button>
            `).join('')}
            <button data-pen="eraser" class="px-2 py-0.5 rounded-lg bg-white/10 text-xs font-bold ${d.penColor === 'eraser' ? 'ring-2 ring-white' : ''}">지우개</button>
            <button data-action="clear-draw" class="px-2 py-0.5 rounded-lg bg-rose-500/25 text-rose-300 text-xs font-bold">전체지움</button>
          </div>
        `}
      </div>

      ${d.mode === 'text' ? `
        <textarea class="memo-textarea flex-1 w-full p-3 rounded-2xl bg-black/20 border border-white/10 font-bold leading-relaxed focus:outline-none focus:border-rose-400 resize-none custom-scroll" style="font-size:${d.fontSize}px">${escapeHtml(d.text)}</textarea>
      ` : `
        <div class="flex-1 relative rounded-2xl bg-black/30 border border-white/10 overflow-hidden touch-none">
          <canvas class="draw-canvas w-full h-full block cursor-crosshair"></canvas>
        </div>
      `}
    `;

    body.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
      d.mode = b.dataset.mode;
      saveState();
      renderMemo(w, body);
    }));

    if (d.mode === 'text') {
      const ta = body.querySelector('.memo-textarea');
      ta.addEventListener('input', () => {
        d.text = ta.value;
        saveState();
      });
      body.querySelectorAll('[data-fs]').forEach(b => b.addEventListener('click', () => {
        d.fontSize = Math.max(14, Math.min(48, d.fontSize + Number(b.dataset.fs)));
        saveState();
        renderMemo(w, body);
      }));
    } else {
      const canvas = body.querySelector('.draw-canvas');
      requestAnimationFrame(() => syncDrawCanvasSize(w, canvas));

      let drawing = false;
      const ctx = canvas.getContext('2d');

      function getPos(ev) {
        const r = canvas.getBoundingClientRect();
        return { x: ev.clientX - r.left, y: ev.clientY - r.top };
      }

      canvas.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        drawing = true;
        const p = getPos(e);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (d.penColor === 'eraser') {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.lineWidth = 22;
        } else {
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = d.penColor;
          ctx.lineWidth = d.penSize;
        }
      });

      canvas.addEventListener('pointermove', (e) => {
        if (!drawing) return;
        const p = getPos(e);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      });

      const endDraw = () => {
        if (!drawing) return;
        drawing = false;
        d.drawingData = canvas.toDataURL();
        saveState();
      };
      canvas.addEventListener('pointerup', endDraw);
      canvas.addEventListener('pointerleave', endDraw);

      body.querySelectorAll('[data-pen]').forEach(b => b.addEventListener('click', () => {
        d.penColor = b.dataset.pen;
        saveState();
        renderMemo(w, body);
      }));

      body.querySelector('[data-action="clear-draw"]').addEventListener('click', () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        d.drawingData = null;
        saveState();
      });
    }
  }

  // 6. SCHEDULE
  function isCurrentTimeInRange(rangeStr) {
    const m = rangeStr.match(/(\d{1,2}):(\d{2})\s*~\s*(\d{1,2}):(\d{2})/);
    if (!m) return false;
    const now = new Date();
    const cur = now.getHours() * 60 + now.getMinutes();
    return cur >= Number(m[1]) * 60 + Number(m[2]) && cur < Number(m[3]) * 60 + Number(m[4]);
  }

  function renderSchedule(w, body) {
    const d = w.data;

    if (d.editing) {
      body.innerHTML = `
        <div class="flex items-center justify-between mb-2 shrink-0">
          <span class="font-bold text-sm">시간표 편집</span>
          <button data-action="save-sched" class="px-3 py-1 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs">완료</button>
        </div>
        <div class="flex-1 overflow-y-auto custom-scroll space-y-1.5 mb-2">
          ${d.items.map((item, idx) => `
            <div class="flex items-center gap-1.5">
              <input type="text" data-idx="${idx}" data-field="time" class="sched-inp w-28 px-2 py-1.5 rounded-lg bg-black/30 border border-white/15 text-xs font-bold tabular-nums" value="${escapeHtml(item.time)}" placeholder="09:00~09:40" />
              <input type="text" data-idx="${idx}" data-field="title" class="sched-inp flex-1 px-2 py-1.5 rounded-lg bg-black/30 border border-white/15 text-xs font-bold" value="${escapeHtml(item.title)}" placeholder="과목/일정" />
              <button data-del-row="${idx}" class="px-2 py-1 text-rose-400 text-xs font-bold">✕</button>
            </div>
          `).join('')}
        </div>
        <button data-action="add-row" class="w-full py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold">+ 교시/일정 추가</button>
      `;
      body.querySelector('[data-action="add-row"]').addEventListener('click', () => {
        d.items.push({ time: '14:00~14:40', title: '새 일정', done: false });
        renderSchedule(w, body);
      });
      body.querySelectorAll('[data-del-row]').forEach(b => b.addEventListener('click', () => {
        d.items.splice(Number(b.dataset.delRow), 1);
        renderSchedule(w, body);
      }));
      body.querySelector('[data-action="save-sched"]').addEventListener('click', () => {
        body.querySelectorAll('.sched-inp').forEach(inp => {
          d.items[Number(inp.dataset.idx)][inp.dataset.field] = inp.value.trim();
        });
        d.editing = false;
        saveState();
        renderSchedule(w, body);
      });
      return;
    }

    body.innerHTML = `
      <div class="flex items-center justify-between mb-2 shrink-0">
        <span class="text-xs font-bold widget-muted">클릭하여 완료 체크 · 현재 시간 자동 강조</span>
        <button data-action="edit-sched" class="edit-only px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold">✏️ 편집</button>
      </div>
      <div class="flex-1 overflow-y-auto custom-scroll space-y-2 pr-0.5">
        ${d.items.map((item, idx) => {
          const active = isCurrentTimeInRange(item.time);
          return `
            <button data-toggle-done="${idx}" class="w-full text-left flex items-center justify-between px-3.5 py-2.5 rounded-2xl border transition
              ${active ? 'bg-cyan-500/25 border-cyan-400 shadow-md' : 'bg-black/20 border-white/10 hover:bg-white/10'}
              ${item.done ? 'opacity-50 line-through' : ''}">
              <div class="flex items-center gap-2.5 min-w-0">
                ${active ? `<span class="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping shrink-0"></span>` : `<span class="w-2.5 h-2.5 rounded-full ${item.done ? 'bg-emerald-400' : 'bg-white/20'} shrink-0"></span>`}
                <span class="font-black text-base truncate">${escapeHtml(item.title)}</span>
              </div>
              <span class="text-xs font-bold tabular-nums widget-muted ml-2 shrink-0">${escapeHtml(item.time)}</span>
            </button>
          `;
        }).join('')}
      </div>
    `;

    body.querySelector('[data-action="edit-sched"]')?.addEventListener('click', () => {
      d.editing = true;
      renderSchedule(w, body);
    });
    body.querySelectorAll('[data-toggle-done]').forEach(b => b.addEventListener('click', () => {
      const item = d.items[Number(b.dataset.toggleDone)];
      item.done = !item.done;
      saveState();
      renderSchedule(w, body);
    }));
  }

  // --- Presets ---
  function getDefaultPresets() {
    return [
      {
        name: '☀️ 아침 조회',
        widgets: [
          createWidgetData('schedule', { x: 40, y: 80, w: 370, h: 460 }),
          createWidgetData('calendar', { x: 430, y: 80, w: 400, h: 460 }),
          createWidgetData('memo', { x: 850, y: 80, w: 420, h: 460 }),
        ],
      },
      {
        name: '👥 모둠 활동',
        widgets: [
          createWidgetData('timer', { x: 40, y: 80, w: 380, h: 360 }),
          createWidgetData('random', { x: 440, y: 80, w: 460, h: 460, data: { ...createWidgetData('random').data, tab: 'group' } }),
          createWidgetData('memo', { x: 920, y: 80, w: 380, h: 460, data: { ...createWidgetData('memo').data, text: '모둠 토의 주제:\n우리 반 규칙 정하기!' } }),
        ],
      },
      {
        name: '🎯 수업 & 퀴즈',
        widgets: [
          createWidgetData('timer', { x: 40, y: 80, w: 360, h: 350 }),
          createWidgetData('random', { x: 420, y: 80, w: 420, h: 430 }),
          createWidgetData('poll', { x: 860, y: 80, w: 420, h: 430 }),
        ],
      },
    ];
  }

  function loadPresets() {
    try {
      const raw = localStorage.getItem(PRESETS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    const defs = getDefaultPresets();
    localStorage.setItem(PRESETS_KEY, JSON.stringify(defs));
    return defs;
  }

  function savePresets(list) {
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(list));
    } catch (e) {
      showToast('프리셋 저장 공간이 부족합니다.');
    }
  }

  function renderPresetModal() {
    const list = loadPresets();
    const container = document.getElementById('preset-list');
    container.innerHTML = list.map((p, idx) => `
      <div class="flex items-center justify-between p-3 rounded-2xl bg-slate-800/80 border border-white/10">
        <div>
          <div class="font-bold text-sm">${escapeHtml(p.name)}</div>
          <div class="text-xs text-slate-400">위젯 ${p.widgets.length}개</div>
        </div>
        <div class="flex items-center gap-2">
          <button data-load-preset="${idx}" class="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs">불러오기</button>
          <button data-del-preset="${idx}" class="px-2.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 font-bold text-xs">삭제</button>
        </div>
      </div>
    `).join('');

    container.querySelectorAll('[data-load-preset]').forEach(b => b.addEventListener('click', () => {
      const p = list[Number(b.dataset.loadPreset)];
      state.widgets = JSON.parse(JSON.stringify(p.widgets)).map(w => ({ ...w, id: uid() }));
      saveState();
      renderAllWidgets();
      closeModal('modal-presets');
      showToast(`'${p.name}' 구성을 불러왔습니다.`);
    }));

    container.querySelectorAll('[data-del-preset]').forEach(b => b.addEventListener('click', () => {
      list.splice(Number(b.dataset.delPreset), 1);
      savePresets(list);
      renderPresetModal();
    }));
  }

  // --- Modals & Global Events ---
  function openModal(id) {
    const m = document.getElementById(id);
    m.classList.remove('hidden');
    m.classList.add('flex');
  }
  function closeModal(id) {
    const m = document.getElementById(id);
    m.classList.add('hidden');
    m.classList.remove('flex');
  }

  document.querySelectorAll('[data-close-modal]').forEach(b => {
    b.addEventListener('click', () => closeModal(b.dataset.closeModal));
  });
  document.querySelectorAll('[data-add]').forEach(btn => {
    btn.addEventListener('click', () => addWidget(btn.dataset.add));
  });
  document.getElementById('btn-grid-snap').addEventListener('click', () => {
    state.gridSnap = !state.gridSnap;
    applyVisualSettings();
    saveState();
  });
  document.getElementById('btn-focus-toggle').addEventListener('click', () => {
    state.focusMode = !state.focusMode;
    applyVisualSettings();
    saveState();
  });
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key.toLowerCase() === 'l' || (e.key === 'Escape' && state.focusMode)) {
      state.focusMode = !state.focusMode;
      applyVisualSettings();
      saveState();
    }
  });
  document.getElementById('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  });

  // Theme Modal
  document.getElementById('btn-open-theme').addEventListener('click', () => openModal('modal-theme'));
  document.querySelectorAll('[data-card-theme]').forEach(b => b.addEventListener('click', () => {
    state.theme = b.dataset.cardTheme;
    applyVisualSettings();
    saveState();
  }));
  document.querySelectorAll('[data-bg-preset]').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.bgPreset;
    state.bgType = 'preset';
    state.bgValue = key;
    state.theme = BG_PRESETS[key].defaultTheme;
    applyVisualSettings();
    saveState();
  }));
  document.getElementById('btn-apply-bg-url').addEventListener('click', () => {
    const url = document.getElementById('input-bg-url').value.trim();
    if (!url) return;
    state.bgType = 'image';
    state.bgValue = url;
    applyVisualSettings();
    saveState();
    showToast('배경 이미지가 적용되었습니다.');
  });
  document.getElementById('input-bg-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.bgType = 'image';
      state.bgValue = reader.result;
      applyVisualSettings();
      saveState();
      showToast('업로드한 이미지가 배경으로 적용되었습니다.');
    };
    reader.readAsDataURL(file);
  });
  document.getElementById('input-bg-dim').addEventListener('input', (e) => {
    state.bgDim = Number(e.target.value);
    applyVisualSettings();
    saveState();
  });

  // Presets Modal
  document.getElementById('btn-open-presets').addEventListener('click', () => {
    renderPresetModal();
    openModal('modal-presets');
  });
  document.getElementById('btn-save-preset').addEventListener('click', () => {
    const name = document.getElementById('input-preset-name').value.trim() ||
      `내 화면 (${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })})`;
    const list = loadPresets();
    list.unshift({ name, widgets: JSON.parse(JSON.stringify(state.widgets)) });
    savePresets(list);
    document.getElementById('input-preset-name').value = '';
    renderPresetModal();
    showToast(`'${name}' 프리셋이 저장되었습니다.`);
  });
  document.getElementById('btn-clear-canvas').addEventListener('click', () => {
    state.widgets = [];
    saveState();
    renderAllWidgets();
    closeModal('modal-presets');
  });

  // --- Boot ---
  const hadSaved = loadState();
  if (!hadSaved || state.widgets.length === 0) {
    state.widgets = [
      createWidgetData('timer', { x: 36, y: 80, w: 370, h: 350 }),
      createWidgetData('schedule', { x: 426, y: 80, w: 350, h: 420 }),
      createWidgetData('memo', { x: 796, y: 80, w: 420, h: 420 }),
    ];
    saveState();
  }
  applyVisualSettings();
  renderAllWidgets();
})();

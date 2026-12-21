/* أدوات مشتركة: التخزين، المحتوى، التوجيه، النوافذ، الأيقونات */
(function () {
  'use strict';

  const PREFIX = 'qalbi.';
  const Store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(PREFIX + key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; }
      catch (e) { toast('تعذر الحفظ: مساحة التخزين في المتصفح ممتلئة أو غير متاحة'); return false; }
    },
    remove(key) { localStorage.removeItem(PREFIX + key); },
    patientKeys: ['profile', 'inr', 'vitals', 'meds', 'nextInr', 'doses', 'remState', 'notifyOn']
  };

  /* ---------- المحتوى: المنشور + المسودة المحلية من لوحة التثقيف ---------- */
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const Content = {
    published() { return clone(window.DEFAULT_CONTENT); },
    hasDraft() { return !!Store.get('contentDraft', null); },
    get() { return Store.get('contentDraft', null) || window.DEFAULT_CONTENT; },
    saveDraft(c) { c.updatedAt = new Date().toISOString().slice(0, 10); return Store.set('contentDraft', c); },
    discardDraft() { Store.remove('contentDraft'); },
    editable() { return clone(Content.get()); }
  };

  const CONDITION_ORDER = ['cad', 'valve', 'valve_replacement', 'device'];
  const SECTION_LABELS = {
    instructions: 'تعليمات هامة',
    medications: 'الأدوية المستخدمة',
    vitals: 'القراءات الحيوية',
    inr: 'قراءة سيولة الدم INR'
  };
  const isValveReplacement = (c) => c === 'valve_mech' || c === 'valve_bio';

  /* ---------- أدوات ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  // يحوّل النص إلى فقرات وقوائم: الأسطر التي تبدأ بـ - أو • تصبح نقاطًا
  function rich(text) {
    const lines = String(text || '').split(/\r?\n/);
    let html = '', inList = false;
    for (const raw of lines) {
      const line = raw.trim();
      const m = line.match(/^[-•*]\s*(.+)$/);
      if (m) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + esc(m[1]) + '</li>';
      } else {
        if (inList) { html += '</ul>'; inList = false; }
        if (line) html += '<p>' + esc(line) + '</p>';
      }
    }
    if (inList) html += '</ul>';
    return '<div class="rich">' + html + '</div>';
  }

  // يقبل الأرقام العربية والفاصلة العربية
  function toNumber(v) {
    if (v == null) return NaN;
    const s = String(v).trim()
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .replace(/[٫,]/g, '.');
    return s === '' ? NaN : Number(s);
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = (n) => String(n).padStart(2, '0');
  const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

  // التاريخ الميلادي بالعربية مع أرقام لاتينية
  const LOCALE = 'ar-u-ca-gregory-nu-latn';
  const fmtDate = (iso, opts) => new Intl.DateTimeFormat(LOCALE, opts || { day: 'numeric', month: 'long', year: 'numeric' }).format(parseISO(iso));
  const fmtMonth = (iso) => new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' }).format(parseISO(iso));
  const fmtDay = (iso) => new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }).format(parseISO(iso));

  function daysBetween(aISO, bISO) { return Math.round((parseISO(bISO) - parseISO(aISO)) / 86400000); }

  function download(filename, text, type) {
    const blob = new Blob([text], { type: type || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = accept || '';
      input.onchange = () => {
        const f = input.files && input.files[0];
        if (!f) return resolve(null);
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.readAsText(f);
      };
      input.click();
    });
  }

  /* ---------- Toast ---------- */
  let toastTimer;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /* ---------- Sheet (نافذة سفلية) ---------- */
  const Sheet = {
    open(html, onMount) {
      const sheet = document.getElementById('sheet');
      const back = document.getElementById('sheetBackdrop');
      sheet.innerHTML = '<div class="grab"></div>' + html;
      sheet.classList.remove('closing'); back.classList.remove('closing');
      sheet.hidden = false; back.hidden = false;
      document.body.style.overflow = 'hidden';
      back.onclick = Sheet.close;
      sheet.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', Sheet.close));
      if (onMount) onMount(sheet);
      sheet.scrollTop = 0;
    },
    close() {
      const sheet = document.getElementById('sheet');
      const back = document.getElementById('sheetBackdrop');
      if (sheet.hidden) return;
      sheet.classList.add('closing'); back.classList.add('closing');
      setTimeout(() => { sheet.hidden = true; back.hidden = true; sheet.innerHTML = ''; document.body.style.overflow = ''; }, 240);
    },
    isOpen() { return !document.getElementById('sheet').hidden; }
  };

  function confirmSheet(message, okLabel, danger) {
    return new Promise((resolve) => {
      let done = false;
      Sheet.open(
        '<h2>' + esc(message) + '</h2>' +
        '<div class="grid-2"><button class="btn ' + (danger ? 'danger' : '') + '" id="cOk">' + esc(okLabel || 'تأكيد') + '</button>' +
        '<button class="btn ghost" id="cNo">إلغاء</button></div>',
        (s) => {
          s.querySelector('#cOk').onclick = () => { done = true; Sheet.close(); resolve(true); };
          s.querySelector('#cNo').onclick = () => { done = true; Sheet.close(); resolve(false); };
          document.getElementById('sheetBackdrop').onclick = () => { if (!done) { Sheet.close(); resolve(false); } };
        }
      );
    });
  }

  /* ---------- الأيقونات ---------- */
  const I = {
    alert: '<svg viewBox="0 0 24 24"><path d="M12 2l10 18H2L12 2z"/><path d="M12 9v5M12 17.5v.01"/></svg>',
    clipboard: '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/></svg>',
    pill: '<svg viewBox="0 0 24 24"><rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M8.5 8.5l7 7"/></svg>',
    pulse: '<svg viewBox="0 0 24 24"><path d="M2 12h4l2-5 4 10 2-5h8"/></svg>',
    drop: '<svg viewBox="0 0 24 24"><path d="M12 2.5s7 7.3 7 12a7 7 0 0 1-14 0c0-4.7 7-12 7-12z"/><path d="M9 15a3 3 0 0 0 3 3"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    left: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
    up: '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    arrowDown: '<svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg>',
    arrowUp: '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    heart: '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.4C1 8.2 3.1 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.5h2c.7-1.3 2.2-2.5 4.3-2.5 3.6 0 5.7 3.7 4.3 7.1C19.5 16.4 12 21 12 21z"/></svg>',
    download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
    upload: '<svg viewBox="0 0 24 24"><path d="M12 20V9M7 14l5-5 5 5M5 4h14"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    calendar: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    swap: '<svg viewBox="0 0 24 24"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
    logout: '<svg viewBox="0 0 24 24"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg>',
    book: '<svg viewBox="0 0 24 24"><path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/></svg>',
    users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M22 20a7 7 0 0 0-4-6.3"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>'
  };

  /* ---------- التوجيه ---------- */
  const routes = [];
  function route(pattern, handler) { routes.push({ pattern, handler }); }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  function setChrome(opts) {
    const topbar = document.getElementById('topbar');
    const title = document.getElementById('pageTitle');
    const back = document.getElementById('backBtn');
    const inner = !!opts.title;
    topbar.classList.toggle('inner', inner);
    title.hidden = !inner; title.textContent = opts.title || '';
    back.hidden = !opts.back;
    back.onclick = () => go(opts.back);
    document.getElementById('settingsBtn').hidden = !!opts.hideSettings;
    document.getElementById('sosBtn').hidden = !!opts.hideSos;
    document.body.classList.toggle('has-fab', !!opts.fab);
    document.getElementById('draftBanner').hidden = !Content.hasDraft();
    const c = Content.get();
    document.getElementById('brandName').textContent = c.settings.appName;
    document.title = (opts.title ? opts.title + ' · ' : '') + c.settings.appName;
  }

  function render() {
    Sheet.close();
    const path = (location.hash || '#/').slice(1) || '/';
    const app = document.getElementById('app');
    for (const r of routes) {
      const m = path.match(r.pattern);
      if (m) {
        const run = () => {
          app.innerHTML = '';
          window.scrollTo(0, 0);
          r.handler(app, m);
          const first = app.firstElementChild;
          if (first) first.classList.add('view');
        };
        run();
        return;
      }
    }
    go('#/');
  }

  window.addEventListener('hashchange', render);
  window.addEventListener('scroll', () => {
    document.getElementById('topbar').classList.toggle('scrolled', window.scrollY > 4);
  }, { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && Sheet.isOpen()) Sheet.close(); });

  // بطاقات متحركة: تموّج + حركة قبل الانتقال
  function animateCardNav(card, href) {
    const rect = card.getBoundingClientRect();
    const r = document.createElement('span');
    r.className = 'ripple';
    r.style.left = (card._x != null ? card._x - rect.left : rect.width / 2) + 'px';
    r.style.top = (card._y != null ? card._y - rect.top : rect.height / 2) + 'px';
    card.appendChild(r);
    card.classList.add('pop');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => go(href), reduce ? 0 : 340);
  }
  document.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.card[data-href]');
    if (card) { card._x = e.clientX; card._y = e.clientY; }
  });
  document.addEventListener('click', (e) => {
    const card = e.target.closest('.card[data-href]');
    if (!card) return;
    e.preventDefault();
    animateCardNav(card, card.dataset.href);
  });

  window.Q = {
    Store, Content, CONDITION_ORDER, SECTION_LABELS, isValveReplacement,
    esc, rich, toNumber, uid, todayISO, parseISO, fmtDate, fmtMonth, fmtDay, daysBetween,
    download, pickFile, toast, Sheet, confirmSheet, I, route, go, render, setChrome
  };
})();

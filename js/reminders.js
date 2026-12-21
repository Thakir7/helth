/* تذكير مواعيد الأدوية:
 * 1) جرعات اليوم مع "تم الأخذ" ونسبة الالتزام
 * 2) إشعار عند حلول موعد الجرعة (أثناء فتح الموقع أو بقائه في الخلفية)
 * 3) تصدير التذكيرات إلى تقويم الجوال (تعمل حتى لو كان الموقع مغلقًا)
 */
(function () {
  'use strict';
  const { Store, esc, todayISO, parseISO, toast, Sheet, I } = window.Q;
  const pad = (n) => String(n).padStart(2, '0');
  const SNOOZE_MIN = 10;
  const WINDOW_MIN = 120; // لا نذكّر بجرعة فات موعدها بأكثر من ساعتين

  /* ---------- البيانات ---------- */
  function meds() {
    return Store.get('meds', []).map((m) => {
      // ترحيل الأدوية القديمة التي كان وقتها نصًا حرًا
      if (!m.times) { m.times = []; if (m.time && !m.note) m.note = m.time; delete m.time; }
      return m;
    });
  }
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const fmtTime = (t) => new Intl.DateTimeFormat('ar-u-nu-latn', { hour: 'numeric', minute: '2-digit', hour12: true })
    .format(new Date(2000, 0, 1, ...t.split(':').map(Number)));
  const doseKey = (id, t) => id + '@' + t;
  // التاريخ والدقيقة المحليان لوقت إضافة الدواء
  const localDay = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  function takenMap(date) { return (Store.get('doses', {})[date]) || {}; }
  function setTaken(date, key, on) {
    const all = Store.get('doses', {});
    const day = all[date] || (all[date] = {});
    if (on) day[key] = new Date().toISOString(); else delete day[key];
    // الاحتفاظ بآخر 90 يومًا فقط
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 90);
    const cut = cutoff.toISOString().slice(0, 10);
    Object.keys(all).forEach((d) => { if (d < cut) delete all[d]; });
    Store.set('doses', all);
  }

  function dosesFor(date) {
    const taken = takenMap(date);
    const isToday = date === todayISO(), now = nowMin();
    const out = [];
    meds().forEach((m) => {
      if (m.paused) return;
      const created = m.createdAt ? new Date(m.createdAt) : null;
      const cDay = created ? localDay(created) : '';
      if (cDay > date) return;
      m.times.forEach((t) => {
        const key = doseKey(m.id, t), min = toMin(t);
        // جرعات يوم الإضافة التي سبق وقتها إضافة الدواء لا تُحسب
        if (cDay === date && min < created.getHours() * 60 + created.getMinutes() - 5 && !taken[key]) return;
        const done = !!taken[key];
        let status = 'upcoming';
        if (done) status = 'taken';
        else if (!isToday || now >= min + 60) status = 'late';
        else if (now >= min) status = 'due';
        out.push({ key, med: m, time: t, min, status, takenAt: taken[key] });
      });
    });
    return out.sort((a, b) => a.min - b.min);
  }

  function adherence(days) {
    let scheduled = 0, taken = 0;
    const now = nowMin();
    for (let i = 0; i < days; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const iso = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      dosesFor(iso).forEach((x) => {
        if (i === 0 && x.min > now && x.status !== 'taken') return; // جرعات لم يحن وقتها بعد
        scheduled++; if (x.status === 'taken') taken++;
      });
    }
    return scheduled ? Math.round(taken * 100 / scheduled) : null;
  }

  /* ---------- لوحة "جرعات اليوم" ---------- */
  const STATUS = {
    taken: { label: 'تم الأخذ', cls: 'normal' },
    due: { label: 'حان الموعد', cls: 'high' },
    late: { label: 'لم تُؤخذ', cls: 'low' },
    upcoming: { label: 'قادمة', cls: 'none' }
  };

  function renderToday(el, opts) {
    opts = opts || {};
    const list = dosesFor(todayISO());
    if (!list.length) {
      el.innerHTML = opts.compact ? '' : '';
      return;
    }
    const done = list.filter((x) => x.status === 'taken').length;
    const pct = Math.round(done * 100 / list.length);
    el.innerHTML = `
      <section class="doses">
        <div class="doses-head">
          <div><b>جرعات اليوم</b><div class="small muted">${done} من ${list.length} ${done === list.length ? '— أحسنت! 👏' : ''}</div></div>
          <div class="ring" style="--p:${pct}"><span>${pct}%</span></div>
        </div>
        <div class="dose-list">${list.map((x) => `
          <button class="dose status-${STATUS[x.status].cls} ${x.status}" data-key="${esc(x.key)}" aria-pressed="${x.status === 'taken'}">
            <span class="dose-time">${fmtTime(x.time)}</span>
            <span class="dose-name"><b>${esc(x.med.name)}</b><small>${esc([x.med.dose, x.med.note].filter(Boolean).join(' · '))}</small></span>
            <span class="dose-state"><span class="badge">${STATUS[x.status].label}</span><span class="tick">${I.check}</span></span>
          </button>`).join('')}
        </div>
      </section>`;
    el.querySelectorAll('.dose').forEach((b) => b.onclick = () => {
      const on = b.getAttribute('aria-pressed') !== 'true';
      setTaken(todayISO(), b.dataset.key, on);
      if (on && navigator.vibrate) navigator.vibrate(30);
      toast(on ? 'تم تسجيل أخذ الجرعة' : 'تم إلغاء التسجيل');
      renderToday(el, opts);
      if (opts.onChange) opts.onChange();
    });
  }

  /* ---------- الإشعارات ---------- */
  const canNotify = () => 'Notification' in window;
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function notifyState() {
    if (!canNotify()) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
    if (!Store.get('notifyOn', false)) return 'off';
    return Notification.permission === 'granted' ? 'on' : Notification.permission === 'denied' ? 'denied' : 'off';
  }

  async function enableNotifications() {
    if (!canNotify()) return notifyState();
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    Store.set('notifyOn', perm === 'granted');
    if (perm === 'granted') showNotification('تم تفعيل تذكير الأدوية', 'سننبهك عند موعد كل جرعة.', 'qalbi-test');
    return notifyState();
  }
  function disableNotifications() { Store.set('notifyOn', false); }

  async function showNotification(title, body, tag) {
    const opts = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'ar', dir: 'rtl', renotify: true, data: { url: './#/' } };
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) return reg.showNotification(title, opts);
      }
      new Notification(title, opts);
    } catch (e) { /* بعض المتصفحات لا تسمح بالإشعار خارج Service Worker */ }
  }

  /* ---------- محرك التذكير ---------- */
  function remState() {
    const s = Store.get('remState', null);
    return s && s.date === todayISO() ? s : { date: todayISO(), next: {} };
  }

  function tick() {
    const s = remState(), now = nowMin(), ms = Date.now();
    const due = dosesFor(todayISO()).filter((x) =>
      (x.status === 'due' || x.status === 'late') && now - x.min <= WINDOW_MIN &&
      !(s.next[x.key] && s.next[x.key] > ms));
    if (!due.length) return;
    due.forEach((x) => { s.next[x.key] = Number.MAX_SAFE_INTEGER; });
    Store.set('remState', s);

    const title = 'حان موعد دوائك 💊';
    const body = due.map((x) => x.med.name + (x.med.dose ? ' (' + x.med.dose + ')' : '')).join('، ');
    if (notifyState() === 'on' && document.visibilityState !== 'visible') showNotification(title, body, 'qalbi-dose');
    if (document.visibilityState === 'visible') inAppAlert(due);
    else if (notifyState() === 'on') return;
    else Store.set('pendingAlert', due.map((x) => x.key)); // نعرضه عند العودة للموقع
  }

  function inAppAlert(due) {
    if (Sheet.isOpen()) { toast('حان موعد دوائك: ' + due.map((x) => x.med.name).join('، ')); return; }
    if (navigator.vibrate) navigator.vibrate([120, 80, 120]);
    Sheet.open(`
      <div class="center"><div class="logo-big" style="width:64px;height:64px;border-radius:20px;margin:0 auto 10px;background:var(--info)">${I.pill}</div></div>
      <h2 class="center">حان موعد دوائك</h2>
      <div class="entries">${due.map((x) => `<div class="entry"><span class="v" style="min-width:auto">${fmtTime(x.time)}</span>
        <div style="flex:1"><b>${esc(x.med.name)}</b><div class="d">${esc([x.med.dose, x.med.note].filter(Boolean).join(' · '))}</div></div></div>`).join('')}</div>
      <div class="spacer"></div>
      <button class="btn block" id="rTaken">${I.check} أخذت الدواء</button>
      <div class="spacer"></div>
      <div class="grid-2"><button class="btn ghost" id="rSnooze">ذكّرني بعد ${SNOOZE_MIN} دقائق</button><button class="btn ghost" data-close>إغلاق</button></div>`, (sh) => {
      sh.querySelector('#rTaken').onclick = () => {
        due.forEach((x) => setTaken(todayISO(), x.key, true));
        Sheet.close(); toast('أحسنت! تم تسجيل الجرعة'); setTimeout(() => Q.render(), 260);
      };
      sh.querySelector('#rSnooze').onclick = () => {
        const s = remState();
        due.forEach((x) => { s.next[x.key] = Date.now() + SNOOZE_MIN * 60000; });
        Store.set('remState', s); Sheet.close(); toast('سنذكّرك بعد ' + SNOOZE_MIN + ' دقائق');
      };
    });
  }

  function onVisible() {
    if (document.visibilityState !== 'visible') return;
    const pending = Store.get('pendingAlert', null);
    if (pending) {
      Store.remove('pendingAlert');
      const due = dosesFor(todayISO()).filter((x) => pending.includes(x.key) && x.status !== 'taken');
      if (due.length) setTimeout(() => inAppAlert(due), 400);
    }
    tick();
  }

  /* ---------- تصدير إلى التقويم (ics) ---------- */
  function icsEscape(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function fold(line) {
    // سطر ics لا يتجاوز 75 بايت
    const enc = new TextEncoder(); const out = []; let cur = '';
    for (const ch of line) {
      if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
      cur += ch;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const ymd = (iso) => iso.replace(/-/g, '');

  function buildICS() {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Qalbi//Heart Care//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:قلبي - مواعيد الأدوية'];
    const today = ymd(todayISO());
    let count = 0;
    meds().filter((m) => !m.paused).forEach((m) => m.times.forEach((t) => {
      count++;
      const title = '💊 ' + m.name + (m.dose ? ' ' + m.dose : '');
      L.push('BEGIN:VEVENT', 'UID:qalbi-' + m.id + '-' + t.replace(':', '') + '@qalbi', 'DTSTAMP:' + stamp(),
        'DTSTART:' + today + 'T' + t.replace(':', '') + '00', 'DURATION:PT10M', 'RRULE:FREQ=DAILY',
        'SUMMARY:' + icsEscape(title), 'DESCRIPTION:' + icsEscape('موعد الدواء' + (m.note ? ' — ' + m.note : '') + '\nسجّل أخذ الجرعة في موقع قلبي.'),
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', 'DESCRIPTION:' + icsEscape(title), 'END:VALARM', 'END:VEVENT');
    }));
    const next = Store.get('nextInr', '');
    if (next && next >= todayISO()) {
      count++;
      const nd = parseISO(next); nd.setDate(nd.getDate() + 1);
      const end = nd.getFullYear() + pad(nd.getMonth() + 1) + pad(nd.getDate());
      L.push('BEGIN:VEVENT', 'UID:qalbi-inr-' + ymd(next) + '@qalbi', 'DTSTAMP:' + stamp(),
        'DTSTART;VALUE=DATE:' + ymd(next), 'DTEND;VALUE=DATE:' + end, 'SUMMARY:' + icsEscape('🩸 موعد تحليل السيولة INR'),
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15H', 'DESCRIPTION:' + icsEscape('غدًا موعد تحليل السيولة'), 'END:VALARM', 'END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return count ? L.map(fold).join('\r\n') + '\r\n' : null;
  }

  function exportCalendar() {
    const ics = buildICS();
    if (!ics) { toast('أضف أوقات الجرعات لأدويتك أولًا'); return; }
    if (isIOS()) {
      // في آيفون يفتح Safari ملف التقويم مباشرة ويعرض "إضافة الكل"
      location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
    } else {
      Q.download('qalbi-reminders.ics', ics, 'text/calendar');
    }
    setTimeout(() => Sheet.open(`
      <h2>إضافة التذكيرات للتقويم</h2>
      <div class="panel small">
        <b>آيفون:</b> اضغط "إضافة الكل" ثم "تم".<br>
        <b>أندرويد:</b> افتح الملف المنزّل <b>qalbi-reminders.ics</b> من الإشعارات أو مجلد التنزيلات، واختر تطبيق التقويم ثم "حفظ" أو "استيراد".
      </div>
      <div class="note" style="margin-top:12px">عند تغيير أوقات الأدوية احذف التذكيرات القديمة من التقويم ثم صدّرها مرة أخرى.</div>
      <div class="spacer"></div><button class="btn block ghost" data-close>حسنًا</button>`), 600);
  }

  /* ---------- لوحة إعدادات التذكير ---------- */
  function renderReminderPanel(el) {
    const st = notifyState();
    const pct = adherence(7);
    const label = {
      on: 'مفعّلة', off: 'غير مفعّلة', denied: 'محظورة من إعدادات المتصفح',
      'ios-install': 'تتطلب إضافة الموقع للشاشة الرئيسية', unsupported: 'غير مدعومة في هذا المتصفح'
    }[st];
    el.innerHTML = `
      ${pct != null ? `<div class="panel row"><div class="ring" style="--p:${pct}"><span>${pct}%</span></div>
        <div class="grow"><b>التزامك خلال 7 أيام</b><div class="small muted">${pct >= 90 ? 'التزام ممتاز، استمر!' : pct >= 70 ? 'جيد، حاول ألا تفوّت أي جرعة.' : 'حاول الالتزام بالمواعيد، فعّل التذكير ليساعدك.'}</div></div></div><div class="spacer"></div>` : ''}
      <div class="list">
        <button class="list-item" id="remNotify"><span class="li-ic">${I.bell}</span>
          <span class="grow">إشعارات الجرعات<small>${label}</small></span>
          <span class="switch ${st === 'on' ? 'on' : ''}" aria-hidden="true"></span></button>
        <button class="list-item" id="remCal"><span class="li-ic">${I.calendar}</span>
          <span class="grow">إضافة التذكيرات لتقويم الجوال<small>الأضمن: تنبيه حتى لو كان الموقع مغلقًا</small></span>${I.left}</button>
      </div>
      <p class="small muted" style="margin:8px 4px 0">${st === 'ios-install'
        ? 'في آيفون: أضف الموقع للشاشة الرئيسية (زر المشاركة ← إضافة إلى الشاشة الرئيسية) ثم افتحه من الأيقونة لتفعيل الإشعارات.'
        : 'إشعارات الموقع تصل عندما يكون الموقع مفتوحًا أو في الخلفية. لضمان التنبيه دائمًا أضف التذكيرات للتقويم.'}</p>`;
    el.querySelector('#remCal').onclick = exportCalendar;
    el.querySelector('#remNotify').onclick = async () => {
      if (st === 'on') { disableNotifications(); toast('تم إيقاف الإشعارات'); }
      else if (st === 'off') {
        const r = await enableNotifications();
        toast(r === 'on' ? 'تم تفعيل الإشعارات' : r === 'denied' ? 'تم رفض الإذن. فعّله من إعدادات المتصفح' : 'لم يتم التفعيل');
      } else if (st === 'denied') toast('اسمح بالإشعارات من إعدادات المتصفح لهذا الموقع');
      else if (st === 'ios-install') toast('أضف الموقع للشاشة الرئيسية أولًا');
      else toast('هذا المتصفح لا يدعم الإشعارات، استخدم إضافة التذكيرات للتقويم');
      renderReminderPanel(el);
    };
  }

  /* ---------- التشغيل ---------- */
  document.addEventListener('visibilitychange', onVisible);
  setInterval(tick, 30000);
  setTimeout(onVisible, 1200);

  window.QRem = { meds, fmtTime, dosesFor, renderToday, renderReminderPanel, exportCalendar, tick, adherence };
})();

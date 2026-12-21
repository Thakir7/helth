/* واجهة المريض */
(function () {
  'use strict';
  const { Store, Content, SECTION_LABELS, isValveReplacement, esc, rich, toNumber, uid, todayISO,
    fmtDate, fmtMonth, fmtDay, daysBetween, toast, Sheet, confirmSheet, I, route, go, setChrome } = window.Q;

  const profile = () => Store.get('profile', null);
  const cond = () => { const p = profile(); return p && Content.get().conditions[p.condition]; };
  const f1 = (v) => Number(v).toFixed(1);
  const sortDesc = (a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt);

  /* ===================== الأسئلة الأولى ===================== */
  function onboarding(app, isEdit) {
    const c = Content.get();
    const p = profile() || {};
    const current = p.condition || '';
    const mainVal = isValveReplacement(current) ? 'valve_replacement' : current;
    setChrome(isEdit ? { title: 'تعديل الحالة الصحية', back: '#/settings', hideSettings: true } : { hideSettings: true, hideSos: true });

    app.innerHTML = `
      <div class="onboard">
        ${isEdit ? '' : `<div class="logo-big">${I.heart}</div>
        <h2>أهلًا بك في ${esc(c.settings.appName)}</h2>
        <p class="lead">${esc(c.settings.tagline)}<br>أجب عن الأسئلة التالية لنعرض لك ما يناسب حالتك.</p>`}
        <form id="obForm" class="panel" novalidate>
          <label class="field">
            <span class="q-label">١. ما نوع المشكلة الصحية لديك؟</span>
            <select class="input" id="obMain" required>
              <option value="" disabled ${mainVal ? '' : 'selected'}>اختر من القائمة</option>
              <option value="cad" ${mainVal === 'cad' ? 'selected' : ''}>${esc(c.conditions.cad.label)}</option>
              <option value="valve" ${mainVal === 'valve' ? 'selected' : ''}>${esc(c.conditions.valve.label)}</option>
              <option value="valve_replacement" ${mainVal === 'valve_replacement' ? 'selected' : ''}>عملية استبدال صمام</option>
              <option value="device" ${mainVal === 'device' ? 'selected' : ''}>${esc(c.conditions.device.label)}</option>
            </select>
          </label>
          <label class="field" id="obSubWrap" ${mainVal === 'valve_replacement' ? '' : 'hidden'}>
            <span class="q-label">٢. ما نوع الصمام؟</span>
            <select class="input" id="obSub">
              <option value="" disabled ${isValveReplacement(current) ? '' : 'selected'}>اختر نوع الصمام</option>
              <option value="valve_mech" ${current === 'valve_mech' ? 'selected' : ''}>معدني</option>
              <option value="valve_bio" ${current === 'valve_bio' ? 'selected' : ''}>حيواني (نسيجي)</option>
            </select>
          </label>
          <label class="field">
            <span>الاسم (اختياري)</span>
            <input class="input" id="obName" autocomplete="given-name" maxlength="40" value="${esc(p.name || '')}" placeholder="كيف نناديك؟">
          </label>
          ${isEdit ? '' : `<label class="check"><input type="checkbox" id="obAgree"><span>${esc(c.settings.disclaimer)}</span></label><div class="spacer"></div>`}
          <button class="btn block" type="submit">${isEdit ? 'حفظ' : 'ابدأ'}</button>
        </form>
        <p class="center small muted" style="margin-top:14px">بياناتك تُحفظ على جهازك فقط ولا تُرسل لأي جهة.</p>
      </div>`;

    const main = app.querySelector('#obMain');
    const subWrap = app.querySelector('#obSubWrap');
    main.addEventListener('change', () => {
      subWrap.hidden = main.value !== 'valve_replacement';
      if (!subWrap.hidden) { subWrap.classList.remove('reveal'); void subWrap.offsetWidth; subWrap.classList.add('reveal'); }
    });
    app.querySelector('#obForm').addEventListener('submit', (e) => {
      e.preventDefault();
      let condition = main.value;
      if (!condition) return toast('اختر نوع المشكلة الصحية');
      if (condition === 'valve_replacement') {
        condition = app.querySelector('#obSub').value;
        if (!condition) return toast('اختر نوع الصمام: معدني أو حيواني');
      }
      const agree = app.querySelector('#obAgree');
      if (agree && !agree.checked) return toast('يرجى الموافقة على التنبيه أولًا');
      Store.set('profile', Object.assign({}, p, {
        name: app.querySelector('#obName').value.trim(),
        condition,
        createdAt: p.createdAt || new Date().toISOString()
      }));
      toast(isEdit ? 'تم تحديث حالتك' : 'تم الحفظ، نتمنى لك دوام الصحة');
      go('#/');
    });
  }

  /* ===================== الرئيسية ===================== */
  function home(app) {
    const p = profile();
    if (!p || !Content.get().conditions[p.condition]) return onboarding(app, false);
    const c = cond();
    setChrome({});

    const hour = new Date().getHours();
    const greet = hour < 12 ? 'صباح الخير' : 'مساء الخير';
    const isValve = isValveReplacement(p.condition);

    let inrSub = 'سجّل قراءاتك وتابعها';
    if (isValve) {
      const last = Store.get('inr', []).slice().sort(sortDesc)[0];
      if (last) inrSub = 'آخر قراءة: ' + f1(last.value) + ' — ' + statusLabel(inrStatus(last.value, c.inr));
    }
    const next = Store.get('nextInr', '');
    let nextHtml = '';
    if (isValve && next) {
      const d = daysBetween(todayISO(), next);
      const when = d === 0 ? 'اليوم' : d === 1 ? 'غدًا' : d > 1 ? 'بعد ' + d + ' أيام' : 'فات موعده';
      nextHtml = `<span class="chip">${I.calendar} تحليل السيولة القادم: ${when}</span>`;
    }

    const cards = [
      { key: 'instructions', href: '#/s/instructions', icon: I.clipboard, tone: 't-red', sub: (c.sections.instructions || []).length + ' تعليمات' },
      { key: 'medications', href: '#/s/medications', icon: I.pill, tone: 't-blue', sub: (() => { const t = window.QRem.dosesFor(todayISO()); return t.length ? 'جرعات اليوم: ' + t.filter((x) => x.status === 'taken').length + ' من ' + t.length : 'معلومات وتذكير بالمواعيد'; })() },
      { key: 'vitals', href: '#/s/vitals', icon: I.pulse, tone: 't-green', sub: 'الضغط والنبض والوزن' }
    ];
    if (isValve) cards.push({ key: 'inr', href: '#/inr', icon: I.drop, tone: 't-amber', sub: inrSub });

    app.innerHTML = `
      <div>
        <section class="hero">
          <div class="hero-pulse" aria-hidden="true"><svg viewBox="0 0 200 60"><path d="M0 30h50l10-20 15 40 12-30 8 10h105"/></svg></div>
          <h2>${greet}${p.name ? '، ' + esc(p.name) : ''}</h2>
          <p>${esc(c.short || c.label)}</p>
          ${nextHtml || `<span class="chip">${I.heart} ${esc(Content.get().settings.tagline)}</span>`}
        </section>
        <div id="todayDoses"></div>
        <div class="cards">
          ${cards.map((k, i) => `
            <a class="card ${k.tone} ${cards.length === 3 && i === 2 ? 'wide' : ''}" href="${k.href}" data-href="${k.href}" style="--i:${i}">
              <span class="card-icon">${k.icon}</span>
              <span class="arrow">${I.left}</span>
              <span><h3>${SECTION_LABELS[k.key]}</h3><p>${esc(k.sub)}</p></span>
            </a>`).join('')}
        </div>
        <p class="center small muted" style="margin-top:22px">${esc(Content.get().settings.disclaimer)}</p>
      </div>`;
    window.QRem.renderToday(app.querySelector('#todayDoses'));
  }

  /* ===================== صفحات الأقسام ===================== */
  function infoList(items) {
    if (!items || !items.length) return `<div class="empty panel">${I.book}لا توجد معلومات مضافة بعد في هذا القسم.</div>`;
    return `<div class="info-list">${items.map((it, i) => `
      <details class="info" style="--i:${i}" ${i === 0 ? 'open' : ''}>
        <summary><span class="num">${i + 1}</span><span>${esc(it.title)}</span><span class="chev">${I.chev}</span></summary>
        <div class="body">${rich(it.body)}</div>
      </details>`).join('')}</div>`;
  }

  function section(app, m) {
    const key = m[1];
    const p = profile();
    if (!p) return go('#/');
    const c = cond();
    const isMeds = key === 'medications', isVitals = key === 'vitals';
    setChrome({ title: SECTION_LABELS[key], back: '#/', fab: isMeds || isVitals });

    app.innerHTML = `<div>
      ${isVitals ? '<h2 class="h">تعليمات الفريق الطبي</h2>' : '<div class="spacer"></div>'}
      ${isVitals ? infoList(c.sections[key]) : ''}
      ${isMeds ? '<div id="todayDoses" style="margin-top:6px"></div><h2 class="h">قائمة أدويتي</h2><div id="myList"></div><h2 class="h">التذكير بالمواعيد</h2><div id="remPanel"></div>' : ''}
      ${isVitals ? '<h2 class="h">سجل قراءاتي</h2><div id="myList"></div>' : ''}
      ${!isVitals ? (isMeds ? '<h2 class="h">تعليمات الفريق الطبي</h2>' : '') + infoList(c.sections[key]) : ''}
    </div>
    ${isMeds ? `<button class="btn fab" id="addBtn">${I.plus} إضافة دواء</button>` : ''}
    ${isVitals ? `<button class="btn fab" id="addBtn">${I.plus} إضافة قراءة</button>` : ''}`;

    if (isMeds) { renderMedsPage(); app.querySelector('#addBtn').onclick = () => medSheet(); }
    if (isVitals) { renderVitals(); app.querySelector('#addBtn').onclick = vitalSheet; }
  }

  /* ---------- أدويتي ---------- */
  function renderMedsPage() {
    const R = window.QRem;
    R.renderToday(document.getElementById('todayDoses'), { onChange: () => R.renderReminderPanel(document.getElementById('remPanel')) });
    renderMeds();
    R.renderReminderPanel(document.getElementById('remPanel'));
  }

  function renderMeds() {
    const el = document.getElementById('myList');
    const meds = window.QRem.meds();
    if (!meds.length) { el.innerHTML = `<div class="empty panel">${I.pill}أضف أدويتك وأوقاتها ليذكّرك الموقع بمواعيد الجرعات.</div>`; return; }
    el.innerHTML = `<div class="entries">${meds.map((md) => `
      <div class="entry" ${md.paused ? 'style="opacity:.55"' : ''}>
        <span class="card-icon" style="width:40px;height:40px;border-radius:12px;background:var(--info-soft);color:var(--info)">${I.pill}</span>
        <div class="grow" style="flex:1;min-width:0">
          <b>${esc(md.name)}</b>${md.paused ? ' <span class="badge">متوقف</span>' : ''}
          <div class="d">${esc([md.dose, md.note].filter(Boolean).join(' · '))}</div>
          ${md.times.length ? `<div class="time-chips">${md.times.map((t) => `<span class="chip">${I.bell} ${window.QRem.fmtTime(t)}</span>`).join('')}</div>` : '<div class="d" style="color:var(--warn)">لم تُحدد أوقات للتذكير</div>'}
        </div>
        <button class="icon-btn del" data-edit="${md.id}" aria-label="تعديل">${I.edit}</button>
        <button class="icon-btn del" data-del="${md.id}" aria-label="حذف">${I.trash}</button>
      </div>`).join('')}</div>`;
    el.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => medSheet(meds.find((x) => x.id === b.dataset.edit)));
    el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      if (!(await confirmSheet('حذف هذا الدواء من قائمتك؟', 'حذف', true))) return;
      Store.set('meds', window.QRem.meds().filter((x) => x.id !== b.dataset.del));
      renderMedsPage();
    });
  }

  const PRESETS = { 1: ['08:00'], 2: ['08:00', '20:00'], 3: ['08:00', '14:00', '20:00'], 4: ['06:00', '12:00', '18:00', '22:00'] };

  function medSheet(md) {
    md = md || {};
    let times = (md.times && md.times.length ? md.times : (md.id ? [] : ['08:00'])).slice();
    Sheet.open(`
      <h2>${md.id ? 'تعديل دواء' : 'إضافة دواء'}</h2>
      <form id="mf" novalidate>
        <label class="field"><span>اسم الدواء</span><input class="input" id="mName" maxlength="60" value="${esc(md.name || '')}" placeholder="مثال: وارفارين"></label>
        <div class="grid-2">
          <label class="field"><span>الجرعة</span><input class="input" id="mDose" maxlength="40" value="${esc(md.dose || '')}" placeholder="5 ملغ"></label>
          <label class="field"><span>ملاحظة</span><input class="input" id="mNote" maxlength="40" value="${esc(md.note || '')}" placeholder="بعد الأكل"></label>
        </div>
        <div class="field"><span>كم مرة في اليوم؟</span>
          <div class="seg" id="mFreq">${[1, 2, 3, 4].map((n) => `<button type="button" data-n="${n}">${['مرة', 'مرتين', '3 مرات', '4 مرات'][n - 1]}</button>`).join('')}</div>
        </div>
        <div class="field"><span>أوقات التذكير</span>
          <div id="mTimes" class="stack"></div>
          <button type="button" class="btn sm soft" id="mAddTime" style="margin-top:10px">${I.plus} إضافة وقت</button>
        </div>
        ${md.id ? `<label class="check"><input type="checkbox" id="mPaused" ${md.paused ? 'checked' : ''}><span>إيقاف هذا الدواء مؤقتًا (بدون تذكير)</span></label><div class="spacer"></div>` : ''}
        <button class="btn block" type="submit">حفظ</button>
      </form>`, (s) => {
      const box = s.querySelector('#mTimes');
      const sync = () => { times = [...box.querySelectorAll('input')].map((i) => i.value); };
      const draw = () => {
        box.innerHTML = times.map((t, i) => `<div class="row"><input class="input grow" type="time" value="${esc(t)}" data-i="${i}">
          <button type="button" class="icon-btn" data-rm="${i}" aria-label="حذف الوقت">${I.trash}</button></div>`).join('') ||
          '<div class="small muted">بدون أوقات = بدون تذكير</div>';
        box.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { sync(); times.splice(+b.dataset.rm, 1); draw(); });
        s.querySelectorAll('#mFreq button').forEach((b) => b.classList.toggle('on', +b.dataset.n === times.length));
      };
      draw();
      s.querySelectorAll('#mFreq button').forEach((b) => b.onclick = () => { times = PRESETS[b.dataset.n].slice(); draw(); });
      s.querySelector('#mAddTime').onclick = () => { sync(); times.push('12:00'); draw(); };
      if (!md.id) s.querySelector('#mName').focus();
      s.querySelector('#mf').onsubmit = (e) => {
        e.preventDefault();
        sync();
        const name = s.querySelector('#mName').value.trim();
        if (!name) return toast('اكتب اسم الدواء');
        const clean = [...new Set(times.filter((t) => /^\d{2}:\d{2}$/.test(t)))].sort();
        const list = window.QRem.meds();
        const item = Object.assign({}, md, {
          id: md.id || uid(), name, dose: s.querySelector('#mDose').value.trim(), note: s.querySelector('#mNote').value.trim(),
          times: clean, paused: !!(s.querySelector('#mPaused') && s.querySelector('#mPaused').checked),
          createdAt: md.createdAt || new Date().toISOString()
        });
        const i = list.findIndex((x) => x.id === item.id);
        if (i >= 0) list[i] = item; else list.push(item);
        Store.set('meds', list);
        Sheet.close(); renderMedsPage(); toast('تم الحفظ');
      };
    });
  }

  /* ---------- القراءات الحيوية ---------- */
  function vitalFlags(v) {
    const out = [];
    if (v.sys && v.dia) {
      if (v.sys >= 180 || v.dia >= 120) out.push({ s: 'critical', t: 'ضغط الدم مرتفع جدًا. أعد القياس بعد 5 دقائق من الراحة، وإذا بقي مرتفعًا أو صاحبه ألم صدر أو صداع شديد أو ضعف، اتصل بالإسعاف.' });
      else if (v.sys >= 140 || v.dia >= 90) out.push({ s: 'high', t: 'ضغط الدم أعلى من المعدل. التزم بأدويتك وقلّل الملح، وأبلغ طبيبك إذا تكرر الارتفاع.' });
      else if (v.sys < 90) out.push({ s: 'low', t: 'ضغط الدم منخفض. اجلس أو استلقِ، واشرب الماء، وأبلغ طبيبك إذا صاحبه دوخة أو إغماء.' });
      else out.push({ s: 'normal', t: 'ضغط الدم ضمن المعدل الجيد. استمر!' });
    }
    if (v.pulse) {
      if (v.pulse < 50) out.push({ s: 'low', t: 'النبض منخفض (أقل من 50). أبلغ طبيبك، خاصة إذا شعرت بدوخة أو تعب.' });
      else if (v.pulse > 120) out.push({ s: 'high', t: 'النبض سريع (أكثر من 120) أثناء الراحة. تواصل مع طبيبك، وإذا صاحبه ألم صدر أو ضيق نفس اتصل بالإسعاف.' });
    }
    if (v.weight) {
      const prev = Store.get('vitals', []).filter((x) => x.weight && x.id !== v.id && x.date < v.date && daysBetween(x.date, v.date) <= 3).sort(sortDesc).pop();
      if (prev && v.weight - prev.weight >= 2) out.push({ s: 'high', t: 'زاد وزنك ' + (v.weight - prev.weight).toFixed(1) + ' كجم خلال أيام قليلة، وقد يدل ذلك على احتباس سوائل. تواصل مع طبيبك.' });
    }
    return out;
  }

  function renderVitals() {
    const el = document.getElementById('myList');
    const list = Store.get('vitals', []).slice().sort(sortDesc);
    if (!list.length) { el.innerHTML = `<div class="empty panel">${I.pulse}لا توجد قراءات بعد. اضغط "إضافة قراءة" لتسجيل الضغط والنبض والوزن.</div>`; return; }
    el.innerHTML = `<div class="entries">${list.map((v) => {
      const worst = vitalFlags(v).reduce((a, f) => ({ critical: 3, high: 2, low: 2, normal: 1 }[f.s] > ({ critical: 3, high: 2, low: 2, normal: 1 }[a] || 0) ? f.s : a), '');
      const parts = [];
      if (v.sys && v.dia) parts.push('<b>' + v.sys + '/' + v.dia + '</b> <span class="muted small">ضغط</span>');
      if (v.pulse) parts.push('<b>' + v.pulse + '</b> <span class="muted small">نبض</span>');
      if (v.weight) parts.push('<b>' + v.weight + '</b> <span class="muted small">كجم</span>');
      if (v.sugar) parts.push('<b>' + v.sugar + '</b> <span class="muted small">سكر</span>');
      return `<div class="entry status-${worst || 'none'}">
        <span class="dot"></span>
        <div style="flex:1"><div>${parts.join(' &nbsp;·&nbsp; ')}</div><div class="d">${fmtDay(v.date)}</div></div>
        <button class="icon-btn del" data-del="${v.id}" aria-label="حذف">${I.trash}</button>
      </div>`;
    }).join('')}</div>`;
    el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      if (!(await confirmSheet('حذف هذه القراءة؟', 'حذف', true))) return;
      Store.set('vitals', Store.get('vitals', []).filter((x) => x.id !== b.dataset.del));
      renderVitals();
    });
  }

  function vitalSheet() {
    Sheet.open(`
      <h2>إضافة قراءة حيوية</h2>
      <form id="vf" novalidate>
        <div class="grid-2">
          <label class="field"><span>الضغط الانقباضي</span><input class="input" id="vSys" inputmode="numeric" placeholder="120"></label>
          <label class="field"><span>الضغط الانبساطي</span><input class="input" id="vDia" inputmode="numeric" placeholder="80"></label>
          <label class="field"><span>النبض</span><input class="input" id="vPulse" inputmode="numeric" placeholder="72"></label>
          <label class="field"><span>الوزن (كجم)</span><input class="input" id="vWeight" inputmode="decimal" placeholder="75"></label>
        </div>
        <label class="field"><span>السكر (اختياري) ملغ/دل</span><input class="input" id="vSugar" inputmode="numeric"></label>
        <label class="field"><span>التاريخ</span><input class="input" type="date" id="vDate" value="${todayISO()}" max="${todayISO()}"></label>
        <button class="btn block" type="submit">حفظ القراءة</button>
      </form>`, (s) => {
      s.querySelector('#vf').onsubmit = (e) => {
        e.preventDefault();
        const n = (id) => { const x = toNumber(s.querySelector(id).value); return isFinite(x) && x > 0 ? x : null; };
        const v = { id: uid(), createdAt: new Date().toISOString(), date: s.querySelector('#vDate').value || todayISO(),
          sys: n('#vSys'), dia: n('#vDia'), pulse: n('#vPulse'), weight: n('#vWeight'), sugar: n('#vSugar') };
        if ((v.sys && !v.dia) || (!v.sys && v.dia)) return toast('أدخل رقمي الضغط معًا');
        if (v.sys && (v.sys < 50 || v.sys > 260 || v.dia < 30 || v.dia > 180)) return toast('تحقق من أرقام الضغط');
        if (v.pulse && (v.pulse < 20 || v.pulse > 250)) return toast('تحقق من رقم النبض');
        if (!v.sys && !v.pulse && !v.weight && !v.sugar) return toast('أدخل قراءة واحدة على الأقل');
        Store.set('vitals', Store.get('vitals', []).concat(v));
        renderVitals();
        const flags = vitalFlags(v);
        if (!flags.length) { Sheet.close(); return toast('تم حفظ القراءة'); }
        Sheet.open(`<h2>تم حفظ القراءة</h2><div class="stack">${flags.map((f) =>
          `<div class="advice status-${f.s}"><div class="head"><span class="ic">${f.s === 'normal' ? I.check : I.alert}</span><div class="rich">${esc(f.t)}</div></div></div>`).join('')}</div>
          <div class="spacer"></div><button class="btn block ghost" data-close>حسنًا</button>`);
      };
    });
  }

  /* ===================== سيولة الدم INR ===================== */
  function inrStatus(v, cfg) {
    if (v < cfg.min) return 'low';
    if (v > cfg.max) return cfg.critical && v >= cfg.critical ? 'critical' : 'high';
    return 'normal';
  }
  function statusLabel(s) { return { low: 'منخفضة', normal: 'ضمن المطلوب', high: 'مرتفعة', critical: 'مرتفعة جدًا' }[s]; }
  function adviceFor(s, cfg) { return s === 'critical' ? (cfg.criticalHigh || cfg.high) : cfg[s]; }
  function statusIcon(s) { return s === 'normal' ? I.check : s === 'low' ? I.arrowDown : s === 'critical' ? I.alert : I.arrowUp; }

  function chartSVG(list, cfg) {
    const pts = list.slice().sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt)).slice(-12);
    if (pts.length < 2) return '';
    const W = 320, H = 120, P = 18;
    const vals = pts.map((p) => p.value);
    const lo = Math.min(1, cfg.min - .5, ...vals), hi = Math.max(cfg.max + .5, ...vals);
    const x = (i) => P + i * (W - 2 * P) / (pts.length - 1);
    const y = (v) => H - P - (v - lo) * (H - 2 * P) / (hi - lo);
    // الرسم من اليمين لليسار ليتوافق مع اتجاه القراءة العربية
    const X = (i) => W - x(i);
    const path = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + y(p.value).toFixed(1)).join(' ');
    const color = (s) => ({ low: 'var(--warn)', normal: 'var(--ok)', high: 'var(--bad)', critical: 'var(--bad)' }[s]);
    return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="رسم بياني لآخر قراءات السيولة">
      <rect class="band" x="0" width="${W}" y="${y(cfg.max)}" height="${y(cfg.min) - y(cfg.max)}" rx="6"/>
      <text x="4" y="${y(cfg.max) - 3}">${cfg.max}</text><text x="4" y="${y(cfg.min) + 11}">${cfg.min}</text>
      <path class="line" d="${path}"/>
      ${pts.map((p, i) => `<circle class="pt" cx="${X(i)}" cy="${y(p.value)}" r="5" fill="${color(inrStatus(p.value, cfg))}"/>`).join('')}
    </svg></div>`;
  }

  function inrPage(app) {
    const p = profile();
    if (!p || !isValveReplacement(p.condition)) return go('#/');
    const c = cond(), cfg = c.inr;
    setChrome({ title: 'قراءة سيولة الدم INR', back: '#/', fab: true });

    const list = Store.get('inr', []).slice().sort(sortDesc);
    const last = list[0];
    const next = Store.get('nextInr', '');

    // تجميع حسب الشهر الميلادي
    const groups = [];
    list.forEach((r) => {
      const key = r.date.slice(0, 7);
      let g = groups.find((x) => x.key === key);
      if (!g) groups.push(g = { key, items: [] });
      g.items.push(r);
    });

    const lastHtml = last ? (() => {
      const s = inrStatus(last.value, cfg);
      return `<div class="panel status-${s}">
        <div class="latest"><span class="value">${f1(last.value)}</span>
          <div><span class="badge">${statusLabel(s)}</span><div class="small muted">آخر قراءة · ${fmtDate(last.date)}</div></div>
          <button class="btn sm soft" id="showAdvice" style="margin-inline-start:auto">النصائح</button>
        </div>
        ${chartSVG(list, cfg)}
      </div>`;
    })() : '';

    app.innerHTML = `<div>
      <div class="target">${I.drop}<div>المستوى المطلوب لحالتك (${esc(c.label)})<br><b>من ${cfg.min} إلى ${cfg.max}</b></div></div>
      <div class="spacer"></div>
      ${lastHtml}
      <div class="panel row" style="margin-top:12px">
        <span class="card-icon" style="width:40px;height:40px;border-radius:12px;background:var(--surface-2);color:var(--ink-2)">${I.calendar}</span>
        <div class="grow"><b>موعد التحليل القادم</b><div class="small muted">${next ? fmtDay(next) : 'لم يُحدد'}</div></div>
        <button class="btn sm ghost" id="setNext">${next ? 'تغيير' : 'تحديد'}</button>
      </div>
      ${groups.length ? groups.map((g) => `
        <section class="month">
          <div class="month-head"><h3>${fmtMonth(g.key + '-01')}</h3><span class="small muted">${g.items.length} ${g.items.length === 1 ? 'قراءة' : 'قراءات'}</span></div>
          <div class="entries">${g.items.map((r) => {
            const s = inrStatus(r.value, cfg);
            return `<div class="entry status-${s}">
              <span class="dot"></span><span class="v">${f1(r.value)}</span>
              <span class="d">${fmtDay(r.date)}</span><span class="badge">${statusLabel(s)}</span>
              <button class="icon-btn del" data-del="${r.id}" aria-label="حذف">${I.trash}</button>
            </div>`;
          }).join('')}</div>
        </section>`).join('') : `<div class="empty panel" style="margin-top:12px">${I.drop}لم تسجل أي قراءة بعد.<br>اضغط "إضافة قراءة السيولة" بعد كل تحليل.</div>`}
    </div>
    <button class="btn fab" id="addInr">${I.plus} إضافة قراءة السيولة</button>`;

    app.querySelector('#addInr').onclick = () => inrSheet(cfg);
    const sa = app.querySelector('#showAdvice');
    if (sa) sa.onclick = () => adviceSheet(last, cfg, false);
    app.querySelector('#setNext').onclick = nextSheet;
    app.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      if (!(await confirmSheet('حذف هذه القراءة؟', 'حذف', true))) return;
      Store.set('inr', Store.get('inr', []).filter((x) => x.id !== b.dataset.del));
      inrPage(app);
    });
  }

  function inrSheet(cfg) {
    Sheet.open(`
      <h2>إضافة قراءة السيولة</h2>
      <form id="inrF" novalidate>
        <label class="field"><span>نسبة السيولة INR</span>
          <input class="input big" id="inrV" inputmode="decimal" autocomplete="off" placeholder="0.0">
          <small>المستوى المطلوب لحالتك: من ${cfg.min} إلى ${cfg.max}</small>
        </label>
        <label class="field"><span>تاريخ التحليل</span><input class="input" type="date" id="inrD" value="${todayISO()}" max="${todayISO()}"></label>
        <button class="btn block" type="submit">حفظ وعرض النصائح</button>
      </form>`, (s) => {
      const inp = s.querySelector('#inrV');
      setTimeout(() => inp.focus(), 300);
      s.querySelector('#inrF').onsubmit = (e) => {
        e.preventDefault();
        const value = Math.round(toNumber(inp.value) * 10) / 10;
        if (!isFinite(value) || value < 0.5 || value > 12) return toast('أدخل رقمًا صحيحًا بين 0.5 و 12');
        const date = s.querySelector('#inrD').value || todayISO();
        if (date > todayISO()) return toast('لا يمكن أن يكون التاريخ في المستقبل');
        const r = { id: uid(), value, date, createdAt: new Date().toISOString() };
        Store.set('inr', Store.get('inr', []).concat(r));
        if (Store.get('nextInr', '') && Store.get('nextInr', '') <= date) Store.remove('nextInr');
        inrPage(document.getElementById('app'));
        adviceSheet(r, cfg, true);
      };
    });
  }

  function adviceSheet(r, cfg, fresh) {
    const s = inrStatus(r.value, cfg);
    const a = adviceFor(s, cfg) || { title: statusLabel(s), body: '' };
    const num = Q.Content.get().settings.emergencyNumber;
    Sheet.open(`
      ${fresh ? '<h2>تم حفظ القراءة</h2>' : ''}
      <div class="panel status-${s}" style="margin-bottom:12px">
        <div class="latest"><span class="value">${f1(r.value)}</span><div><span class="badge">${statusLabel(s)}</span>
        <div class="small muted">المطلوب: ${cfg.min} – ${cfg.max} · ${fmtDate(r.date)}</div></div></div>
      </div>
      <div class="advice status-${s}">
        <div class="head"><span class="ic">${statusIcon(s)}</span><h3>${esc(a.title)}</h3></div>
        ${rich(a.body)}
      </div>
      <div class="spacer"></div>
      ${s === 'critical' ? `<a class="btn block call-btn" href="tel:${esc(num)}">${I.phone} اتصال بالإسعاف ${esc(num)}</a><div class="spacer"></div>` : ''}
      ${fresh ? '<button class="btn block soft" id="toNext">تحديد موعد التحليل القادم</button><div class="spacer"></div>' : ''}
      <button class="btn block ghost" data-close>حسنًا</button>`, (sh) => {
      const tn = sh.querySelector('#toNext');
      if (tn) tn.onclick = nextSheet;
    });
  }

  function nextSheet() {
    const cur = Store.get('nextInr', '');
    Sheet.open(`
      <h2>موعد التحليل القادم</h2>
      <label class="field"><span>التاريخ</span><input class="input" type="date" id="nD" min="${todayISO()}" value="${esc(cur)}"></label>
      <div class="grid-2"><button class="btn" id="nSave">حفظ</button>${cur ? '<button class="btn danger" id="nClear">إزالة</button>' : '<button class="btn ghost" data-close>إلغاء</button>'}</div>`, (s) => {
      s.querySelector('#nSave').onclick = () => {
        const v = s.querySelector('#nD').value;
        if (!v) return toast('اختر التاريخ');
        Store.set('nextInr', v); Sheet.close(); toast('تم حفظ الموعد'); setTimeout(() => Q.render(), 260);
      };
      const cl = s.querySelector('#nClear');
      if (cl) cl.onclick = () => { Store.remove('nextInr'); Sheet.close(); setTimeout(() => Q.render(), 260); };
    });
  }

  /* ===================== الطوارئ ===================== */
  function emergency(app) {
    const c = Content.get();
    setChrome({ title: 'متى أطلب الإسعاف؟', back: '#/', hideSos: true });
    app.innerHTML = `<div>
      <a class="btn block call-btn" href="tel:${esc(c.settings.emergencyNumber)}">${I.phone} اتصال بالإسعاف ${esc(c.settings.emergencyNumber)}</a>
      <h2 class="h">اتصل فورًا عند ظهور أي من العلامات التالية:</h2>
      <div class="info-list">${(c.emergency || []).map((it, i) => `
        <div class="info" style="--i:${i}"><div class="row" style="padding:14px 16px;align-items:flex-start">
          <span class="card-icon" style="width:38px;height:38px;border-radius:12px;background:var(--bad-soft);color:var(--bad)">${I.alert}</span>
          <div><b>${esc(it.title)}</b>${rich(it.body)}</div></div></div>`).join('')}</div>
    </div>`;
  }

  /* ===================== الإعدادات ===================== */
  function settings(app) {
    const p = profile();
    setChrome({ title: 'الإعدادات', back: '#/', hideSettings: true });
    const c = cond();
    app.innerHTML = `<div>
      <h2 class="h">ملفي</h2>
      <div class="list">
        <a class="list-item" href="#/profile"><span class="li-ic">${I.user}</span><span class="grow">${p && p.name ? esc(p.name) : 'بدون اسم'}<small>${c ? esc(c.short || c.label) : ''}</small></span>${I.left}</a>
        <a class="list-item" href="#/profile"><span class="li-ic">${I.swap}</span><span class="grow">تغيير الحالة الصحية<small>إعادة الإجابة على الأسئلة</small></span>${I.left}</a>
      </div>
      <h2 class="h">بياناتي</h2>
      <div class="list">
        <button class="list-item" id="exp"><span class="li-ic">${I.download}</span><span class="grow">حفظ نسخة احتياطية<small>تنزيل ملف ببياناتك لنقلها لجهاز آخر</small></span></button>
        <button class="list-item" id="imp"><span class="li-ic">${I.upload}</span><span class="grow">استعادة نسخة احتياطية</span></button>
        <button class="list-item danger" id="wipe"><span class="li-ic">${I.trash}</span><span class="grow">حذف جميع بياناتي من هذا الجهاز</span></button>
      </div>
      <div class="note" style="margin-top:14px">بياناتك محفوظة في متصفح هذا الجهاز فقط. مسح بيانات المتصفح أو استخدام التصفح الخاص يحذفها، لذا احفظ نسخة احتياطية من وقت لآخر.</div>
      <h2 class="h">إضافة الموقع للشاشة الرئيسية</h2>
      <div class="panel small">
        <b>آيفون (Safari):</b> زر المشاركة ← "إضافة إلى الشاشة الرئيسية".<br>
        <b>أندرويد (Chrome):</b> القائمة ⋮ ← "إضافة إلى الشاشة الرئيسية" أو "تثبيت التطبيق".
      </div>
      <div class="list" style="margin-top:22px">
        <a class="list-item" href="#/staff"><span class="li-ic">${I.lock}</span><span class="grow">دخول الفريق الطبي<small>مدير النظام / التثقيف الطبي</small></span>${I.left}</a>
      </div>
    </div>`;

    app.querySelector('#exp').onclick = () => {
      const data = { app: 'qalbi', exportedAt: new Date().toISOString() };
      Store.patientKeys.forEach((k) => data[k] = Store.get(k, null));
      Q.download('qalbi-backup-' + todayISO() + '.json', JSON.stringify(data, null, 2));
      toast('تم تنزيل النسخة الاحتياطية');
    };
    app.querySelector('#imp').onclick = async () => {
      const txt = await Q.pickFile('application/json,.json');
      if (!txt) return;
      try {
        const data = JSON.parse(txt);
        if (data.app !== 'qalbi') throw 0;
        if (!(await confirmSheet('استبدال بياناتك الحالية بالنسخة الاحتياطية؟', 'استعادة'))) return;
        Store.patientKeys.forEach((k) => { if (data[k] != null) Store.set(k, data[k]); else Store.remove(k); });
        toast('تمت الاستعادة'); go('#/');
      } catch (e) { toast('الملف غير صالح'); }
    };
    app.querySelector('#wipe').onclick = async () => {
      if (!(await confirmSheet('سيتم حذف حالتك وجميع قراءاتك وأدويتك نهائيًا من هذا الجهاز. هل أنت متأكد؟', 'حذف نهائي', true))) return;
      Store.patientKeys.forEach((k) => Store.remove(k));
      toast('تم حذف البيانات'); go('#/');
    };
  }

  route(/^\/$/, home);
  route(/^\/s\/(instructions|medications|vitals)$/, section);
  route(/^\/inr$/, inrPage);
  route(/^\/emergency$/, emergency);
  route(/^\/settings$/, settings);
  route(/^\/profile$/, (app) => onboarding(app, true));

  window.QApp = { inrStatus, statusLabel };
})();

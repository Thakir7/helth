/* لوحة الفريق الطبي: مدير النظام + التثقيف الطبي */
(function () {
  'use strict';
  const { Store, Content, SECTION_LABELS, isValveReplacement, esc, toNumber, toast, Sheet, confirmSheet, I, route, go, setChrome, download, pickFile } = window.Q;

  const ROLES = { admin: 'مدير النظام', educator: 'التثقيف الطبي' };
  const COND_KEYS = ['cad', 'valve', 'valve_mech', 'valve_bio', 'device'];

  /* ---------- المصادقة (محلية على هذا الجهاز) ---------- */
  async function hash(salt, password) {
    const data = salt + '::' + password;
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261; // احتياطي للمتصفحات بدون crypto.subtle
    for (let i = 0; i < data.length; i++) { h ^= data.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'f' + (h >>> 0).toString(16);
  }
  const newSalt = () => Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, '0')).join('');
  const users = () => Store.get('users', []);
  const session = () => { try { return JSON.parse(sessionStorage.getItem('qalbi.session') || 'null'); } catch (e) { return null; } };
  const me = () => { const s = session(); return s && users().find((u) => u.username === s.username) || null; };
  const isAdmin = () => { const u = me(); return !!u && u.role === 'admin'; };

  async function makeUser(username, password, role) {
    const salt = newSalt();
    return { username, role, salt, hash: await hash(salt, password), createdAt: new Date().toISOString() };
  }
  function validCreds(username, password) {
    if (!/^[\w.\-\u0600-\u06FF]{3,30}$/.test(username)) { toast('اسم المستخدم من 3 إلى 30 حرفًا بدون مسافات'); return false; }
    if (password.length < 6) { toast('كلمة المرور 6 أحرف على الأقل'); return false; }
    return true;
  }

  /* ---------- الحالة الداخلية للوحة ---------- */
  const state = { tab: 'content', cond: 'cad', sec: 'instructions' };
  let draft = null; // نسخة المحتوى قيد التعديل
  const getDraft = () => (draft = draft || Content.editable());
  function commit(msg) { Content.saveDraft(draft); draft = null; if (msg) toast(msg); renderStaff(); }

  /* ---------- الشاشات ---------- */
  function staff(app) {
    setChrome({ title: 'لوحة الفريق الطبي', back: '#/settings', hideSettings: true, hideSos: true });
    if (!users().length) return setupAdmin(app);
    if (!me()) return login(app);
    dashboard(app);
  }
  function renderStaff() { const app = document.getElementById('app'); app.innerHTML = ''; staff(app); }

  function setupAdmin(app) {
    app.innerHTML = `<div class="onboard">
      <div class="logo-big">${I.lock}</div>
      <h2>إعداد حساب مدير النظام</h2>
      <p class="lead">هذا أول دخول للوحة على هذا الجهاز. أنشئ حساب المدير.</p>
      <form class="panel" id="f">
        <label class="field"><span>اسم المستخدم</span><input class="input" id="u" autocomplete="username" autocapitalize="off" value="admin"></label>
        <label class="field"><span>كلمة المرور</span><input class="input" id="p" type="password" autocomplete="new-password"></label>
        <label class="field"><span>تأكيد كلمة المرور</span><input class="input" id="p2" type="password" autocomplete="new-password"></label>
        <button class="btn block">إنشاء الحساب</button>
      </form></div>`;
    app.querySelector('#f').onsubmit = async (e) => {
      e.preventDefault();
      const u = app.querySelector('#u').value.trim(), p = app.querySelector('#p').value;
      if (!validCreds(u, p)) return;
      if (p !== app.querySelector('#p2').value) return toast('كلمتا المرور غير متطابقتين');
      Store.set('users', [await makeUser(u, p, 'admin')]);
      sessionStorage.setItem('qalbi.session', JSON.stringify({ username: u }));
      toast('تم إنشاء حساب المدير'); renderStaff();
    };
  }

  function login(app) {
    app.innerHTML = `<div class="onboard">
      <div class="logo-big">${I.lock}</div>
      <h2>دخول الفريق الطبي</h2>
      <p class="lead">لمدير النظام وفريق التثقيف الطبي</p>
      <form class="panel" id="f">
        <label class="field"><span>اسم المستخدم</span><input class="input" id="u" autocomplete="username" autocapitalize="off"></label>
        <label class="field"><span>كلمة المرور</span><input class="input" id="p" type="password" autocomplete="current-password"></label>
        <button class="btn block">دخول</button>
      </form></div>`;
    app.querySelector('#f').onsubmit = async (e) => {
      e.preventDefault();
      const u = app.querySelector('#u').value.trim(), p = app.querySelector('#p').value;
      const user = users().find((x) => x.username === u);
      if (!user || (await hash(user.salt, p)) !== user.hash) return toast('بيانات الدخول غير صحيحة');
      sessionStorage.setItem('qalbi.session', JSON.stringify({ username: u }));
      renderStaff();
    };
  }

  function dashboard(app) {
    const u = me();
    const tabs = [['content', 'المحتوى الطبي'], ['publish', 'النشر']];
    if (u.role === 'admin') tabs.push(['users', 'المستخدمون'], ['settings', 'الإعدادات']);
    if (!tabs.some((t) => t[0] === state.tab)) state.tab = 'content';

    app.innerHTML = `<div>
      <div class="panel row">
        <span class="li-ic" style="width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--brand-soft);color:var(--brand)">${I.user}</span>
        <div class="grow"><b>${esc(u.username)}</b> <span class="role-tag ${u.role}">${ROLES[u.role]}</span></div>
        <button class="btn sm ghost" id="pw">كلمة المرور</button>
        <button class="icon-btn" id="out" aria-label="خروج">${I.logout}</button>
      </div>
      ${Content.hasDraft() ? `<div class="note warn" style="margin-top:12px">لديك تعديلات محلية غير منشورة. افتح تبويب "النشر" لتصدير ملف المحتوى ورفعه على GitHub.</div>` : ''}
      <div class="spacer"></div>
      <div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${state.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="tabBody" style="margin-top:14px"></div>
    </div>`;
    app.querySelector('#out').onclick = () => { sessionStorage.removeItem('qalbi.session'); draft = null; renderStaff(); };
    app.querySelector('#pw').onclick = changeOwnPassword;
    app.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { state.tab = b.dataset.tab; renderStaff(); });
    const body = app.querySelector('#tabBody');
    ({ content: contentTab, publish: publishTab, users: usersTab, settings: settingsTab })[state.tab](body);
  }

  /* ---------- تبويب المحتوى ---------- */
  function contentTab(el) {
    const c = getDraft();
    const condLabels = { cad: c.conditions.cad.label, valve: c.conditions.valve.label, valve_mech: 'استبدال صمام: معدني', valve_bio: 'استبدال صمام: حيواني', device: c.conditions.device.label, emergency: 'علامات الطوارئ (عام)' };
    if (state.cond !== 'emergency' && state.sec === 'inr' && !isValveReplacement(state.cond)) state.sec = 'instructions';
    const secs = ['instructions', 'medications', 'vitals'].concat(isValveReplacement(state.cond) ? ['inr'] : []);

    el.innerHTML = `
      <label class="field"><span>المرض / القسم العام</span>
        <select class="input" id="condSel">${COND_KEYS.concat('emergency').map((k) => `<option value="${k}" ${state.cond === k ? 'selected' : ''}>${esc(condLabels[k])}</option>`).join('')}</select>
      </label>
      ${state.cond === 'emergency' ? '' : `<div class="seg" style="margin-bottom:14px">${secs.map((s) => `<button data-sec="${s}" class="${state.sec === s ? 'on' : ''}">${SECTION_LABELS[s]}</button>`).join('')}</div>`}
      <div id="secBody"></div>`;
    el.querySelector('#condSel').onchange = (e) => { state.cond = e.target.value; renderStaff(); };
    el.querySelectorAll('[data-sec]').forEach((b) => b.onclick = () => { state.sec = b.dataset.sec; renderStaff(); });

    const body = el.querySelector('#secBody');
    if (state.cond === 'emergency') return itemsEditor(body, () => getDraft().emergency, 'علامات الطوارئ');
    if (state.sec === 'inr') return inrEditor(body);
    itemsEditor(body, () => getDraft().conditions[state.cond].sections[state.sec], SECTION_LABELS[state.sec]);
  }

  function itemsEditor(el, getList, label) {
    const list = getList() || [];
    el.innerHTML = `
      <div class="stack">${list.length ? list.map((it, i) => `
        <div class="edit-item">
          <div class="grow"><h4>${i + 1}. ${esc(it.title)}</h4><p>${esc(it.body)}</p></div>
          <div class="tools">
            <button class="icon-btn" data-act="edit" data-i="${i}" aria-label="تعديل">${I.edit}</button>
            ${i > 0 ? `<button class="icon-btn" data-act="up" data-i="${i}" aria-label="لأعلى">${I.up}</button>` : ''}
            ${i < list.length - 1 ? `<button class="icon-btn" data-act="down" data-i="${i}" aria-label="لأسفل">${I.down}</button>` : ''}
            <button class="icon-btn" data-act="del" data-i="${i}" aria-label="حذف" style="color:var(--bad)">${I.trash}</button>
          </div>
        </div>`).join('') : `<div class="empty panel">لا توجد عناصر في "${esc(label)}" بعد.</div>`}</div>
      <div class="spacer"></div>
      <button class="btn block soft" id="addItem">${I.plus} إضافة تعليمة</button>`;

    el.querySelector('#addItem').onclick = () => itemSheet(null, (item) => { getList().push(item); commit('تمت الإضافة'); });
    el.querySelectorAll('[data-act]').forEach((b) => b.onclick = async () => {
      const i = +b.dataset.i, L = getList();
      if (b.dataset.act === 'edit') return itemSheet(L[i], (item) => { L[i] = item; commit('تم الحفظ'); });
      if (b.dataset.act === 'up') { [L[i - 1], L[i]] = [L[i], L[i - 1]]; return commit(); }
      if (b.dataset.act === 'down') { [L[i + 1], L[i]] = [L[i], L[i + 1]]; return commit(); }
      if (b.dataset.act === 'del') {
        if (!(await confirmSheet('حذف "' + L[i].title + '"؟', 'حذف', true))) return;
        getList().splice(i, 1); commit('تم الحذف');
      }
    });
  }

  function itemSheet(item, onSave) {
    item = item || { title: '', body: '' };
    Sheet.open(`
      <h2>${item.title ? 'تعديل التعليمة' : 'تعليمة جديدة'}</h2>
      <form id="f">
        <label class="field"><span>العنوان</span><input class="input" id="t" maxlength="120" value="${esc(item.title)}"></label>
        <label class="field"><span>النص</span><textarea class="input" id="b" rows="8">${esc(item.body)}</textarea>
          <small>ابدأ السطر بعلامة - ليظهر كنقطة في قائمة.</small></label>
        <div class="grid-2"><button class="btn">حفظ</button><button type="button" class="btn ghost" data-close>إلغاء</button></div>
      </form>`, (s) => {
      s.querySelector('#f').onsubmit = (e) => {
        e.preventDefault();
        const title = s.querySelector('#t').value.trim(), body = s.querySelector('#b').value.trim();
        if (!title) return toast('اكتب العنوان');
        Sheet.close(); onSave({ title, body });
      };
    });
  }

  function inrEditor(el) {
    const cfg = getDraft().conditions[state.cond].inr;
    const block = (k, label, tone) => `
      <div class="panel status-${tone}" style="border-inline-start:5px solid var(--c)">
        <b style="color:var(--c)">${label}</b>
        <label class="field" style="margin-top:8px"><span>العنوان</span><input class="input" data-k="${k}" data-f="title" value="${esc((cfg[k] || {}).title || '')}"></label>
        <label class="field"><span>تعليمات الطبيب</span><textarea class="input" data-k="${k}" data-f="body" rows="6">${esc((cfg[k] || {}).body || '')}</textarea></label>
      </div>`;
    el.innerHTML = `<form id="f">
      <div class="panel">
        <b>المستوى المستهدف للسيولة</b>
        <div class="grid-2" style="margin-top:8px">
          <label class="field"><span>الحد الأدنى</span><input class="input" id="min" inputmode="decimal" value="${cfg.min}"></label>
          <label class="field"><span>الحد الأعلى</span><input class="input" id="max" inputmode="decimal" value="${cfg.max}"></label>
        </div>
        <label class="field"><span>قراءة خطرة (تُظهر زر الإسعاف) من</span><input class="input" id="crit" inputmode="decimal" value="${cfg.critical || ''}"><small>اتركه فارغًا لإلغاء هذا التنبيه</small></label>
      </div>
      <div class="spacer"></div>
      <div class="stack">
        ${block('low', 'عند انخفاض القراءة (أقل من الحد الأدنى)', 'low')}
        ${block('normal', 'عند القراءة الطبيعية (تشجيع على الالتزام)', 'normal')}
        ${block('high', 'عند ارتفاع القراءة (أعلى من الحد الأعلى)', 'high')}
        ${block('criticalHigh', 'عند القراءة الخطرة جدًا', 'critical')}
      </div>
      <div class="spacer"></div>
      <button class="btn block">حفظ إعدادات السيولة</button>
    </form>`;
    el.querySelector('#f').onsubmit = (e) => {
      e.preventDefault();
      const min = toNumber(el.querySelector('#min').value), max = toNumber(el.querySelector('#max').value);
      const critRaw = el.querySelector('#crit').value.trim(), crit = critRaw ? toNumber(critRaw) : null;
      if (!(min > 0 && max > min && max < 10)) return toast('تحقق من الحدين: الأعلى يجب أن يكون أكبر من الأدنى');
      if (crit != null && !(crit > max)) return toast('القراءة الخطرة يجب أن تكون أعلى من الحد الأعلى');
      cfg.min = min; cfg.max = max; cfg.critical = crit;
      el.querySelectorAll('[data-k]').forEach((inp) => { (cfg[inp.dataset.k] = cfg[inp.dataset.k] || {})[inp.dataset.f] = inp.value.trim(); });
      commit('تم حفظ إعدادات السيولة');
    };
  }

  /* ---------- تبويب النشر ---------- */
  function publishTab(el) {
    const has = Content.hasDraft();
    el.innerHTML = `
      <div class="note">الموقع ثابت على GitHub، لذلك تُحفظ التعديلات أولًا كمسودة على هذا الجهاز (ويمكنك معاينتها من الصفحة الرئيسية). لنشرها لجميع المرضى:</div>
      <div class="panel small" style="margin-top:12px">
        <ol style="margin:0;padding-inline-start:20px">
          <li>اضغط "تصدير ملف المحتوى" لتنزيل <b>content.js</b>.</li>
          <li>في مستودع GitHub افتح المجلد <b>js</b> ثم <b>Add file ← Upload files</b>.</li>
          <li>ارفع الملف ليستبدل <b>js/content.js</b> ثم <b>Commit changes</b>.</li>
          <li>بعد دقائق يظهر المحتوى الجديد لجميع المرضى، ثم اضغط "حذف المسودة المحلية".</li>
        </ol>
      </div>
      <div class="spacer"></div>
      <div class="stack">
        <button class="btn block" id="exp">${I.download} تصدير ملف المحتوى (content.js)</button>
        <button class="btn block ghost" id="imp">${I.upload} استيراد ملف محتوى</button>
        ${has ? `<button class="btn block danger" id="discard">${I.trash} حذف المسودة المحلية والرجوع للمنشور</button>` : ''}
      </div>
      <p class="small muted center">آخر تحديث للمحتوى: ${esc(Content.get().updatedAt || '')} ${has ? '(مسودة)' : '(منشور)'}</p>`;

    el.querySelector('#exp').onclick = () => {
      const c = Content.get();
      const js = '/*\n * المحتوى الطبي المنشور للموقع — تم التصدير من لوحة الفريق الطبي بتاريخ ' + new Date().toISOString().slice(0, 10) +
        '\n * ارفع هذا الملف إلى GitHub في المسار: js/content.js\n */\nwindow.DEFAULT_CONTENT = ' + JSON.stringify(c, null, 2) + ';\n';
      download('content.js', js, 'text/javascript');
      toast('تم تنزيل content.js');
    };
    el.querySelector('#imp').onclick = async () => {
      const txt = await pickFile('.js,.json,application/json,text/javascript');
      if (!txt) return;
      try {
        const json = txt.trim().startsWith('{') ? txt : txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1);
        const c = JSON.parse(json);
        if (!c.conditions || !c.settings) throw 0;
        Content.saveDraft(c); draft = null; toast('تم الاستيراد كمسودة'); renderStaff();
      } catch (e) { toast('الملف غير صالح'); }
    };
    const d = el.querySelector('#discard');
    if (d) d.onclick = async () => {
      if (!(await confirmSheet('حذف جميع التعديلات غير المنشورة على هذا الجهاز؟', 'حذف', true))) return;
      Content.discardDraft(); draft = null; toast('تم الرجوع للمحتوى المنشور'); renderStaff();
    };
  }

  /* ---------- تبويب المستخدمين (المدير فقط) ---------- */
  function usersTab(el) {
    if (!isAdmin()) return;
    const list = users();
    el.innerHTML = `
      <div class="list">${list.map((u) => `
        <div class="list-item">
          <span class="li-ic">${I.user}</span>
          <span class="grow"><b>${esc(u.username)}</b> <span class="role-tag ${u.role}">${ROLES[u.role]}</span></span>
          <button class="icon-btn" data-reset="${esc(u.username)}" aria-label="تغيير كلمة المرور">${I.lock}</button>
          ${u.username !== me().username ? `<button class="icon-btn" data-del="${esc(u.username)}" aria-label="حذف" style="color:var(--bad)">${I.trash}</button>` : ''}
        </div>`).join('')}</div>
      <div class="spacer"></div>
      <button class="btn block soft" id="add">${I.plus} إضافة مستخدم</button>
      <div class="note warn" style="margin-top:14px">الحسابات محفوظة على هذا الجهاز فقط (لا يوجد خادم). يستطيع كل عضو إنشاء حسابه على جهازه، وتُجمع التعديلات عبر ملف المحتوى.</div>`;

    el.querySelector('#add').onclick = () => Sheet.open(`
      <h2>مستخدم جديد</h2>
      <form id="f">
        <label class="field"><span>الصلاحية</span><select class="input" id="r"><option value="educator">التثقيف الطبي</option><option value="admin">مدير النظام</option></select></label>
        <label class="field"><span>اسم المستخدم</span><input class="input" id="u" autocapitalize="off"></label>
        <label class="field"><span>كلمة المرور</span><input class="input" id="p" type="password" autocomplete="new-password"></label>
        <button class="btn block">إضافة</button>
      </form>`, (s) => {
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const u = s.querySelector('#u').value.trim(), p = s.querySelector('#p').value;
        if (!validCreds(u, p)) return;
        if (users().some((x) => x.username === u)) return toast('اسم المستخدم موجود');
        Store.set('users', users().concat(await makeUser(u, p, s.querySelector('#r').value)));
        Sheet.close(); toast('تمت إضافة المستخدم'); renderStaff();
      };
    });
    el.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      if (!(await confirmSheet('حذف المستخدم ' + b.dataset.del + '؟', 'حذف', true))) return;
      Store.set('users', users().filter((x) => x.username !== b.dataset.del)); renderStaff();
    });
    el.querySelectorAll('[data-reset]').forEach((b) => b.onclick = () => passwordSheet(b.dataset.reset));
  }

  function passwordSheet(username, needOld) {
    Sheet.open(`
      <h2>تغيير كلمة المرور: ${esc(username)}</h2>
      <form id="f">
        ${needOld ? '<label class="field"><span>كلمة المرور الحالية</span><input class="input" id="o" type="password" autocomplete="current-password"></label>' : ''}
        <label class="field"><span>كلمة المرور الجديدة</span><input class="input" id="p" type="password" autocomplete="new-password"></label>
        <button class="btn block">حفظ</button>
      </form>`, (s) => {
      s.querySelector('#f').onsubmit = async (e) => {
        e.preventDefault();
        const list = users(), u = list.find((x) => x.username === username);
        if (needOld && (await hash(u.salt, s.querySelector('#o').value)) !== u.hash) return toast('كلمة المرور الحالية غير صحيحة');
        const p = s.querySelector('#p').value;
        if (p.length < 6) return toast('كلمة المرور 6 أحرف على الأقل');
        u.salt = newSalt(); u.hash = await hash(u.salt, p);
        Store.set('users', list); Sheet.close(); toast('تم تغيير كلمة المرور');
      };
    });
  }
  const changeOwnPassword = () => passwordSheet(me().username, true);

  /* ---------- تبويب الإعدادات (المدير فقط) ---------- */
  function settingsTab(el) {
    if (!isAdmin()) return;
    const s = getDraft().settings;
    const c = getDraft().conditions;
    el.innerHTML = `<form id="f">
      <div class="panel">
        <label class="field"><span>اسم الموقع</span><input class="input" id="name" maxlength="30" value="${esc(s.appName)}"></label>
        <label class="field"><span>العبارة التعريفية</span><input class="input" id="tag" maxlength="80" value="${esc(s.tagline)}"></label>
        <label class="field"><span>رقم الإسعاف</span><input class="input" id="num" inputmode="tel" dir="ltr" value="${esc(s.emergencyNumber)}"></label>
        <label class="field"><span>التنبيه الطبي (يظهر للمريض)</span><textarea class="input" id="disc" rows="3">${esc(s.disclaimer)}</textarea></label>
      </div>
      <h2 class="h">أسماء الأمراض كما تظهر للمريض</h2>
      <div class="panel">${COND_KEYS.map((k) => `
        <div class="grid-2">
          <label class="field"><span>الاسم المختصر</span><input class="input" data-c="${k}" data-f="label" value="${esc(c[k].label)}"></label>
          <label class="field"><span>الوصف</span><input class="input" data-c="${k}" data-f="short" value="${esc(c[k].short || '')}"></label>
        </div>`).join('')}</div>
      <div class="spacer"></div>
      <button class="btn block">حفظ الإعدادات</button>
    </form>`;
    el.querySelector('#f').onsubmit = (e) => {
      e.preventDefault();
      const v = (id) => el.querySelector(id).value.trim();
      if (!v('#name') || !v('#num')) return toast('اسم الموقع ورقم الإسعاف مطلوبان');
      Object.assign(s, { appName: v('#name'), tagline: v('#tag'), emergencyNumber: v('#num'), disclaimer: v('#disc') });
      el.querySelectorAll('[data-c]').forEach((inp) => { if (inp.value.trim()) c[inp.dataset.c][inp.dataset.f] = inp.value.trim(); });
      commit('تم حفظ الإعدادات');
    };
  }

  route(/^\/staff$/, staff);
  Q.render();
})();

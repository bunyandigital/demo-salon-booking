/* ===== Single-screen booking widget, backed by the Cloudflare Worker API =====
   Everything on one screen: service, day, time, name + phone, one button.
   Availability and bookings live in D1, so a slot taken on one phone is gone
   for everybody else. */
(function () {
  var card = document.querySelector('.book-card');
  if (!card) return;

  var API = (document.currentScript && document.currentScript.getAttribute('data-api')) || window.BOOKING_API || '';
  var C = window.SALON || {};
  var cfg = null;
  var services = [];
  var days = 14;
  var state = { branch: null, svc: null, date: null, time: null, allDays: false };

  var wdShort = new Intl.DateTimeFormat('ar-EG', { weekday: 'short' });
  var wdLong = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });
  var mdLong = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' });

  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function label12(m) {
    var h = Math.floor(m / 60), mm = m % 60, ap = h < 12 ? 'ص' : 'م', hh = h % 12;
    if (hh === 0) hh = 12;
    return hh + ':' + pad(mm) + ' ' + ap;
  }
  function get(path) {
    return fetch(API + path, { headers: { accept: 'application/json' } }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    });
  }
  function post(path, body) {
    return fetch(API + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); });
  }

  /* ---- styles (kept tiny and scoped to this widget) ---- */


  /* ---- markup ---- */
  if (!document.getElementById('bsWrap')) card.innerHTML = ''
    + '<div class="bs" id="bsWrap">'
    + '  <div class="bs-prog" id="bsProg"><i></i><i></i><i></i><i></i></div>'
    + '  <section class="bs-step" data-step="1">'
    + '    <h3 class="bs-h"><b>١</b>اختاري الخدمة</h3>'
    + '    <div class="bs-chips" id="bsSvc"></div>'
    + '  </section>'
    + '  <section class="bs-step lock" data-step="2">'
    + '    <h3 class="bs-h"><b>٢</b>اختاري اليوم</h3>'
    + '    <p class="bs-lockmsg">اختاري الخدمة الأول.</p>'
    + '    <div class="bs-dates" id="bsDates"></div>'
    + '  </section>'
    + '  <section class="bs-step lock" data-step="3">'
    + '    <h3 class="bs-h"><b>٣</b>اختاري الساعة</h3>'
    + '    <p class="bs-lockmsg">اختاري اليوم الأول عشان تبان المواعيد الفاضية.</p>'
    + '    <div class="bs-times" id="bsTimes"></div>'
    + '    <div class="bs-empty" id="bsTimesNote" hidden></div>'
    + '  </section>'
    + '  <section class="bs-step lock" data-step="4">'
    + '    <h3 class="bs-h"><b>٤</b>بياناتك</h3>'
    + '    <p class="bs-lockmsg">اختاري الساعة الأول.</p>'
    + '    <div class="bs-fields">'
    + '      <input class="bs-in" id="bsName" type="text" autocomplete="name" placeholder="الاسم">'
    + '      <input class="bs-in" id="bsPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="الموبايل 01xxxxxxxxx">'
    + '      <input class="bs-in" id="bsEmail" type="email" inputmode="email" autocomplete="email" placeholder="الإيميل">'
    + '      <div class="bs-mailhint" id="bsMailHint" hidden></div>'
    + '    </div>'
    + '  </section>'
    + '  <div class="bs-err" id="bsErr"></div>'
    + '  <button class="btn btn-main bs-submit" type="button" id="bsGo" disabled>تأكيد الحجز</button>'
    + '  <div class="bs-hint">الحجز مجاني والدفع في الصالون.</div>'
    + '</div>';

  var ld0 = card.querySelector('.book-loading');
  if (ld0 && ld0.parentNode) ld0.parentNode.removeChild(ld0);

function normPhone(v) {
  var s = String(v == null ? '' : v).replace(/[\s\-\(\)\.\u00A0\u200F]/g, '');
  if (s.charAt(0) === '+') s = s.slice(1);
  if (/^00\d+$/.test(s)) s = s.slice(2);
  if (/^20\d{10}$/.test(s)) s = s.slice(2);
  if (/^1[0125]\d{8}$/.test(s)) s = '0' + s;
  return s.replace(/[^0-9]/g, '');
}
  var el = {
    branch: document.getElementById('bsBranch'),
    svc: document.getElementById('bsSvc'),
    dates: document.getElementById('bsDates'),
    times: document.getElementById('bsTimes'),
    note: document.getElementById('bsTimesNote'),
    name: document.getElementById('bsName'),
    phone: document.getElementById('bsPhone'),
    email: document.getElementById('bsEmail'),
    mailHint: document.getElementById('bsMailHint'),
    err: document.getElementById('bsErr'),
    go: document.getElementById('bsGo'),
    wrap: document.getElementById('bsWrap')
  };

  function normEmail(v) { var e = String(v || '').trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(e) && e.length <= 120 ? e : ''; }

  var MAIL_MSG = {
    bad_email: 'الإيميل مش مظبوط — اكتبيه بالشكل ده: name@gmail.com',
    bad_email_disposable: 'الإيميل ده إيميل مؤقت ومش بيوصل. اكتبي إيميلك الشخصي عشان يوصلك تأكيد الحجز.',
    bad_email_domain: 'الدومين بتاع الإيميل ده مش موجود أو مش بيستقبل رسايل. اتأكدي من الإيميل.',
    bad_email_role: 'الإيميل ده إيميل عام مش شخصي. اكتبي إيميلك الشخصي.'
  };
  function mailHint(html) {
    var h = el.mailHint;
    if (!h) return;
    if (!html) { h.hidden = true; h.innerHTML = ''; if (el.email) el.email.className = 'bs-in'; return; }
    h.innerHTML = html;
    h.hidden = false;
    if (el.email) el.email.className = 'bs-in bad';
  }
  function mailError(code, suggestion) {
    if (code === 'bad_email_typo' && suggestion) {
      mailHint('قصدك <button type="button" class="bs-fix" id="bsFixMail">' + esc(suggestion) + '</button>؟');
      var fix = document.getElementById('bsFixMail');
      if (fix) fix.addEventListener('click', function () {
        el.email.value = suggestion;
        mailHint(null);
        refreshGo();
        el.email.focus();
      });
      return;
    }
    mailHint(MAIL_MSG[code] || MAIL_MSG.bad_email);
  }
  var mailCheckTimer = null, mailCheckSeq = 0;
  function checkMailLive() {
    var raw = el.email && el.email.value ? el.email.value.trim() : '';
    if (!raw) { mailHint(null); return; }
    if (!normEmail(raw)) { mailError('bad_email'); return; }
    var seq = ++mailCheckSeq;
    fetch(API + '/api/email-check?email=' + encodeURIComponent(raw), { headers: { accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (seq !== mailCheckSeq) return;
        if (j && j.ok) { mailHint(null); return; }
        mailError((j && j.error) || 'bad_email', j && j.suggestion);
      })
      .catch(function () { /* the server check is a helper: booking still validates it */ });
  }
  function fail(msg) { el.err.textContent = msg; el.err.className = 'bs-err show'; }
  function clearErr() { el.err.className = 'bs-err'; el.err.textContent = ''; }

  function currentSvc() {
    for (var i = 0; i < services.length; i++) if (services[i].id === state.svc) return services[i];
    return null;
  }

  function setStep(n, locked, done) {
    var sec = card.querySelector('.bs-step[data-step="' + n + '"]');
    if (!sec) return;
    sec.className = 'bs-step' + (locked ? ' lock' : '') + (done ? ' done' : '');
    Array.prototype.forEach.call(sec.querySelectorAll('input'), function (i) { i.disabled = !!locked; });
  }

  /* Scroll to the step the customer just unlocked, inside this page only.
     Never scrollIntoView: that also drags the window and other containers. */
  var lastOpen = 0;
  function scrollToStep(n) {
    var sec = card.querySelector('.bs-step[data-step="' + n + '"]');
    if (!sec) return;
    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
    var r = sec.getBoundingClientRect();
    if (r.top >= 92 && r.top < vh - 140) return;
    var y = (window.pageYOffset || document.documentElement.scrollTop || 0) + r.top - 92;
    if (y < 0) y = 0;
    if (window.scrollTo) {
      try { window.scrollTo({ top: y, behavior: 'smooth' }); }
      catch (e) { window.scrollTo(0, y); }
    } else {
      window.scrollTo(0, y);
    }
  }

  function syncSteps() {
    var s0 = !!state.branch, s1 = s0 && !!state.svc, s2 = s1 && !!state.date, s3 = s2 && state.time != null;
    setStep(1, false, s0);
    setStep(2, !s0, s1);
    setStep(3, !s1, s2);
    setStep(4, !s2, s3);
    setStep(5, !s3, false);
    var open = (s0 ? 1 : 0) + (s1 ? 1 : 0) + (s2 ? 1 : 0) + (s3 ? 1 : 0);
    if (open > lastOpen) {
      var next = open + 1;
      setTimeout(function () { scrollToStep(next); }, 120);
    }
    lastOpen = open;
    var nm = document.getElementById('bsName');
    var n = (s0 ? 1 : 0) + (s1 ? 1 : 0) + (s2 ? 1 : 0) + (s3 ? 1 : 0) + (nm && nm.value.trim().length >= 2 ? 1 : 0);
    Array.prototype.forEach.call(document.getElementById('bsProg').children, function (bar, idx) {
      bar.className = idx < n ? 'on' : '';
    });
  }

  function refreshGo() {
    var svc = currentSvc();
    var name = el.name.value.trim();
    var phone = normPhone(el.phone.value);
    var mail = normEmail(el.email && el.email.value);
    el.go.disabled = !(svc && state.date && state.time != null && name.length >= 2 && phone.length >= 6 && !!mail);
  }

  function dayList() {
    var out = [], base = new Date();
    base.setHours(0, 0, 0, 0);
    var total = (typeof days === 'number' && days > 0) ? days : 14;
    for (var i = 0; i < total; i++) {
      var d = new Date(base.getTime());
      d.setDate(base.getDate() + i);
      out.push(d);
    }
    return out;
  }
  function isClosed(d) { return !cfg || !cfg.hours ? false : !cfg.hours[String(d.getDay())]; }

  function setDayHint() {
    var step = document.querySelector('.bs-step[data-step="3"]');
    var msg = step && step.querySelector('.bs-lockmsg');
    if (!msg) return;
    msg.textContent = (currentSvc() && !el.dates.children.length) ? 'بنجهّز الأيام…' : 'اختاري الخدمة الأول.';
  }

  function renderDates() {
    el.dates.innerHTML = '';
    var list = dayList();
    var shown = state.allDays ? list : list.slice(0, 8);
    shown.forEach(function (d) {
      var k = keyOf(d), closed = isClosed(d);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bs-chip' + (state.date === k ? ' on' : '');
      b.disabled = closed;
      b.innerHTML = '<b>' + wdShort.format(d) + '</b><span>' + d.getDate() + ' ' + mdLong.format(d).split(' ')[1] + '</span>';
      if (!closed) b.addEventListener('click', function () {
        state.date = k; state.time = null;
        renderDates(); loadTimes(); syncSteps(); refreshGo();
      });
      el.dates.appendChild(b);
    });
    if (list.length > 8) {
      var more = document.createElement('button');
      more.type = 'button';
      more.className = 'bs-more';
      more.textContent = state.allDays ? 'أيام أقل' : 'شوفي باقي الأيام';
      more.addEventListener('click', function () {
        state.allDays = !state.allDays;
        renderDates();
      });
      el.dates.appendChild(more);
    }
    setDayHint();
  }

  function loadTimes() {
    el.times.innerHTML = '';
    el.note.hidden = true;
    var svc = currentSvc();
    if (!svc || !state.date) {
      el.note.textContent = '';
      el.note.hidden = true;
      return;
    }
    el.note.textContent = 'بنحمّل المواعيد…';
    el.note.hidden = false;
    get('/api/availability?date=' + encodeURIComponent(state.date) + '&service=' + encodeURIComponent(svc.id) + '&branch=' + encodeURIComponent(state.branch))
      .then(function (res) {
        el.note.hidden = true;
        if (!res.slots || !res.slots.length) {
          el.note.textContent = 'مفيش مواعيد فاضية في اليوم ده، جرّبي يوم تاني.';
          el.note.hidden = false;
          return;
        }
        res.slots.forEach(function (t) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'bs-chip' + (state.time === t ? ' on' : '');
          b.textContent = label12(t);
          b.addEventListener('click', function () {
            state.time = t;
            Array.prototype.forEach.call(el.times.children, function (c) { c.className = 'bs-chip'; });
            b.className = 'bs-chip on';
            syncSteps(); refreshGo();
          });
          el.times.appendChild(b);
        });
      })
      .catch(function () {
        el.note.textContent = 'مش قادرين نجيب المواعيد دلوقتي. جرّبي تاني.';
        el.note.hidden = false;
      });
  }

  function success(body) {
    var b = body.booking;
    var d = new Date(b.date + 'T00:00:00');
    var when = wdLong.format(d) + ' ' + mdLong.format(d) + ' · ' + label12(b.start);

    var done = document.getElementById('bsDone');
    if (done) {
      var codeEl = document.getElementById('bsDoneCode');
      var sumEl = document.getElementById('bsDoneSum');
      if (codeEl) codeEl.textContent = body.code;
      var noteEl = done.querySelector('.bs-note');
      if (noteEl) noteEl.textContent = body.email_sent
        ? 'بعتنالك رسالة تأكيد على ' + (b.email || 'إيميلك') + '. الحجز محفوظ في لوحة الصالون برقم الحجز اللي فوق.'
        : 'الحجز اتسجل في لوحة الصالون برقم الحجز اللي فوق.';
      if (sumEl) sumEl.innerHTML = esc(b.service) + (b.branchName ? ' · ' + esc(b.branchName) : '') + '<br>' + esc(when) + '<br>' + b.minutes + ' دقيقة · ' + b.price + ' ج.م';
      el.wrap.classList.add('done');
      done.hidden = false;
      var vh = window.innerHeight || document.documentElement.clientHeight || 0;
      var r = done.getBoundingClientRect();
      var top = (window.pageYOffset || document.documentElement.scrollTop || 0) + r.top
        - Math.max(0, (vh - done.offsetHeight) / 2);
      if (top < 0) top = 0;
      if (window.scrollTo) {
        try { window.scrollTo({ top: top, behavior: 'smooth' }); }
        catch (e) { window.scrollTo(0, top); }
      } else {
        window.scrollTo(0, top);
      }
    }
    refreshNext();
  }

  syncSteps();

  el.go.addEventListener('click', function () {
    var svc = currentSvc();
    var name = el.name.value.trim();
    var phone = normPhone(el.phone.value);
    if (name.length < 2) { fail('اكتبي اسمك من فضلك.'); return; }
    if (!/^01[0125][0-9]{8}$/.test(phone)) { fail('رقم الموبايل لازم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015 — وممكن تكتبيه بـ +20 أو 0020.'); return; }
    var email = normEmail(el.email && el.email.value);
    if (!email) { clearErr(); mailError('bad_email'); if (el.email) el.email.focus(); return; }
    clearErr();
    mailHint(null);
    el.go.disabled = true;
    var old = el.go.textContent;
    el.go.textContent = 'بنحجز…';
    post('/api/book', { branch: state.branch, service: svc.id, date: state.date, start: state.time, name: name, phone: phone, email: email })
      .then(function (res) {
        if (res.status === 201) { success(res.body); return; }
        el.go.textContent = old;
        if (res.status === 409) {
          fail('الميعاد ده اتحجز قبله بلحظة — اختاري ميعاد تاني.');
          state.time = null; loadTimes(); refreshGo(); return;
        }
        if (res.status === 400 && res.body && /^bad_email/.test(String(res.body.error || ''))) {
          clearErr();
          mailError(res.body.error, res.body.suggestion);
          refreshGo();
          if (el.email) el.email.focus();
          return;
        }
        fail('مش قادرين نسجل الحجز دلوقتي. جرّبي تاني.');
        refreshGo();
      })
      .catch(function () {
        el.go.textContent = old;
        fail('مش قادرين نسجل الحجز دلوقتي. جرّبي تاني.');
        refreshGo();
      });
  });

  el.name.addEventListener('input', function () { syncSteps(); refreshGo(); });
  el.phone.addEventListener('input', refreshGo);
  if (el.email) {
    el.email.addEventListener('input', function () { mailHint(null); refreshGo(); });
    el.email.addEventListener('blur', checkMailLive);
  }

  function refreshNext() {
    var target = document.getElementById('nextSlot');
    if (!target || !services.length) return;
    var list = dayList(), i = 0;
    (function next() {
      if (i >= list.length) { target.textContent = 'كل المواعيد محجوزة'; return; }
      var d = list[i++];
      if (isClosed(d)) return next();
      get('/api/availability?date=' + keyOf(d) + '&service=' + services[0].id + (state.branch ? '&branch=' + encodeURIComponent(state.branch) : ''))
        .then(function (r) {
          if (r.slots && r.slots.length) {
            var when = i === 1 ? 'اليوم' : (i === 2 ? 'غدًا' : wdLong.format(d));
            target.textContent = when + ' · ' + label12(r.slots[0]);
          } else next();
        })
        .catch(function () { target.textContent = '—'; });
    })();
  }

  /* ---- boot ---- */
  get('/api/config').then(function (c) {
    cfg = c;
    days = c.daysAhead || 14;
    services = (c.services || []).map(function (s) {
      return { id: s.id, name: s.name, dur: s.minutes, price: s.price };
    });
    if (!services.length) throw new Error('no services');

    if (c.enabled === false) {
      card.innerHTML = '<div class="bs-empty">الحجز متوقف مؤقتًا. كلّمينا على التليفون ' + esc(String((C.brand && C.brand.phone) || '')) + '.</div>';
      return;
    }

    /* ---- branches ---- */
    function paintBranches(list) {
      if (!el.branch || !list || !list.length) return;
      el.branch.innerHTML = '';
      list.forEach(function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bs-chip bs-branch' + (state.branch === b.id ? ' on' : '');
        btn.setAttribute('data-branch', b.id);
        btn.innerHTML = '<b>' + b.name + '</b><span>' + (b.address || '') + '</span>';
        btn.addEventListener('click', function () {
          state.branch = b.id; state.svc = null; state.date = null; state.time = null;
          Array.prototype.forEach.call(el.branch.children, function (c2) { c2.className = 'bs-chip bs-branch'; });
          btn.className = 'bs-chip bs-branch on';
          clearErr();
          Array.prototype.forEach.call(el.svc.children, function (c2) { c2.className = 'bs-chip'; });
          el.dates.innerHTML = ''; el.times.innerHTML = '';
          el.note.hidden = true;
          syncSteps(); refreshGo();
        });
        el.branch.appendChild(btn);
      });
    }

    if (el.branch) {
      /* the two demo branches are already in the HTML; the API list replaces them */
      Array.prototype.forEach.call(el.branch.querySelectorAll('[data-branch]'), function (btn) {
        var id = btn.getAttribute('data-branch');
        btn.addEventListener('click', function () {
          state.branch = id; state.svc = null; state.date = null; state.time = null;
          Array.prototype.forEach.call(el.branch.children, function (c2) { c2.className = 'bs-chip bs-branch'; });
          btn.className = 'bs-chip bs-branch on';
          clearErr();
          Array.prototype.forEach.call(el.svc.children, function (c2) { c2.className = 'bs-chip'; });
          el.dates.innerHTML = ''; el.times.innerHTML = '';
          el.note.hidden = true;
          syncSteps(); refreshGo();
        });
      });
      get('/api/branches').then(function (r) {
        if (r && r.branches && r.branches.length) paintBranches(r.branches);
      }).catch(function () { /* keep the static branches */ });
    }

    services.forEach(function (s) {
      var b = el.svc.querySelector('[data-svc="' + s.id + '"]');
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'bs-chip';
        b.setAttribute('data-svc', s.id);
        b.innerHTML = '<b>' + s.name + '</b><span>' + s.dur + ' د · ' + s.price + ' ج.م</span>';
        el.svc.appendChild(b);
      }
      b.className = 'bs-chip' + (state.svc === s.id ? ' on' : '');
      b.addEventListener('click', function () {
        state.svc = s.id; state.time = null;
        Array.prototype.forEach.call(el.svc.children, function (c2) { c2.className = 'bs-chip'; });
        b.className = 'bs-chip on';
        clearErr();
        renderDates();
        loadTimes();
        syncSteps();
        refreshGo();
      });
    });

    var again = document.getElementById('bsAgain');
    if (again) again.addEventListener('click', function () {
      state = { branch: state.branch, svc: null, date: null, time: null, allDays: false };
      var d = document.getElementById('bsDone'); if (d) d.hidden = true;
      el.wrap.classList.remove('done');
      clearErr();
      renderDates(); loadTimes(); syncSteps(); refreshGo();
      window.scrollTo({ top: el.wrap.getBoundingClientRect().top + window.pageYOffset - 80, behavior: 'smooth' });
    });

    renderDates();
    refreshNext();
  }).catch(function () {
    var tel = String((C.brand && C.brand.phone) || '01060594850').replace(/[^0-9+]/g, '');
    card.innerHTML = '<div class="bs-empty">الحجز الأونلاين مش متاح دلوقتي. '
      + '<a href="tel:' + tel + '">كلّمينا على التليفون</a> ونجزّي معاك الميعاد.</div>';
  });
})();

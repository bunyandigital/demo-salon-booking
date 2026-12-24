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
  var state = { svc: null, date: null, time: null };

  var wdShort = new Intl.DateTimeFormat('ar-EG', { weekday: 'short' });
  var wdLong = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });
  var mdLong = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' });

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
  var css = ''
    + '.bs{display:grid; gap:14px; min-width:0; width:100%; max-width:100%}'
    + '.bs *{box-sizing:border-box}'
    + '.bs>div{min-width:0; max-width:100%}'
    + '.bs-label{font-size:13px; font-weight:700; color:var(--plum,#6B3A4A); margin-bottom:6px; display:block}'
    + '.bs-chips{display:flex; flex-wrap:wrap; gap:8px; min-width:0}'
    + '.bs-chip{box-sizing:border-box; max-width:100%; border:1px solid var(--line,#E7DAD5); background:var(--surface,#fff); color:var(--ink,#2A2226);'
    + ' border-radius:14px; padding:9px 12px; font:inherit; font-size:13.5px; line-height:1.25; cursor:pointer; text-align:center}'
    + '.bs-chip b{display:block; font-size:13.5px}'
    + '.bs-chip span{display:block; font-size:11.5px; color:var(--muted,#7B6A70); margin-top:2px}'
    + '.bs-chip.on{background:var(--plum,#6B3A4A); border-color:var(--plum,#6B3A4A); color:#fff}'
    + '.bs-chip.on span{color:rgba(255,255,255,.8)}'
    + '.bs-chip:disabled{opacity:.45; cursor:default}'
    + '.bs-dates{display:flex; gap:8px; max-width:100%; overflow-x:auto; padding-bottom:4px; -webkit-overflow-scrolling:touch; scrollbar-width:none}'
    + '.bs-dates::-webkit-scrollbar{display:none}'
    + '.bs-dates .bs-chip{flex:0 0 auto; min-width:74px}'
    + '.bs-times{display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px}'
    + '@media(min-width:420px){.bs-times{grid-template-columns:repeat(4,1fr)}}'
    + '.bs-fields{display:grid; gap:10px}'
    + '.bs-in{width:100%; max-width:100%; border:1px solid var(--line,#E7DAD5); background:var(--surface,#fff); border-radius:12px;'
    + ' padding:12px 14px; font:inherit; font-size:15px; color:inherit}'
    + '.bs-in:focus{outline:2px solid rgba(107,58,74,.35); outline-offset:1px}'
    + '.bs-err{display:none; font-size:13px; color:#B03A48; background:#FDEEF0; border-radius:10px; padding:9px 12px}'
    + '.bs-err.show{display:block}'
    + '.bs-submit{width:100%; margin-top:2px}'
    + '.bs-prog{display:flex; gap:6px; margin:0 0 4px}'
    + '.bs-prog i{flex:1 1 0; height:4px; border-radius:99px; background:var(--line,#E7DAD5); transition:background .25s}'
    + '.bs-prog i.on{background:var(--plum,#6B3A4A)}'
    + '.bs-step{border-top:1px solid var(--line,#E7DAD5); padding-top:14px; display:grid; gap:10px}'
    + '.bs-step:first-of-type{border-top:0; padding-top:0}'
    + '.bs-h{display:flex; align-items:center; gap:9px; font-size:15.5px; font-weight:700; color:var(--plum,#6B3A4A); margin:0}'
    + '.bs-h b{flex:0 0 auto; width:26px; height:26px; border-radius:50%; background:var(--blush,#FBEFEA);'
    + ' color:var(--plum,#6B3A4A); font-size:13px; font-weight:700; display:grid; place-items:center}'
    + '.bs-step.done .bs-h b{background:var(--plum,#6B3A4A); color:#fff}'
    + '.bs-lockmsg{display:none; font-size:12.5px; color:var(--muted,#7B6A70); margin:0}'
    + '.bs-step.lock .bs-lockmsg{display:block}'
    + '.bs-step.lock .bs-chips,.bs-step.lock .bs-dates,.bs-step.lock .bs-times,.bs-step.lock .bs-fields{opacity:.4; pointer-events:none}'
    + '.bs-hint{font-size:12px; color:var(--muted,#7B6A70); text-align:center}'
    + '.bs-empty{font-size:13.5px; color:var(--muted,#7B6A70)}'
    + '.bs-ok{text-align:center; display:grid; gap:10px; justify-items:center}'
    + '.bs-ok .tick{width:56px; height:56px; border-radius:50%; background:#E8F5EC; color:#2E7D46;'
    + ' display:grid; place-items:center; font-size:26px}'
    + '.bs-ok h3{font-size:22px; margin:2px 0 0}'
    + '.bs-ok .code{font-weight:700; letter-spacing:1px; background:var(--blush,#FBEFEA); color:var(--plum,#6B3A4A);'
    + ' padding:7px 14px; border-radius:999px; font-size:15px}'
    + '.bs-ok .sum{font-size:13.5px; color:var(--muted,#7B6A70); line-height:1.7}'
    + '.bs-ok .acts{display:grid; gap:8px; width:100%; margin-top:4px}'
    + '.bs-ok .acts .btn{width:100%}'
    + '.bs-ok .again{background:none; border:0; color:var(--muted,#7B6A70); font:inherit; font-size:13px;'
    + ' text-decoration:underline; cursor:pointer; padding:6px}';

  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  /* ---- markup ---- */
  card.innerHTML = ''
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
    + '    </div>'
    + '  </section>'
    + '  <div class="bs-err" id="bsErr"></div>'
    + '  <button class="btn btn-main bs-submit" type="button" id="bsGo" disabled>تأكيد الحجز</button>'
    + '  <div class="bs-hint">الحجز مجاني والدفع في الصالون.</div>'
    + '</div>';

  var el = {
    svc: document.getElementById('bsSvc'),
    dates: document.getElementById('bsDates'),
    times: document.getElementById('bsTimes'),
    note: document.getElementById('bsTimesNote'),
    name: document.getElementById('bsName'),
    phone: document.getElementById('bsPhone'),
    err: document.getElementById('bsErr'),
    go: document.getElementById('bsGo'),
    wrap: document.getElementById('bsWrap')
  };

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

  function syncSteps() {
    var s1 = !!state.svc, s2 = s1 && !!state.date, s3 = s2 && state.time != null;
    setStep(1, false, s1);
    setStep(2, !s1, s2);
    setStep(3, !s2, s3);
    setStep(4, !s3, false);
    var nm = document.getElementById('bsName');
    var n = (s1 ? 1 : 0) + (s2 ? 1 : 0) + (s3 ? 1 : 0) + (nm && nm.value.trim().length >= 2 ? 1 : 0);
    Array.prototype.forEach.call(document.getElementById('bsProg').children, function (bar, idx) {
      bar.className = idx < n ? 'on' : '';
    });
  }

  function refreshGo() {
    var svc = currentSvc();
    var name = el.name.value.trim();
    var phone = el.phone.value.replace(/[^0-9]/g, '');
    el.go.disabled = !(svc && state.date && state.time != null && name.length >= 2 && /^01[0125][0-9]{8}$/.test(phone));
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

  function renderDates() {
    el.dates.innerHTML = '';
    dayList().forEach(function (d) {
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
  }

  function loadTimes() {
    el.times.innerHTML = '';
    el.note.hidden = true;
    var svc = currentSvc();
    if (!svc || !state.date) {
      el.note.textContent = 'اختاري الخدمة الأول عشان تبان المواعيد الفاضية.';
      el.note.hidden = false;
      return;
    }
    el.note.textContent = 'بنحمّل المواعيد…';
    el.note.hidden = false;
    get('/api/availability?date=' + encodeURIComponent(state.date) + '&service=' + encodeURIComponent(svc.id))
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
    var salon = (C.brand && C.brand.name) || 'الصالون';
    var msg = 'حجز ميعاد — ' + salon + '\n'
      + 'الاسم: ' + b.name + '\nالموبايل: ' + b.phone + '\n'
      + 'الخدمة: ' + b.service + ' (' + b.minutes + ' دقيقة)\n'
      + 'الميعاد: ' + when + '\nالسعر: ' + b.price + ' ج.م\n'
      + 'رقم الحجز: ' + body.code;
    var waNum = String((C.brand && C.brand.whatsapp) || '').replace(/[^0-9]/g, '');

    card.innerHTML = ''
      + '<div class="bs-ok">'
      + '  <div class="tick">✓</div>'
      + '  <h3>تم الحجز</h3>'
      + '  <div class="code">' + body.code + '</div>'
      + '  <div class="sum">' + b.service + ' · ' + when + '<br>' + b.minutes + ' دقيقة · ' + b.price + ' ج.م</div>'
      + '  <div class="acts">'
      + '    <a class="btn btn-main" target="_blank" rel="noopener" href="https://wa.me/' + waNum + '?text=' + encodeURIComponent(msg) + '">ابعتي الحجز على واتساب</a>'
      + '    <button class="again" type="button" id="bsAgain">احجزي ميعاد تاني</button>'
      + '  </div>'
      + '</div>';
    document.getElementById('bsAgain').addEventListener('click', function () {
      state = { svc: null, date: null, time: null };
      location.reload();
    });
    refreshNext();
  }

  syncSteps();

  el.go.addEventListener('click', function () {
    var svc = currentSvc();
    var name = el.name.value.trim();
    var phone = el.phone.value.replace(/[^0-9]/g, '');
    if (name.length < 2) { fail('اكتبي اسمك من فضلك.'); return; }
    if (!/^01[0125][0-9]{8}$/.test(phone)) { fail('رقم الموبايل لازم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.'); return; }
    clearErr();
    el.go.disabled = true;
    var old = el.go.textContent;
    el.go.textContent = 'بنحجز…';
    post('/api/book', { service: svc.id, date: state.date, start: state.time, name: name, phone: phone })
      .then(function (res) {
        if (res.status === 201) { success(res.body); return; }
        el.go.textContent = old;
        if (res.status === 409) {
          fail('الميعاد ده اتحجز قبله بلحظة — اختاري ميعاد تاني.');
          state.time = null; loadTimes(); refreshGo(); return;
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

  function refreshNext() {
    var target = document.getElementById('nextSlot');
    if (!target || !services.length) return;
    var list = dayList(), i = 0;
    (function next() {
      if (i >= list.length) { target.textContent = 'كل المواعيد محجوزة'; return; }
      var d = list[i++];
      if (isClosed(d)) return next();
      get('/api/availability?date=' + keyOf(d) + '&service=' + services[0].id)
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
      card.innerHTML = '<div class="bs-empty">الحجز متوقف مؤقتًا. كلّمينا على واتساب.</div>';
      return;
    }

    services.forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bs-chip';
      b.innerHTML = '<b>' + s.name + '</b><span>' + s.dur + ' د · ' + s.price + ' ج.م</span>';
      b.addEventListener('click', function () {
        state.svc = s.id; state.time = null;
        Array.prototype.forEach.call(el.svc.children, function (c2) { c2.className = 'bs-chip'; });
        b.className = 'bs-chip on';
        clearErr();
        if (!state.date) {
          var first = null, list = dayList();
          for (var i = 0; i < list.length; i++) if (!isClosed(list[i])) { first = list[i]; break; }
          if (first) state.date = keyOf(first);
          renderDates();
        }
        loadTimes();
        syncSteps();
        refreshGo();
      });
      el.svc.appendChild(b);
    });

    renderDates();
    refreshNext();
  }).catch(function () {
    var wa = String((C.brand && C.brand.whatsapp) || '201060594850').replace(/[^0-9]/g, '');
    card.innerHTML = '<div class="bs-empty">الحجز الأونلاين مش متاح دلوقتي. '
      + '<a href="https://wa.me/' + wa + '">كلّمينا على واتساب</a> ونجزّي معاك الميعاد.</div>';
  });
})();
/* pick the first service by default so times show straight away */
(function () {
  var tries = 0;
  var t = setInterval(function () {
    var box = document.getElementById('bsSvc');
    if (box && box.children.length) {
      var on = box.querySelector('.bs-chip.on');
      if (!on) box.children[0].click();
      clearInterval(t);
    }
    if (++tries > 60) clearInterval(t);
  }, 200);
})();

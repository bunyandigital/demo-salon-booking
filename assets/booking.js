/* ===== Booking widget backed by the Cloudflare Worker API =====
   Availability and bookings live in D1, so a slot taken on one phone is gone
   for everybody else. No localStorage for availability. */
(function () {
  var box = document.getElementById('svcOpts');
  if (!box) return;

  var API = (document.currentScript && document.currentScript.getAttribute('data-api')) || '';
  var C = window.SALON || {};
  var B = C.booking || {};
  var cfg = null;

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

  var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function label12(m) {
    var h = Math.floor(m / 60), mm = m % 60, ap = h < 12 ? 'ص' : 'م', hh = h % 12;
    if (hh === 0) hh = 12;
    return hh + ':' + pad(mm) + ' ' + ap;
  }
  var wdShort = new Intl.DateTimeFormat('ar-EG', { weekday: 'short' });
  var wdLong = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });
  var mdLong = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' });
  var mdShort = new Intl.DateTimeFormat('ar-EG', { month: 'short' });

  var state = { svc: null, date: null, time: null, slots: [] };
  var services = [], days = [], step = 30;

  var dateRow = document.getElementById('dateRow');
  var timeRow = document.getElementById('timeRow');
  var timeEmpty = document.getElementById('timeEmpty');
  var toStep3 = document.getElementById('toStep3');
  var err = document.getElementById('formErr');

  function fail(msg) { err.textContent = msg; err.className = 'err show'; }
  function clearErr() { err.className = 'err'; }

  function currentSvc() {
    for (var i = 0; i < services.length; i++) if (services[i].id === state.svc) return services[i];
    return null;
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

  function isClosed(d) {
    if (!cfg || !cfg.hours) return false;
    return !cfg.hours[String(d.getDay())];
  }

  function renderDates() {
    dateRow.innerHTML = '';
    dayList().forEach(function (d) {
      var k = keyOf(d), closed = isClosed(d);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'date' + (state.date === k ? ' on' : '') + (closed ? ' off' : '');
      b.disabled = closed;
      b.innerHTML = '<b>' + wdShort.format(d) + '</b><span>' + d.getDate() + ' ' + mdShort.format(d) + '</span>';
      if (!closed) {
        b.addEventListener('click', function () {
          state.date = k; state.time = null;
          renderDates(); loadTimes();
        });
      }
      dateRow.appendChild(b);
    });
  }

  function loadTimes() {
    var svc = currentSvc();
    timeRow.innerHTML = '';
    toStep3.disabled = true;
    if (!svc || !state.date) { timeEmpty.hidden = true; return; }
    timeEmpty.textContent = 'بنحمّل المواعيد…';
    timeEmpty.hidden = false;

    get('/api/availability?date=' + encodeURIComponent(state.date) + '&service=' + encodeURIComponent(svc.id))
      .then(function (res) {
        state.slots = res.slots || [];
        if (!state.slots.length) {
          timeEmpty.textContent = res.closed ? 'الصالون مقفول في اليوم ده.' : 'مفيش مواعيد فاضية في اليوم ده، جرّبي يوم تاني.';
          timeEmpty.hidden = false;
          return;
        }
        timeEmpty.hidden = true;
        state.slots.forEach(function (t) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'time' + (state.time === t ? ' on' : '');
          b.textContent = label12(t);
          b.addEventListener('click', function () {
            state.time = t;
            loadTimes();
            toStep3.disabled = false;
          });
          timeRow.appendChild(b);
        });
      })
      .catch(function () {
        timeEmpty.textContent = 'مش قادرين نجيب المواعيد دلوقتي. جرّبي تاني.';
        timeEmpty.hidden = false;
      });
  }

  function goStep(n) {
    document.querySelectorAll('.step').forEach(function (el) {
      el.hidden = el.getAttribute('data-step') !== String(n);
    });
    document.querySelectorAll('#steps div').forEach(function (el) {
      var s = parseInt(el.getAttribute('data-s'), 10);
      el.className = s === n ? 'on' : (s < n ? 'done' : '');
    });
    if (n === 2) { renderDates(); loadTimes(); }
    if (n === 3) fillSummary();
  }

  function fillSummary() {
    var svc = currentSvc();
    var d = new Date(state.date + 'T00:00:00');
    document.getElementById('sumBox').innerHTML =
      '<div><span>الخدمة</span><b>' + svc.name + '</b></div>' +
      '<div><span>الميعاد</span><b>' + wdLong.format(d) + ' ' + mdLong.format(d) + ' · ' + label12(state.time) + '</b></div>' +
      '<div><span>المدة</span><b>' + svc.dur + ' دقيقة</b></div>' +
      '<div><span>السعر</span><b>' + svc.price + ' ج.م</b></div>';
  }

  document.getElementById('toStep2').addEventListener('click', function () { goStep(2); });
  document.getElementById('back1').addEventListener('click', function () { goStep(1); });
  document.getElementById('toStep3').addEventListener('click', function () { goStep(3); });
  document.getElementById('back2').addEventListener('click', function () { goStep(2); });

  document.querySelectorAll('.pick').forEach(function (btn) {
    if (btn.tagName === 'A') return;
    btn.addEventListener('click', function () {
      var card = btn.closest('.svc');
      var id = card.getAttribute('data-id');
      state.svc = id; state.time = null;
      var input = box.querySelector('input[value="' + id + '"]');
      if (input) input.checked = true;
      document.getElementById('toStep2').disabled = false;
      goStep(2);
      document.getElementById('booking').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  document.getElementById('confirm').addEventListener('click', function () {
    var name = document.getElementById('fName').value.trim();
    var phone = document.getElementById('fPhone').value.replace(/\s|-/g, '');
    var note = document.getElementById('fNote').value.trim();
    var svc = currentSvc();
    if (name.length < 2) { fail('اكتبي اسمك من فضلك.'); return; }
    if (!/^01[0125][0-9]{8}$/.test(phone)) { fail('رقم الموبايل لازم يبقى 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.'); return; }
    clearErr();

    var btn = document.getElementById('confirm');
    btn.disabled = true;

    post('/api/book', { service: svc.id, date: state.date, start: state.time, name: name, phone: phone, note: note })
      .then(function (res) {
        btn.disabled = false;
        if (res.status === 409) {
          fail('الميعاد ده اتحجز في نفس اللحظة — اختاري ميعاد تاني.');
          goStep(2); loadTimes(); return;
        }
        if (res.status !== 201) { fail('مش قادرين نسجل الحجز دلوقتي. جرّبي تاني أو كلّمينا على واتساب.'); return; }

        var b = res.body.booking;
        var d = new Date(b.date + 'T00:00:00');
        var when = wdLong.format(d) + ' ' + mdLong.format(d) + ' · ' + label12(b.start);
        document.getElementById('codeBox').textContent = res.body.code;
        document.getElementById('okSum').innerHTML =
          b.service + ' · ' + when + '<br>' + b.minutes + ' دقيقة · ' + b.price + ' ج.م<br>' + b.name + ' · ' + b.phone;

        var salon = (C.brand && C.brand.name) || 'الصالون';
        var msg = 'حجز ميعاد — ' + salon + '\n' +
          'الاسم: ' + b.name + '\nالموبايل: ' + b.phone + '\n' +
          'الخدمة: ' + b.service + ' (' + b.minutes + ' دقيقة)\n' +
          'الميعاد: ' + when + '\nالسعر: ' + b.price + ' ج.م\n' +
          'رقم الحجز: ' + res.body.code + (note ? '\nملاحظات: ' + note : '');
        var waNum = String((C.brand && C.brand.whatsapp) || '').replace(/[^0-9]/g, '');
        document.getElementById('waSend').setAttribute('href', 'https://wa.me/' + waNum + '?text=' + encodeURIComponent(msg));
        goStep(4);
        refreshNext();
      })
      .catch(function () {
        btn.disabled = false;
        fail('مش قادرين نسجل الحجز دلوقتي. جرّبي تاني أو كلّمينا على واتساب.');
      });
  });

  document.getElementById('again').addEventListener('click', function () {
    state.svc = null; state.date = null; state.time = null;
    document.querySelectorAll('input[name="svc"]').forEach(function (i) { i.checked = false; });
    document.getElementById('fName').value = '';
    document.getElementById('fPhone').value = '';
    document.getElementById('fNote').value = '';
    document.getElementById('toStep2').disabled = true;
    goStep(1);
  });

  function refreshNext() {
    var el = document.getElementById('nextSlot');
    if (!el || !services.length) return;
    var list = dayList(), i = 0;
    (function next() {
      if (i >= list.length) { el.textContent = 'كل المواعيد محجوزة'; return; }
      var d = list[i++];
      if (isClosed(d)) return next();
      get('/api/availability?date=' + keyOf(d) + '&service=' + services[0].id)
        .then(function (r) {
          if (r.slots && r.slots.length) {
            var when = i === 1 ? 'اليوم' : (i === 2 ? 'غدًا' : wdLong.format(d));
            el.textContent = when + ' · ' + label12(r.slots[0]);
          } else next();
        })
        .catch(function () { el.textContent = '—'; });
    })();
  }

  /* ---- boot ---- */
  get('/api/config').then(function (c) {
    cfg = c;
    step = c.slotStep || 30;
    days = c.daysAhead || 14;
    services = (c.services || []).map(function (s) {
      return { id: s.id, name: s.name, dur: s.minutes, price: s.price };
    });
    if (!services.length) throw new Error('no services');

    if (c.enabled === false) {
      var card = document.querySelector('.book-card');
      if (card) {
        card.innerHTML = '<div class="empty" style="display:block">الحجز متوقف مؤقتًا. كلّمينا على واتساب لحجز ميعاد.' +
          '<div class="nav-row"><a class="btn btn-main" href="https://wa.me/' +
          String((C.brand && C.brand.whatsapp) || '').replace(/[^0-9]/g, '') + '" target="_blank" rel="noopener">كلّمينا على واتساب</a></div></div>';
      }
      return;
    }

    services.forEach(function (s) {
      var lab = document.createElement('label');
      lab.className = 'opt';
      lab.innerHTML = '<input type="radio" name="svc" value="' + s.id + '">' +
        '<span class="grow">' + s.name + '<br><span class="m">' + s.dur + ' دقيقة · ' + s.price + ' ج.م</span></span>';
      box.appendChild(lab);
    });
    box.addEventListener('change', function (e) {
      state.svc = e.target.value;
      state.time = null;
      document.getElementById('toStep2').disabled = false;
    });

    renderDates();
    refreshNext();
  }).catch(function () {
    var ns = document.getElementById('nextSlot');
    if (ns) ns.textContent = 'الحجز مش متاح دلوقتي';
  });
})();

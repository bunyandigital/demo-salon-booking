/* ===== Hamsa booking widget =====
   Availability comes from content/salon.json (hours, closed days, slot length,
   booking on/off) and from the services list, so whatever the owner changes in
   the admin is what customers can book. Confirming opens WhatsApp with the
   request pre-filled. */
(function () {
  var box = document.getElementById('svcOpts');
  if (!box) return;

  var C = window.SALON || {};
  var B = C.booking || {};
  var KEY = 'hamsa.bookings.v1';
  var STEP_MIN = parseInt(B.slot_minutes, 10) || 30;
  var DAYS = parseInt(B.days_ahead, 10) || 14;

  var DAYIDX = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  var OPEN = {};
  (C.hours || []).forEach(function (h) {
    var d = DAYIDX[String(h.day).toLowerCase()];
    if (d === undefined) return;
    if (h.closed === true) { OPEN[d] = null; return; }
    var o = toMin(h.open), c = toMin(h.close);
    if (o === null || c === null || c <= o) { OPEN[d] = null; return; }
    OPEN[d] = [o, c];
  });

  function toMin(v) {
    var p = String(v == null ? '' : v).split(':');
    var h = parseInt(p[0], 10), m = parseInt(p[1], 10) || 0;
    if (isNaN(h)) return null;
    return h * 60 + m;
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function hhmm(m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function label12(m) {
    var h = Math.floor(m / 60), mm = m % 60;
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + pad(mm) + ' ' + suffix;
  }

  /* ---- stored bookings (this browser only) ---- */
  var mem = [];
  try { var raw = localStorage.getItem(KEY); if (raw) mem = JSON.parse(raw) || []; } catch (e) { mem = []; }
  function save(b) { mem.push(b); try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} }
  function bookingsOn(k) {
    return mem.filter(function (b) { return b.date === k; }).map(function (b) {
      return { start: toMin(b.start), end: toMin(b.start) + b.dur };
    });
  }

  function openFor(d) { return OPEN[d.getDay()] || null; }

  function slotsFor(d, dur) {
    var w = openFor(d);
    if (!w) return [];
    var k = keyOf(d), busy = bookingsOn(k), out = [];
    var now = new Date(), today = keyOf(now) === k, nowMin = now.getHours() * 60 + now.getMinutes();
    for (var t = w[0]; t + dur <= w[1]; t += STEP_MIN) {
      var free = true;
      for (var i = 0; i < busy.length; i++) {
        if (t < busy[i].end && t + dur > busy[i].start) { free = false; break; }
      }
      if (today && t <= nowMin + 60) free = false;
      if (free) out.push(t);
    }
    return out;
  }

  function dayList() {
    var list = [], base = new Date();
    base.setHours(0, 0, 0, 0);
    for (var i = 0; i < DAYS; i++) {
      var d = new Date(base.getTime());
      d.setDate(base.getDate() + i);
      list.push(d);
    }
    return list;
  }

  var wdShort = new Intl.DateTimeFormat('ar-EG', { weekday: 'short' });
  var wdLong = new Intl.DateTimeFormat('ar-EG', { weekday: 'long' });
  var mdLong = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long' });
  var mdShort = new Intl.DateTimeFormat('ar-EG', { month: 'short' });

  /* ---- services: from the content file, else from the rendered cards ---- */
  var services = [];
  if (C.services && C.services.length) {
    C.services.forEach(function (s) {
      services.push({ id: s.id, name: s.name, dur: parseInt(s.minutes, 10) || 45, price: parseInt(s.price, 10) || 0 });
    });
  } else {
    document.querySelectorAll('#svcGrid .svc, [data-services] .svc').forEach(function (el) {
      services.push({
        id: el.getAttribute('data-id'), name: el.getAttribute('data-name'),
        dur: parseInt(el.getAttribute('data-dur'), 10), price: parseInt(el.getAttribute('data-price'), 10)
      });
    });
  }

  /* ---- booking switched off by the owner ---- */
  if (B.enabled === false) {
    var card = document.querySelector('.book-card');
    if (card) {
      card.innerHTML = '<div class="empty" style="display:block">' +
        (B.closed_note || 'الحجز متوقف مؤقتًا. كلّمينا على واتساب لحجز ميعاد.') +
        '<div class="nav-row"><a class="btn btn-main" href="https://wa.me/' +
        String((C.brand && C.brand.whatsapp) || '').replace(/[^0-9]/g, '') + '" target="_blank" rel="noopener">كلّمينا على واتساب</a></div></div>';
    }
    var ns = document.getElementById('nextSlot');
    if (ns) ns.textContent = 'الحجز متوقف مؤقتًا';
    return;
  }

  var state = { svc: null, date: null, time: null };
  var svcOpts = box;

  services.forEach(function (s) {
    var lab = document.createElement('label');
    lab.className = 'opt';
    lab.innerHTML = '<input type="radio" name="svc" value="' + s.id + '">' +
      '<span class="grow">' + s.name + '<br><span class="m">' + s.dur + ' دقيقة · ' + s.price + ' ج.م</span></span>';
    svcOpts.appendChild(lab);
  });

  svcOpts.addEventListener('change', function (e) {
    state.svc = e.target.value;
    state.time = null;
    document.getElementById('toStep2').disabled = false;
  });

  var dateRow = document.getElementById('dateRow');
  var timeRow = document.getElementById('timeRow');
  var timeEmpty = document.getElementById('timeEmpty');
  var toStep3 = document.getElementById('toStep3');

  function currentSvc() {
    for (var i = 0; i < services.length; i++) if (services[i].id === state.svc) return services[i];
    return null;
  }

  function renderDates() {
    var svc = currentSvc();
    if (!svc) return;
    dateRow.innerHTML = '';
    dayList().forEach(function (d) {
      var k = keyOf(d);
      var b = document.createElement('button');
      b.type = 'button';
      var closed = !openFor(d);
      b.className = 'date' + (state.date === k ? ' on' : '') + (closed ? ' off' : '');
      b.disabled = closed;
      b.innerHTML = '<b>' + wdShort.format(d) + '</b><span>' + d.getDate() + ' ' + mdShort.format(d) + '</span>';
      if (!closed) {
        b.addEventListener('click', function () {
          state.date = k; state.time = null;
          renderDates(); renderTimes();
        });
      }
      dateRow.appendChild(b);
    });
  }

  function renderTimes() {
    var svc = currentSvc();
    timeRow.innerHTML = '';
    toStep3.disabled = true;
    if (!svc || !state.date) { timeEmpty.hidden = true; return; }
    var d = new Date(state.date + 'T00:00:00');
    var slots = slotsFor(d, svc.dur);
    if (!slots.length) { timeEmpty.hidden = false; return; }
    timeEmpty.hidden = true;
    slots.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'time' + (state.time === t ? ' on' : '');
      b.textContent = label12(t);
      b.addEventListener('click', function () {
        state.time = t;
        renderTimes();
        toStep3.disabled = false;
      });
      timeRow.appendChild(b);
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
    if (n === 2) { renderDates(); renderTimes(); }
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
      state.svc = id;
      state.time = null;
      var input = svcOpts.querySelector('input[value="' + id + '"]');
      if (input) input.checked = true;
      document.getElementById('toStep2').disabled = false;
      goStep(2);
      document.getElementById('booking').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  var err = document.getElementById('formErr');
  function fail(msg) { err.textContent = msg; err.className = 'err show'; }

  document.getElementById('confirm').addEventListener('click', function () {
    var name = document.getElementById('fName').value.trim();
    var phone = document.getElementById('fPhone').value.replace(/\s|-/g, '');
    var note = document.getElementById('fNote').value.trim();
    var svc = currentSvc();
    if (name.length < 2) { fail('اكتبي اسمك من فضلك.'); return; }
    if (!/^01[0125][0-9]{8}$/.test(phone)) { fail('رقم الموبايل لازم يبقى 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.'); return; }
    var d = new Date(state.date + 'T00:00:00');
    if (slotsFor(d, svc.dur).indexOf(state.time) === -1) {
      fail('الميعاد ده اتحجز في نفس اللحظة — اختاري ميعاد تاني.');
      goStep(2); renderTimes(); return;
    }
    err.className = 'err';

    var code = 'HM-' + (1000 + Math.floor(Math.random() * 9000));
    save({ code: code, date: state.date, start: hhmm(state.time), dur: svc.dur, service: svc.name, name: name, phone: phone, note: note });

    var when = wdLong.format(d) + ' ' + mdLong.format(d) + ' · ' + label12(state.time);
    document.getElementById('codeBox').textContent = code;
    document.getElementById('okSum').innerHTML =
      svc.name + ' · ' + when + '<br>' + svc.dur + ' دقيقة · ' + svc.price + ' ج.م<br>' + name + ' · ' + phone;

    var salon = (C.brand && C.brand.name) || 'الصالون';
    var msg = 'حجز ميعاد — ' + salon + '\n' +
      'الاسم: ' + name + '\n' +
      'الموبايل: ' + phone + '\n' +
      'الخدمة: ' + svc.name + ' (' + svc.dur + ' دقيقة)\n' +
      'الميعاد: ' + when + '\n' +
      'السعر: ' + svc.price + ' ج.م\n' +
      'رقم الحجز: ' + code +
      (note ? '\nملاحظات: ' + note : '');
    var waNum = String((C.brand && C.brand.whatsapp) || '').replace(/[^0-9]/g, '');
    var send = document.getElementById('waSend');
    if (send) send.setAttribute('href', 'https://wa.me/' + waNum + '?text=' + encodeURIComponent(msg));

    goStep(4);
    refreshNext();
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
    if (!el) return;
    var dur = services.length ? services[0].dur : 45;
    var list = dayList();
    for (var i = 0; i < list.length; i++) {
      var slots = slotsFor(list[i], dur);
      if (slots.length) {
        var d = list[i];
        var when = i === 0 ? 'اليوم' : (i === 1 ? 'غدًا' : wdLong.format(d));
        el.textContent = when + ' · ' + label12(slots[0]);
        return;
      }
    }
    el.textContent = 'كل المواعيد محجوزة';
  }

  refreshNext();
  renderDates();
  renderTimes();
})();

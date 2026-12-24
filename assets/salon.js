/* ===== Hamsa content loader =====
   Reads content/salon.json (the file the salon owner edits in the admin)
   and applies it to the page before the booking widget runs. */
(function () {
  function pull(file) {
    try {
      var x = new XMLHttpRequest();
      x.open('GET', 'content/' + file + '?_=' + new Date().getTime(), false);
      x.send(null);
      if (x.status === 200 || x.status === 0) return JSON.parse(x.responseText);
    } catch (e) {}
    return null;
  }

  var C = {};
  var brand = pull('brand.json');
  var pages = pull('pages.json');
  var services = pull('services.json');
  var gallery = pull('gallery.json');
  var hours = pull('hours.json');
  var booking = pull('booking.json');
  if (!brand && !pages && !services) return;

  ['brand', 'home'].forEach(function (k) { if (brand && brand[k]) C[k] = brand[k]; });
  ['services_page', 'about_page', 'gallery_page', 'contact_page', 'footer'].forEach(function (k) {
    if (pages && pages[k]) C[k] = pages[k];
  });
  /* content edited in the dashboard lives in the API; the repo JSON is the fallback */
  var live = window.__salonContent || null;
  C.services = (live && live.services && live.services.length ? live.services : services) || [];
  C.gallery = (live && live.gallery && live.gallery.length ? live.gallery : gallery) || [];
  C.hours = hours || [];
  C.booking = booking || {};
  window.SALON = C;

  function s(v) { return typeof v === 'string' ? v.replace(/^\s+|\s+$/g, '') : ''; }
  function rel(p) { p = s(p); return p ? p.replace(/^\/+/, '') : ''; }

  document.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.parentNode || t.dataset.ph) return;
    var d = document.createElement('div');
    d.dataset.ph = '1';
    d.style.cssText = 'display:flex;align-items:center;justify-content:center;background:#F0E7E4;color:#9A8A8F;font-size:12px;min-height:70px;width:100%';
    d.textContent = 'مفيش صورة';
    t.parentNode.replaceChild(d, t);
  }, true);
  function num(v, d) { var n = parseFloat(v); return isNaN(n) ? d : n; }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function get(path) {
    return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, C);
  }

  /* ---- plain text fields ---- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-cms]'), function (el) {
    var v = get(el.getAttribute('data-cms'));
    if (typeof v === 'string' && s(v)) el.innerHTML = v;
  });

  /* ---- image fields ---- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-cms-src]'), function (el) {
    var v = rel(get(el.getAttribute('data-cms-src')));
    if (v) { el.src = v; el.removeAttribute('srcset'); }
  });

  /* ---- logo (falls back to the letter mark) ---- */
  var logoBox = document.querySelector('[data-logo]');
  if (logoBox) {
    var logo = rel(C.brand && C.brand.logo);
    if (logo) logoBox.innerHTML = '<img src="' + logo + '" alt="' + esc(C.brand.name || '') + '">';
  }

  /* ---- contact links ---- */
  var wa = s(C.brand && C.brand.whatsapp).replace(/[^0-9]/g, '');
  var tel = s(C.brand && C.brand.phone);
  Array.prototype.forEach.call(document.querySelectorAll('[data-wa-link]'), function (a) {
    if (wa) a.setAttribute('href', 'https://wa.me/' + wa);
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-phone-link]'), function (a) {
    if (tel) a.setAttribute('href', 'tel:' + tel.replace(/[^0-9+]/g, ''));
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-map-link]'), function (a) {
    if (s(C.brand && C.brand.map_url)) a.setAttribute('href', C.brand.map_url);
  });

  /* ---- opening hours ---- */
  var DAYNAME = { sun: 'الأحد', mon: 'الاثنين', tue: 'الثلاثاء', wed: 'الأربعاء', thu: 'الخميس', fri: 'الجمعة', sat: 'السبت' };
  function clock(t) {
    var p = s(t).split(':'); var h = parseInt(p[0], 10); var m = parseInt(p[1], 10) || 0;
    if (isNaN(h)) return s(t);
    var ap = h < 12 ? 'ص' : 'م'; var hh = h % 12; if (hh === 0) hh = 12;
    return hh + (m ? ':' + ('0' + m).slice(-2) : '') + ' ' + ap;
  }
  if (C.hours && C.hours.length) {
    var rows = '';
    C.hours.forEach(function (h) {
      var closed = h.closed === true;
      rows += '<dt>' + esc(DAYNAME[s(h.day).toLowerCase()] || h.label || h.day) + '</dt><dd>' +
        (closed ? '<span style="color:#B03A48">مقفول</span>' : esc(clock(h.open)) + ' – ' + esc(clock(h.close))) + '</dd>';
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-hours]'), function (dl) { dl.innerHTML = rows; });

    var open = C.hours.filter(function (h) { return h.closed !== true; });
    var sum = document.querySelector('[data-hours-summary]');
    if (sum && open.length) {
      sum.textContent = clock(open[0].open) + ' – ' + clock(open[0].close);
    }
    var fri = C.hours.filter(function (h) { return s(h.day).toLowerCase() === 'fri'; })[0];
    var friEl = document.querySelector('[data-hours-fri]');
    if (friEl && fri) friEl.textContent = fri.closed === true ? 'مقفول' : clock(fri.open) + ' – ' + clock(fri.close);
  }

  /* ---- services ---- */
  var SVC_IMG = {
    haircut: '/images/hair-bob.webp',
    color: '/images/hair-color.webp',
    keratin: '/images/hair-updo.webp',
    makeup: '/images/makeup-portrait.webp',
    nails: '/images/nails-art.webp',
    facial: '/images/skin-mask.webp',
    blowdry: '/images/hair-blow.webp',
    bride: '/images/hair-updo.webp'
  };
  function svcImage(sv, i) {
    if (sv.image) return sv.image.indexOf('http') === 0 ? sv.image : rel(sv.image);
    if (SVC_IMG[sv.id]) return rel(SVC_IMG[sv.id]);
    if (C.gallery && C.gallery.length) {
      var g = C.gallery[i % C.gallery.length];
      if (g && g.image) return g.image.indexOf('http') === 0 ? g.image : rel(g.image);
    }
    return '';
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-services]'), function (grid) {
    if (!C.services || !C.services.length) return;
    var limit = parseInt(grid.getAttribute('data-limit'), 10) || C.services.length;
    var html = '';
    C.services.slice(0, limit).forEach(function (sv, i) {
      var img = svcImage(sv, i);
      html += '<article class="svc" data-id="' + esc(sv.id) + '" data-name="' + esc(sv.name) +
        '" data-dur="' + num(sv.minutes, 45) + '" data-price="' + num(sv.price, 0) + '">' +
        '<div class="svc-media">' + (img
          ? '<img src="' + esc(img) + '" alt="' + esc(sv.name) + '" loading="lazy">'
          : '<span class="mono">' + esc(sv.name.charAt(0)) + '</span>') + '</div>' +
        '<div class="svc-body">' +
          '<div class="svc-top"><h3>' + esc(sv.name) + '</h3>' +
            '<span class="dur">' + num(sv.minutes, 45) + ' دقيقة</span></div>' +
          '<p>' + esc(sv.desc) + '</p>' +
          '<div class="svc-foot"><div class="price">' + num(sv.price, 0) + ' <small>ج.م</small></div>' +
            '<a class="pick" href="contact.html#booking">احجزي</a></div>' +
        '</div></article>';
    });
    grid.innerHTML = html;
  });

  /* ---- gallery ---- */
  Array.prototype.forEach.call(document.querySelectorAll('[data-gallery]'), function (box) {
    if (!C.gallery || !C.gallery.length) return;
    var limit = parseInt(box.getAttribute('data-limit'), 10) || C.gallery.length;
    var html = '';
    C.gallery.slice(0, limit).forEach(function (g) {
      var src = rel(g.image);
      if (!src) return;
      html += '<figure><a href="' + src + '" data-lb><img src="' + src + '" alt="' + esc(g.caption) +
        '" loading="lazy" width="600" height="600"></a><figcaption>' + esc(g.caption) + '</figcaption></figure>';
    });
    box.innerHTML = html;
  });

  /* ---- lightbox ---- */
  var lb = document.getElementById('lb');
  if (lb) {
    var lbImg = document.getElementById('lbImg');
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[data-lb]') : null;
      if (!a) return;
      e.preventDefault();
      lbImg.src = a.getAttribute('href');
      lbImg.alt = a.querySelector('img') ? a.querySelector('img').alt : '';
      lb.classList.add('on');
    });
    lb.addEventListener('click', function () { lb.classList.remove('on'); });
  }


  function mins(v) {
    var p = String(v == null ? '' : v).split(':');
    var h = parseInt(p[0], 10), m = parseInt(p[1], 10) || 0;
    if (isNaN(h)) return null;
    return h * 60 + m;
  }
  function clock12(m) {
    var h = Math.floor(m / 60), mm = m % 60, ap = h < 12 ? 'ص' : 'م', hh = h % 12;
    if (hh === 0) hh = 12;
    return hh + ':' + ('0' + mm).slice(-2) + ' ' + ap;
  }

  /* ---- next free slot on the home page (the full widget lives on contact.html) ---- */
  var nextEl = document.getElementById('nextSlot');
  if (nextEl && !document.getElementById('svcOpts')) {
    var B = C.booking || {};
    if (B.enabled === false) {
      nextEl.textContent = 'الحجز متوقف مؤقتًا';
    } else {
      var DAYIDX = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
      var STEPM = parseInt(B.slot_minutes, 10) || 30;
      var AHEAD = parseInt(B.days_ahead, 10) || 14;
      var openMap = {};
      (C.hours || []).forEach(function (h) {
        var d = DAYIDX[String(h.day).toLowerCase()];
        if (d === undefined) return;
        if (h.closed === true) { openMap[d] = null; return; }
        var o = mins(h.open), c = mins(h.close);
        openMap[d] = (o === null || c === null || c <= o) ? null : [o, c];
      });
      var dur = (C.services && C.services[0] && parseInt(C.services[0].minutes, 10)) || 45;
      var base = new Date(); base.setHours(0, 0, 0, 0);
      var now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
      var found = '';
      for (var di = 0; di < AHEAD && !found; di++) {
        var d2 = new Date(base.getTime()); d2.setDate(base.getDate() + di);
        var w = openMap[d2.getDay()];
        if (!w) continue;
        for (var t = w[0]; t + dur <= w[1]; t += STEPM) {
          if (di === 0 && t <= nowMin + 60) continue;
          var when = di === 0 ? 'اليوم' : (di === 1 ? 'غدًا' : new Intl.DateTimeFormat('ar-EG', { weekday: 'long' }).format(d2));
          found = when + ' · ' + clock12(t);
          break;
        }
      }
      nextEl.textContent = found || 'كل المواعيد محجوزة';
    }
  }

  /* ---- footer year ---- */
  var yr = document.getElementById('yr');
  if (yr) yr.textContent = new Date().getFullYear();

  /* ---- keep structured data in step with the page ---- */
  var ld = document.querySelector('script[type="application/ld+json"]');
  if (ld) {
    try {
      var j = JSON.parse(ld.textContent);
      if (s(C.brand && C.brand.name)) j.name = C.brand.name;
      if (tel) j.telephone = tel;
      if (s(C.brand && C.brand.address) && j.address) j.address.streetAddress = C.brand.address;
      ld.textContent = JSON.stringify(j);
    } catch (e) {}
  }
})();

/* ---- mobile nav toggle ---- */
(function () {
  function boot() {
    var bar = document.querySelector('.top-in') || document.querySelector('.top');
    var nav = document.querySelector('.top .nav') || document.querySelector('.nav');
    if (!bar || !nav || document.querySelector('.nav-toggle')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'nav-toggle';
    b.setAttribute('aria-label', 'القائمة');
    b.setAttribute('aria-expanded', 'false');
    b.innerHTML = '<span></span><span></span><span></span>';
    bar.insertBefore(b, nav);
    function close() { nav.classList.remove('open'); b.classList.remove('on'); b.setAttribute('aria-expanded', 'false'); }
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = nav.classList.toggle('open');
      b.classList.toggle('on', open);
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.addEventListener('click', function (e) { if (e.target.tagName === 'A') close(); });
    document.addEventListener('click', function (e) { if (!nav.contains(e.target) && !b.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

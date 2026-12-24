/* Before/after section: drag slider, treatment filter, consent-gated cases. */
(function () {
  var root = document.getElementById('baBox');
  if (!root) return;
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function buildCase(c) {
    var fig = document.createElement('figure');
    fig.className = 'ba-case';
    fig.setAttribute('data-treatment', c.treatment);
    fig.innerHTML =
      '<div class="ba-frame" role="group" aria-label="صورة قبل وبعد">' +
        '<img class="ba-img ba-before" src="' + esc(c.imgBefore || c.img) + '" alt="قبل — صورة توضيحية" loading="lazy">' +
        '<img class="ba-img ba-after" src="' + esc(c.imgAfter || c.img) + '" alt="بعد — صورة توضيحية" loading="lazy">' +
        '<span class="ba-tag ba-tag-before">قبل</span>' +
        '<span class="ba-tag ba-tag-after">بعد</span>' +
        '<div class="ba-handle" tabindex="0" role="slider" aria-label="اسحب لمقارنة قبل وبعد" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">' +
          '<span class="ba-line"></span><span class="ba-knob">⇄</span>' +
        '</div>' +
      '</div>' +
      '<figcaption><b>' + esc(c.treatmentName) + '</b>' + (c.sessions ? (Number(c.sessions) === 1 ? ' · جلسة واحدة' : ' · ' + esc(c.sessions) + ' جلسات') : '') +
      '<span class="ba-cap">' + esc(c.caption) + '</span></figcaption>';
    var frame = fig.querySelector('.ba-frame');
    var handle = fig.querySelector('.ba-handle');
    var pct = 50;
    function setPct(p) {
      pct = Math.max(2, Math.min(98, p));
      frame.style.setProperty('--p', String(pct));
      handle.style.left = pct + '%';
      handle.setAttribute('aria-valuenow', Math.round(pct));
    }
    function fromEvent(e) {
      var r = frame.getBoundingClientRect();
      var x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
      setPct((x / r.width) * 100);
    }
    var dragging = false;
    frame.addEventListener('pointerdown', function (e) { dragging = true; fromEvent(e); frame.setPointerCapture(e.pointerId); });
    frame.addEventListener('pointermove', function (e) { if (dragging) fromEvent(e); });
    frame.addEventListener('pointerup', function () { dragging = false; });
    frame.addEventListener('pointercancel', function () { dragging = false; });
    handle.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { setPct(pct - 4); e.preventDefault(); }
      if (e.key === 'ArrowRight') { setPct(pct + 4); e.preventDefault(); }
    });
    setPct(50);
    return fig;
  }
  fetch('before-after.json?v=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : { cases: [] }; })
    .then(function (j) {
      var list = (j.cases || []).filter(function (c) { return c && c.active !== false && c.consent === true; });
      if (!list.length) { root.hidden = true; return; }
      var filters = document.getElementById('baFilters');
      var grid = document.getElementById('baGrid');
      var types = [];
      list.forEach(function (c) { if (types.indexOf(c.treatment) === -1) types.push(c.treatment); });
      function chip(label, val) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'ba-chip' + (val === 'all' ? ' on' : '');
        b.textContent = label;
        b.addEventListener('click', function () {
          Array.prototype.forEach.call(filters.children, function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          Array.prototype.forEach.call(grid.children, function (fig) {
            fig.hidden = !(val === 'all' || fig.getAttribute('data-treatment') === val);
          });
        });
        return b;
      }
      if (types.length > 1) {
        filters.appendChild(chip('الكل', 'all'));
        list.forEach(function (c) {
          if (filters.querySelector('[data-t="' + c.treatment + '"]')) return;
          var b = chip(c.treatmentName, c.treatment);
          b.setAttribute('data-t', c.treatment);
          filters.appendChild(b);
        });
      } else { filters.hidden = true; }
      list.forEach(function (c) { grid.appendChild(buildCase(c)); });
      root.hidden = false;
    })
    .catch(function () { root.hidden = true; });
})();

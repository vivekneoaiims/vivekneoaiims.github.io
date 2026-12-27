/* ══════════════════════════════════════════════════════════════
   SLIDE DECK VIEWER — shows a teaching deck exported from Keynote
   or PowerPoint as a PDF. Replace the PDF and the page updates.

   Page markup:
     <div id="deck" data-pdf="basics.pdf"></div>
     <script type="application/json" id="deck-tools"> [ … ] </script>   (optional)

   deck-tools: "Try it yourself" buttons. Each entry:
     { "match": ["words on the slide", …], "label": "Button text", "href": "page.html#spot" }
   The button shows on every slide whose text contains one of the
   "match" phrases (case ignored), so it survives reordering slides.

   Keys: → / Space / PageDown next · ← / PageUp back · Home / End
         T teach mode · F full screen · B blank · Esc exit teach mode
   ══════════════════════════════════════════════════════════════ */
(function () {
  var root = document.getElementById('deck'); if (!root || !window.pdfjsLib) return;
  var me = document.currentScript || document.querySelector('script[src*="slides.js"]');
  var BASE = me.src.replace(/slides\.js.*$/, '');
  pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + 'vendor/pdf.worker.min.js';

  var url = root.dataset.pdf, KEY = 'deck:' + location.pathname;
  var tools = []; try { tools = JSON.parse((document.getElementById('deck-tools') || {}).textContent || '[]'); } catch (e) {}
  var pdf = null, N = 0, cur = 1, texts = [], stage = [], aspect = 4 / 3, mode = 'one', teach = false;
  var cache = {}, order = [];

  root.innerHTML =
    '<div class="dk-frame">' +
      '<div class="dk-stage" tabindex="0" aria-roledescription="slide viewer">' +
        '<canvas class="dk-canvas" role="img"></canvas>' +
        '<div class="dk-msg">Loading slides…</div>' +
        '<button type="button" class="dk-hit dk-hit-prev" aria-label="Previous slide"></button>' +
        '<button type="button" class="dk-hit dk-hit-next" aria-label="Next slide"></button>' +
        '<div class="dk-blank" hidden></div>' +
      '</div>' +
      '<div class="dk-bar">' +
        '<button type="button" class="dk-prev" aria-label="Previous slide">←</button>' +
        '<span class="dk-count" aria-live="polite">–</span>' +
        '<button type="button" class="dk-next" aria-label="Next slide">→</button>' +
        '<input type="range" class="dk-scrub" min="1" max="1" value="1" aria-label="Go to slide">' +
        '<a class="dk-try" hidden target="_blank" rel="noopener"></a>' +
        '<span class="dk-sp"></span>' +
        '<span class="dk-view" role="group" aria-label="View"><button type="button" data-v="one" class="on">One at a time</button><button type="button" data-v="scroll">All slides</button></span>' +
        '<button type="button" class="dk-teach">▶ Teach mode</button>' +
        '<button type="button" class="dk-exit">Exit</button>' +
      '</div>' +
      '<div class="dk-tip">Tip: turn your phone sideways for bigger slides.</div>' +
      '<div class="dk-resume" hidden></div>' +
    '</div>' +
    '<div class="dk-scroll" hidden></div>' +
    '<div class="dk-text" aria-live="polite"></div>';

  var Q = function (s) { return root.querySelector(s); };
  var stageEl = Q('.dk-stage'), canvas = Q('.dk-canvas'), msg = Q('.dk-msg'), bar = Q('.dk-bar'),
      count = Q('.dk-count'), scrub = Q('.dk-scrub'), tryBtn = Q('.dk-try'), blank = Q('.dk-blank'),
      scrollBox = Q('.dk-scroll'), textBox = Q('.dk-text'), frame = Q('.dk-frame');

  /* ── rendering ── */
  function sizeStage() {
    var w = stageEl.clientWidth, h = w / aspect;
    var H = teach ? window.innerHeight - bar.offsetHeight - 8 : Math.max(240, window.innerHeight - 200);
    if (h > H) { h = H; w = h * aspect; }
    canvas.style.width = Math.round(w) + 'px'; canvas.style.height = Math.round(h) + 'px';
    if (!teach) stageEl.style.height = Math.round(h) + 'px'; else stageEl.style.height = '';
    bar.style.maxWidth = teach ? '' : Math.max(Math.round(w), 560) + 'px';
    return { w: w, h: h };
  }
  function renderPage(n, cssW) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5), key = n + '@' + Math.round(cssW * dpr);
    if (cache[key]) return cache[key];
    var p = pdf.getPage(n).then(function (page) {
      var v1 = page.getViewport({ scale: 1 }), scale = cssW * dpr / v1.width, vp = page.getViewport({ scale: scale });
      var c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      return page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () { return c; });
    });
    cache[key] = p; order.push(key);
    while (order.length > 14) delete cache[order.shift()];
    return p;
  }
  var drawToken = 0;
  function draw() {
    if (!pdf) return;
    var sz = sizeStage(), tok = ++drawToken, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    renderPage(cur, sz.w).then(function (c) {
      if (tok !== drawToken) return;
      canvas.width = c.width; canvas.height = c.height;
      canvas.getContext('2d').drawImage(c, 0, 0);
      msg.hidden = true;
    });
    [cur + 1, cur + 2, cur - 1].forEach(function (n) { if (n >= 1 && n <= N) renderPage(n, sz.w); });
  }
  function show(n) {
    if (!N) return;
    cur = Math.max(1, Math.min(N, n));
    count.textContent = cur + ' / ' + N; scrub.value = cur;
    canvas.setAttribute('aria-label', 'Slide ' + cur + ' of ' + N);
    textBox.textContent = texts[cur - 1] ? 'Slide ' + cur + ': ' + texts[cur - 1] : '';
    var t = toolFor(cur);
    if (t) { tryBtn.hidden = false; tryBtn.href = t.href; tryBtn.textContent = '✎ Try it yourself: ' + t.label; } else tryBtn.hidden = true;
    try { history.replaceState(null, '', '#slide=' + cur); } catch (e) {}
    try { localStorage.setItem(KEY, cur); } catch (e) {}
    draw();
  }
  function toolFor(n) {
    var t = (texts[n - 1] || '').toLowerCase(); if (!t) return null;
    for (var i = 0; i < tools.length; i++) {
      var m = tools[i].match || []; for (var j = 0; j < m.length; j++) if (t.indexOf(String(m[j]).toLowerCase()) >= 0) return tools[i];
    }
    return null;
  }

  /* ── build stages: a page whose words all reappear on the next page
     (Keynote "Print each stage of builds") is folded away in "All slides" ── */
  function markStages() {
    stage = texts.map(function (t, i) {
      if (i === N - 1 || !t) return false;
      var a = t.toLowerCase().split(/\s+/).filter(Boolean), b = (texts[i + 1] || '').toLowerCase().split(/\s+/);
      if (a.length < 3 || b.length <= a.length) return false;
      var set = {}; b.forEach(function (w) { set[w] = 1; });
      return a.every(function (w) { return set[w]; });
    });
  }

  /* ── "All slides" view ── */
  var scrollBuilt = false;
  function buildScroll() {
    if (scrollBuilt) return; scrollBuilt = true;
    var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting || e.target.dataset.done) return; e.target.dataset.done = 1;
        var n = +e.target.dataset.n, cv = e.target.querySelector('canvas');
        renderPage(n, e.target.clientWidth).then(function (c) { cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); });
      });
    }, { rootMargin: '600px 0px' }) : null;
    for (var n = 1; n <= N; n++) {
      if (stage[n - 1]) continue;
      var f = document.createElement('figure'); f.className = 'dk-card'; f.dataset.n = n;
      f.innerHTML = '<canvas style="aspect-ratio:' + aspect + '" role="img" aria-label="Slide ' + n + '"></canvas><figcaption><span>' + n + '</span></figcaption>';
      var t = toolFor(n);
      if (t) f.querySelector('figcaption').insertAdjacentHTML('beforeend', '<a href="' + t.href + '" target="_blank" rel="noopener">✎ Try it yourself: ' + t.label + '</a>');
      f.addEventListener('click', function (e) { if (e.target.closest('a')) return; setMode('one'); show(+this.dataset.n); stageEl.scrollIntoView({ block: 'center' }); });
      scrollBox.appendChild(f); if (io) io.observe(f); else f.dataset.done = 1;
    }
  }
  function setMode(m) {
    mode = m;
    root.querySelectorAll('.dk-view button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === m); });
    root.classList.toggle('dk-mode-scroll', m === 'scroll');
    scrollBox.hidden = m !== 'scroll';
    if (m === 'scroll') buildScroll(); else draw();
  }

  /* ── teach mode ── */
  function enterTeach() {
    if (mode !== 'one') setMode('one');
    teach = true; document.body.classList.add('dk-teaching'); root.classList.add('dk-teach');
    var el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(function () {});
    setTimeout(draw, 60); stageEl.focus();
  }
  function exitTeach() {
    teach = false; blank.hidden = true; document.body.classList.remove('dk-teaching'); root.classList.remove('dk-teach');
    if (document.fullscreenElement) document.exitFullscreen();
    setTimeout(draw, 60);
  }

  /* ── controls ── */
  Q('.dk-prev').onclick = function () { show(cur - 1); };
  Q('.dk-next').onclick = function () { show(cur + 1); };
  Q('.dk-hit-prev').onclick = function () { show(cur - 1); };
  Q('.dk-hit-next').onclick = function () { show(cur + 1); };
  Q('.dk-teach').onclick = enterTeach; Q('.dk-exit').onclick = exitTeach;
  blank.onclick = function () { blank.hidden = true; };
  scrub.addEventListener('input', function () { show(+scrub.value); });
  root.querySelectorAll('.dk-view button').forEach(function (b) { b.onclick = function () { setMode(b.dataset.v); }; });
  document.querySelectorAll('a.deck-teach').forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); show(1); enterTeach(); }); });
  document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && teach) setTimeout(draw, 60); });

  document.addEventListener('keydown', function (e) {
    if (e.target.closest('input:not(.dk-scrub), textarea, select') || mode !== 'one') return;
    var k = e.key;
    if (!teach && !root.contains(document.activeElement) && !(k === 'ArrowRight' || k === 'ArrowLeft')) return;
    if (k === 'ArrowRight' || k === 'PageDown' || k === ' ' || k === 'ArrowDown' && teach) { e.preventDefault(); show(cur + 1); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'ArrowUp' && teach) { e.preventDefault(); show(cur - 1); }
    else if (k === 'Home') show(1); else if (k === 'End') show(N);
    else if (k === 't' || k === 'T') { if (!teach) enterTeach(); }
    else if ((k === 'f' || k === 'F') && teach) { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () {}); }
    else if ((k === 'b' || k === 'B' || k === '.') && teach) blank.hidden = !blank.hidden;
    else if (k === 'Escape' && teach) { if (!blank.hidden) blank.hidden = true; else exitTeach(); }
  });
  /* swipe on phones */
  var sx = null, sy = null;
  stageEl.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  stageEl.addEventListener('touchend', function (e) {
    if (sx == null) return; var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) show(cur + (dx < 0 ? 1 : -1));
  });
  window.addEventListener('hashchange', function () { var m = /slide=(\d+)/.exec(location.hash); if (m && +m[1] !== cur) show(+m[1]); });
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { cache = {}; order = []; draw(); }, 150); });

  /* ── load ── */
  pdfjsLib.getDocument({ url: url, disableAutoFetch: true, rangeChunkSize: 262144, cMapUrl: BASE + 'vendor/cmaps/', cMapPacked: true, standardFontDataUrl: BASE + 'vendor/standard_fonts/' }).promise.then(function (doc) {
    pdf = doc; N = doc.numPages; scrub.max = N;
    return doc.getPage(1).then(function (p) { var v = p.getViewport({ scale: 1 }); aspect = v.width / v.height; root.style.setProperty('--dk-aspect', aspect); });
  }).then(function () {
    var h = /slide=(\d+)/.exec(location.hash), start = h ? +h[1] : 1, saved = 0;
    try { saved = +localStorage.getItem(KEY) || 0; } catch (e) {}
    show(start);
    if (!h && saved > 1 && saved <= N) {
      var r = Q('.dk-resume'); r.hidden = false;
      r.innerHTML = 'Continue where you stopped? <button type="button">Go to slide ' + saved + '</button>';
      r.querySelector('button').onclick = function () { r.hidden = true; show(saved); };
      setTimeout(function () { r.hidden = true; }, 9000);
    }
    if (/[?&]teach\b/.test(location.search)) { root.classList.add('dk-teach'); teach = true; document.body.classList.add('dk-teaching'); setTimeout(draw, 60); }
    /* read every slide's words (for "Try it yourself", build stages, screen readers) */
    var jobs = [];
    for (var n = 1; n <= N; n++) jobs.push(pdf.getPage(n).then(function (p) { return p.getTextContent(); }).then(function (tc) { return tc.items.map(function (i) { return i.str; }).join(' ').replace(/\s+/g, ' ').trim(); }).catch(function () { return ''; }));
    return Promise.all(jobs).then(function (t) { texts = t; markStages(); show(cur); });
  }).catch(function (err) {
    msg.hidden = false;
    msg.innerHTML = location.protocol === 'file:' ? 'Slides open only on the website (or a local web server), not as a file on your computer.' : 'Could not load the slides. <a href="' + url + '">Open the PDF</a>';
    console.error(err);
  });
})();

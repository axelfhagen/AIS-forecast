(function () {
  'use strict';

  var mapEl = document.getElementById('map');
  var keyEl = document.getElementById('key');
  var readEl = document.getElementById('readout');
  var vesselWrap = document.getElementById('vessel-wrap');
  var vesselSel = document.getElementById('vessel');
  var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-view]'));

  if (typeof L === 'undefined') {
    mapEl.textContent = 'The map could not load.';
    return;
  }

  var dark = window.matchMedia('(prefers-color-scheme: dark)');
  var mobile = window.matchMedia('(pointer: coarse)').matches;

  var map = L.map(mapEl, {
    worldCopyJump: false,
    scrollWheelZoom: false,
    dragging: !mobile,
    tap: false,
    minZoom: 0,
    maxZoom: 9,
    zoomSnap: 1
  });

  var tiles = null;
  function setTiles() {
    if (tiles) map.removeLayer(tiles);
    // CARTO basemaps now answer 'API key required' without a key, so use Esri's keyless gray canvas.
    var style = dark.matches ? 'World_Dark_Gray_Base' : 'World_Light_Gray_Base';
    tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/' + style + '/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 16,
      attribution: 'Tiles &copy; <a href="https://www.esri.com">Esri</a> &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
  }

  function css(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }
  var C = {};
  function readColors() {
    C.ink = css('--text');
    C.muted = css('--muted');
    C.accent = css('--accent');
    C.warn = css('--warn');
    C.bg = css('--bg');
  }

  // ---------- geometry helpers ----------
  var R = Math.PI / 180;

  // Make longitudes continuous so lines do not jump across the map at 180 degrees.
  function unwrap(pts) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var lat = pts[i][0], lon = pts[i][1];
      if (i > 0) {
        var prev = out[i - 1][1];
        while (lon - prev > 180) lon -= 360;
        while (lon - prev < -180) lon += 360;
      }
      out.push([lat, lon].concat(pts[i].slice(2)));
    }
    return out;
  }

  // Shift a whole line by a multiple of 360 so its middle sits near `center`.
  function shiftNear(pts, center) {
    var sum = 0;
    for (var i = 0; i < pts.length; i++) sum += pts[i][1];
    var k = Math.round((center - sum / pts.length) / 360) * 360;
    if (!k) return pts;
    return pts.map(function (p) { return [p[0], p[1] + k].concat(p.slice(2)); });
  }

  // Points along the great circle from a to b.
  function greatCircle(a, b, n) {
    var la1 = a[0] * R, lo1 = a[1] * R, la2 = b[0] * R, lo2 = b[1] * R;
    var p1 = [Math.cos(la1) * Math.cos(lo1), Math.cos(la1) * Math.sin(lo1), Math.sin(la1)];
    var p2 = [Math.cos(la2) * Math.cos(lo2), Math.cos(la2) * Math.sin(lo2), Math.sin(la2)];
    var dot = Math.min(1, Math.max(-1, p1[0] * p2[0] + p1[1] * p2[1] + p1[2] * p2[2]));
    var w = Math.acos(dot);
    if (w < 1e-9) return [a, b];
    var out = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n;
      var s1 = Math.sin((1 - t) * w) / Math.sin(w), s2 = Math.sin(t * w) / Math.sin(w);
      var x = s1 * p1[0] + s2 * p2[0], y = s1 * p1[1] + s2 * p2[1], z = s1 * p1[2] + s2 * p2[2];
      out.push([Math.atan2(z, Math.sqrt(x * x + y * y)) / R, Math.atan2(y, x) / R]);
    }
    return unwrap(out);
  }

  function km(a, b) {
    var dLat = (b[0] - a[0]) * R, dLon = (b[1] - a[1]) * R;
    var h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.pow(Math.sin(dLon / 2), 2);
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  // Split a track into solid runs and dashed gap segments (third value 1 = gap before this point).
  function drawTrack(pts, style, group) {
    var run = [];
    var lines = [];
    function flush() {
      if (run.length > 1) lines.push(L.polyline(run, style).addTo(group));
      run = [];
    }
    for (var i = 0; i < pts.length; i++) {
      var p = [pts[i][0], pts[i][1]];
      if (pts[i][2] === 1 && i > 0) {
        flush();
        var gapStyle = L.extend({}, style, { dashArray: '2 6', weight: Math.max(1, style.weight - 0.5), opacity: style.opacity * (style.gapFade || 0.7) });
        lines.push(L.polyline([[pts[i - 1][0], pts[i - 1][1]], p], gapStyle).addTo(group));
      }
      run.push(p);
    }
    flush();
    return lines;
  }

  function fmtDate(iso) {
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var d = iso.split('-');
    return +d[2] + ' ' + m[+d[1] - 1];
  }
  function shortId(id) { return '…' + id.slice(-4); }
  function fmtKm(x) { return Math.round(x).toLocaleString('en-US') + ' km'; }

  function key(items) {
    keyEl.innerHTML = items.map(function (it) {
      return '<span><i class="' + it[0] + '"></i>' + it[1] + '</span>';
    }).join('');
  }

  // ---------- views ----------
  var data = null;
  var layer = L.layerGroup().addTo(map);
  var view = 'tracks';
  var selected = -1;

  function dot(latlng, color, r, fill) {
    return L.circleMarker(latlng, {
      radius: r, color: color, weight: 2, fillColor: fill || color, fillOpacity: 1, opacity: 1
    });
  }

  function viewWorst() {
    var w = data.worst;
    var center = 180;
    var hist = shiftNear(unwrap(w.history.pts), center);
    drawTrack(hist, { color: C.ink, weight: 1.5, opacity: 0.6 }, layer);

    var actual = shiftNear(unwrap(w.actual), center);
    var pred = shiftNear([w.predicted[0]], hist[hist.length - 1][1]);
    var last = shiftNear([w.last], hist[hist.length - 1][1]);

    var arc = shiftNear(greatCircle(w.predicted[0], w.actual[0], 96), center);
    var err = km(w.predicted[0], w.actual[0]);
    L.polyline(arc, { color: C.warn, weight: 2, opacity: 0.9, dashArray: '6 6' })
      .bindTooltip('Forecast error: ' + fmtKm(err), { sticky: true }).addTo(layer);

    if (actual.length > 1) L.polyline(actual, { color: C.accent, weight: 3, opacity: 1 }).addTo(layer);
    actual.forEach(function (p) { dot(p, C.accent, 3).addTo(layer); });
    dot(actual[0], C.accent, 5).bindTooltip('Actual position in the validation window').addTo(layer);

    dot(last[0], C.ink, 5, C.bg).bindTooltip('Last known position, ' + fmtDate(w.history.end)).addTo(layer);
    dot(pred[0], C.warn, 5).bindTooltip('LightGBM forecast').addTo(layer);

    map.fitBounds(L.latLngBounds(hist.concat(actual, arc)), { padding: [20, 20], animate: false });

    key([
      ['k-hist', 'Track before the validation window'],
      ['k-last', 'Last known position'],
      ['k-pred', 'Forecast'],
      ['k-actual', 'Actual positions'],
      ['k-err', 'Error']
    ]);
    readEl.textContent = 'Ship ' + shortId(w.id) + '. Last seen off South Korea on ' + fmtDate(w.history.end) +
      ', next seen off Chile. The forecast is ' + fmtKm(err) + ' from the actual position.';
  }

  function viewTen() {
    var center = 180;
    var items = data.ten.map(function (d, i) {
      var arc = shiftNear(greatCircle(d.predicted, d.actual, 96), center);
      var a = arc[arc.length - 1], p = arc[0];
      var line = L.polyline(arc, { color: C.warn, weight: 2, opacity: 0.85, dashArray: '6 6' });
      var ad = dot(a, C.accent, 4);
      var pd = dot(p, C.warn, 4);
      var label = (i + 1) + '. Ship ' + shortId(d.id) + ': ' + fmtKm(d.km) + ' off';
      [line, ad, pd].forEach(function (l) {
        l.bindTooltip(label, { sticky: true });
        l.on('mouseover click', function () { highlight(i); });
        l.addTo(layer);
      });
      return { line: line, arc: arc, d: d };
    });
    function highlight(i) {
      items.forEach(function (it, j) {
        it.line.setStyle({ weight: j === i ? 3.5 : 2, opacity: j === i ? 1 : 0.35 });
        if (j === i) it.line.bringToFront();
      });
      var d = items[i].d;
      readEl.textContent = 'Ship ' + shortId(d.id) + ': forecast ' + fmtKm(d.km) + ' from the actual position.';
    }
    var all = [];
    items.forEach(function (it) { all = all.concat(it.arc); });
    map.fitBounds(L.latLngBounds(all), { padding: [10, 10], animate: false });
    key([
      ['k-pred', 'Forecast'],
      ['k-actual', 'Actual position'],
      ['k-err', 'Error']
    ]);
    readEl.textContent = 'The worst forecast for each of ten ships in the validation set. Hover or tap a line for the distance.';
  }

  function viewTracks() {
    var center = 20;
    var drawn = data.tracks.map(function (t, i) {
      var pts = shiftNear(unwrap(t.pts), center);
      var on = selected === -1 || selected === i;
      var style = selected === -1
        ? { color: C.ink, weight: 1.5, opacity: 0.6, gapFade: 0.45 }
        : on ? { color: C.accent, weight: 2.5, opacity: 1 } : { color: C.muted, weight: 1, opacity: 0.3 };
      var g = L.featureGroup().addTo(layer);
      drawTrack(pts, style, g);
      g.bindTooltip('Ship ' + shortId(t.id) + ', ' + fmtDate(t.start) + ' to ' + fmtDate(t.end), { sticky: true });
      g.on('click', function () { select(i); });
      return { g: g, pts: pts };
    });
    if (selected >= 0) {
      drawn[selected].g.bringToFront();
      map.fitBounds(L.latLngBounds(drawn[selected].pts.map(function (p) { return [p[0], p[1]]; })), { padding: [20, 20], maxZoom: 7, animate: false });
      var t = data.tracks[selected];
      readEl.textContent = 'Ship ' + shortId(t.id) + ': ' + t.n.toLocaleString('en-US') + ' messages from ' +
        fmtDate(t.start) + ' to ' + fmtDate(t.end) + ' 2024.';
    } else {
      var all = [];
      drawn.forEach(function (d) { all = all.concat(d.pts.map(function (p) { return [p[0], p[1]]; })); });
      map.fitBounds(L.latLngBounds(all), { padding: [10, 10], animate: false });
      readEl.textContent = 'Training tracks for ten ships. Pick one, or click a line.';
    }
    key(selected >= 0 ? [['k-sel', 'Selected ship'], ['k-gap', 'No messages for over a day']]
                      : [['k-hist', 'Ship track'], ['k-gap', 'No messages for over a day']]);
  }

  function select(i) {
    selected = i;
    vesselSel.value = String(i);
    render();
  }

  function render() {
    layer.clearLayers();
    vesselWrap.hidden = view !== 'tracks';
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.view === view)); });
    if (view === 'worst') viewWorst();
    else if (view === 'ten') viewTen();
    else viewTracks();
  }

  buttons.forEach(function (b) {
    b.addEventListener('click', function () {
      view = b.dataset.view;
      render();
    });
  });
  vesselSel.addEventListener('change', function () { select(+vesselSel.value); });

  function onScheme() {
    readColors();
    if (tiles) setTiles();
    if (data) render();
  }
  if (dark.addEventListener) dark.addEventListener('change', onScheme);
  else if (dark.addListener) dark.addListener(onScheme);

  readColors();
  map.setView([20, 20], 1);

  fetch('data/map.json')
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      data = d;
      var opts = '<option value="-1">All ten</option>';
      d.tracks.forEach(function (t, i) {
        opts += '<option value="' + i + '">' + shortId(t.id) + ' (' + fmtDate(t.start) + ' to ' + fmtDate(t.end) + ')</option>';
      });
      vesselSel.innerHTML = opts;
      render();
      setTiles();
    })
    .catch(function () {
      setTiles();
      readEl.textContent = 'The map data could not load.';
    });
})();

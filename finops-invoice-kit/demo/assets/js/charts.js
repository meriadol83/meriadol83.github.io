/*!
 * Miren FinOps & Invoice Studio — charts.js
 * Tiny dependency-free SVG chart engine: multi-series line/area, donut and horizontal bars.
 * Every chart is a plain function that takes a container element and returns the created <svg>.
 */
(function (global) {
  'use strict';

  var NS = (global.Miren = global.Miren || {});
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var seq = 0;

  function el(name, attrs, text) {
    var node = document.createElementNS(SVG_NS, name);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function niceMax(v) {
    if (v <= 0) return 1;
    var exp = Math.floor(Math.log10(v));
    var f = v / Math.pow(10, exp);
    var nice;
    if (f <= 1) nice = 1; else if (f <= 2) nice = 2; else if (f <= 2.5) nice = 2.5; else if (f <= 5) nice = 5; else nice = 10;
    return nice * Math.pow(10, exp);
  }

  function legend(items) {
    var wrap = document.createElement('div');
    wrap.className = 'chart-legend';
    items.forEach(function (it) {
      var span = document.createElement('span');
      span.className = 'chart-legend-item';
      var dot = document.createElement('i');
      dot.style.background = it.color;
      span.appendChild(dot);
      span.appendChild(document.createTextNode(it.label));
      wrap.appendChild(span);
    });
    return wrap;
  }

  /**
   * Line / area chart.
   * opts: { labels:[], series:[{name, values:[], color}], height, format, area }
   */
  function lineChart(container, opts) {
    container.innerHTML = '';
    var labels = opts.labels || [];
    var series = (opts.series || []).map(function (s, i) {
      return { name: s.name, values: s.values || [], color: s.color || defaultColor(i), area: s.area !== false };
    });
    var W = 760, H = opts.height || 270;
    var pad = { l: 58, r: 18, t: 18, b: 34 };
    var fmt = opts.format || function (v) { return NS.finance ? NS.finance.fmtCompact(v) : String(Math.round(v)); };
    var all = [];
    series.forEach(function (s) { s.values.forEach(function (v) { all.push(Number(v) || 0); }); });
    var max = niceMax(Math.max.apply(null, all.concat([1])) * 1.08);
    var n = labels.length;
    var plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
    var x = function (i) { return pad.l + (n <= 1 ? plotW / 2 : (i * plotW) / (n - 1)); };
    var y = function (v) { return pad.t + plotH - ((Number(v) || 0) / max) * plotH; };

    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.ariaLabel || 'Line chart', class: 'chart-svg' });
    var defs = el('defs');
    svg.appendChild(defs);

    var ticks = 4;
    for (var t = 0; t <= ticks; t++) {
      var val = (max / ticks) * t;
      var yy = y(val);
      svg.appendChild(el('line', { x1: pad.l, x2: W - pad.r, y1: yy, y2: yy, class: 'chart-grid' }));
      svg.appendChild(el('text', { x: pad.l - 8, y: yy + 4, 'text-anchor': 'end', class: 'chart-axis' }, fmt(val)));
    }
    for (var i = 0; i < n; i++) {
      var showEvery = n > 8 ? 2 : 1;
      if (i % showEvery !== 0 && i !== n - 1) continue;
      svg.appendChild(el('text', { x: x(i), y: H - 10, 'text-anchor': 'middle', class: 'chart-axis' }, labels[i]));
    }

    series.forEach(function (s, si) {
      var gid = 'mrn-grad-' + (++seq);
      if (s.area) {
        var grad = el('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
        grad.appendChild(el('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': 0.28 }));
        grad.appendChild(el('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0 }));
        defs.appendChild(grad);
      }
      var d = '', area = '';
      s.values.forEach(function (v, idx) {
        var px = x(idx), py = y(v);
        d += (idx === 0 ? 'M' : 'L') + px.toFixed(1) + ' ' + py.toFixed(1) + ' ';
        area += (idx === 0 ? 'M' : 'L') + px.toFixed(1) + ' ' + py.toFixed(1) + ' ';
      });
      if (s.area && s.values.length) {
        area += 'L' + x(s.values.length - 1).toFixed(1) + ' ' + (pad.t + plotH) + ' L' + x(0).toFixed(1) + ' ' + (pad.t + plotH) + ' Z';
        svg.appendChild(el('path', { d: area, fill: 'url(#' + gid + ')', stroke: 'none' }));
      }
      svg.appendChild(el('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      s.values.forEach(function (v, idx) {
        var c = el('circle', { cx: x(idx), cy: y(v), r: idx === s.values.length - 1 ? 4.5 : 3, fill: opts.dotFill || '#0f1420', stroke: s.color, 'stroke-width': 2 });
        var title = el('title', null, labels[idx] + ' — ' + s.name + ': ' + fmt(v));
        c.appendChild(title);
        var hit = el('circle', { cx: x(idx), cy: y(v), r: 11, fill: 'transparent', class: 'chart-hit' });
        hit.appendChild(el('title', null, labels[idx] + ' — ' + s.name + ': ' + fmt(v)));
        svg.appendChild(c);
        svg.appendChild(hit);
      });
    });

    if (opts.legend !== false) container.appendChild(legend(series.map(function (s) { return { label: s.name, color: s.color }; })));
    container.appendChild(svg);
    return svg;
  }

  function defaultColor(i) {
    var palette = ['#4f7cff', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4'];
    return palette[i % palette.length];
  }

  /**
   * Donut chart with centre label and legend list.
   * opts: { segments:[{label, value, color}], size, centerLabel, format }
   */
  function donutChart(container, opts) {
    container.innerHTML = '';
    var size = opts.size || 190;
    var r = 64, cx = size / 2, cy = size / 2, sw = 22;
    var C = 2 * Math.PI * r;
    var segs = (opts.segments || []).filter(function (s) { return (Number(s.value) || 0) > 0; });
    var total = segs.reduce(function (a, s) { return a + (Number(s.value) || 0); }, 0);
    var fmt = opts.format || function (v) { return NS.finance ? NS.finance.fmtCompact(v) : String(v); };

    var svg = el('svg', { viewBox: '0 0 ' + size + ' ' + size, width: size, height: size, role: 'img', 'aria-label': opts.ariaLabel || 'Donut chart', class: 'donut-svg' });
    svg.appendChild(el('circle', { cx: cx, cy: cy, r: r, fill: 'none', stroke: 'var(--chart-track, rgba(127,127,127,.18))', 'stroke-width': sw }));
    var offset = 0;
    segs.forEach(function (s) {
      var frac = (Number(s.value) || 0) / (total || 1);
      var len = frac * C;
      var arc = el('circle', {
        cx: cx, cy: cy, r: r, fill: 'none', stroke: s.color, 'stroke-width': sw,
        'stroke-dasharray': Math.max(len - 1.5, 0).toFixed(2) + ' ' + (C - Math.max(len - 1.5, 0)).toFixed(2),
        'stroke-dashoffset': (-offset).toFixed(2),
        transform: 'rotate(-90 ' + cx + ' ' + cy + ')',
        'stroke-linecap': 'butt'
      });
      arc.appendChild(el('title', null, s.label + ': ' + fmt(s.value) + ' (' + Math.round(frac * 100) + '%)'));
      svg.appendChild(arc);
      offset += len;
    });
    svg.appendChild(el('text', { x: cx, y: cy - 2, 'text-anchor': 'middle', class: 'donut-value' }, opts.centerValue || fmt(total)));
    svg.appendChild(el('text', { x: cx, y: cy + 18, 'text-anchor': 'middle', class: 'donut-label' }, opts.centerLabel || 'Total'));

    var wrap = document.createElement('div');
    wrap.className = 'donut-wrap';
    wrap.appendChild(svg);

    var list = document.createElement('ul');
    list.className = 'donut-legend';
    if (!segs.length) {
      var li0 = document.createElement('li');
      li0.textContent = 'No invoices yet';
      list.appendChild(li0);
    }
    segs.forEach(function (s) {
      var li = document.createElement('li');
      var dot = document.createElement('i'); dot.style.background = s.color;
      li.appendChild(dot);
      var name = document.createElement('span'); name.textContent = s.label;
      var val = document.createElement('b'); val.textContent = fmt(s.value);
      li.appendChild(name); li.appendChild(val);
      list.appendChild(li);
    });
    wrap.appendChild(list);
    container.appendChild(wrap);
    return svg;
  }

  /**
   * Horizontal bar chart rendered with accessible HTML/CSS bars.
   * opts: { items:[{label, value, sub}], format, color, empty }
   */
  function barChart(container, opts) {
    container.innerHTML = '';
    var items = opts.items || [];
    var fmt = opts.format || function (v) { return NS.finance ? NS.finance.fmtMoney(v, 'USD') : String(v); };
    if (!items.length) {
      var empty = document.createElement('p');
      empty.className = 'chart-empty';
      empty.textContent = opts.empty || 'No data yet.';
      container.appendChild(empty);
      return null;
    }
    var max = Math.max.apply(null, items.map(function (i) { return Number(i.value) || 0; }).concat([1]));
    var wrap = document.createElement('div');
    wrap.className = 'bars';
    items.forEach(function (it, idx) {
      var row = document.createElement('div');
      row.className = 'bar-row';
      var head = document.createElement('div');
      head.className = 'bar-head';
      var lab = document.createElement('span'); lab.className = 'bar-label'; lab.textContent = it.label;
      var val = document.createElement('span'); val.className = 'bar-value'; val.textContent = fmt(it.value);
      head.appendChild(lab); head.appendChild(val);
      var track = document.createElement('div'); track.className = 'bar-track';
      var fill = document.createElement('div'); fill.className = 'bar-fill';
      var barValue = Number(it.value) || 0;
      fill.style.width = barValue > 0 ? Math.max(2, (barValue / max) * 100).toFixed(1) + '%' : '0%';
      fill.style.background = it.color || opts.color || 'var(--accent)';
      fill.style.opacity = String(1 - idx * 0.09);
      track.appendChild(fill);
      row.appendChild(head); row.appendChild(track);
      if (it.sub) {
        var sub = document.createElement('div'); sub.className = 'bar-sub'; sub.textContent = it.sub;
        row.appendChild(sub);
      }
      wrap.appendChild(row);
    });
    container.appendChild(wrap);
    return wrap;
  }

  NS.charts = {
    line: lineChart,
    donut: donutChart,
    bars: barChart,
    palette: ['#4f7cff', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4', '#ec4899', '#84cc16']
  };
})(window);

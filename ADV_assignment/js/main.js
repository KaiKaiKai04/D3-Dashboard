'use strict';

// =============== CONFIG ===============
const CSV_PATH = 'data/melb_data.csv';

// ===== Dashboard Functions Modal =====
(function initDashboardFunctionsModal(){
  const btn = document.getElementById('btnDashboardFunctions');
  const modal = document.getElementById('df-modal');

  if (!btn || !modal) return;

  function openModal(){
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeModal(){
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
  }

  btn.addEventListener('click', openModal);

  // click backdrop or X to close
  modal.addEventListener('click', (e) => {
    const close = e.target && e.target.getAttribute('data-close');
    if (close === '1') closeModal();
  });

  // ESC to close
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('is-open')) {
      closeModal();
    }
  });
})();

// ===== Dashboard Coach Mark (show on every load) =====
(function initDashboardCoach(){
  const btn = document.getElementById('btnDashboardFunctions');
  const coach = document.getElementById('df-coach');
  if (!btn || !coach) return;

  function positionCoach(){
    const r = btn.getBoundingClientRect();
    coach.style.left = `${r.left + r.width / 2 - 40}px`;
    coach.style.top  = `${r.bottom + 10}px`;
  }

  function showCoach(){
    positionCoach();
    coach.classList.add('is-open');
    coach.setAttribute('aria-hidden', 'false');
  }

  function hideCoach(){
    coach.classList.remove('is-open');
    coach.setAttribute('aria-hidden', 'true');
  }

  // show every time after short delay
  setTimeout(showCoach, 600);

  // button inside coach
  coach.querySelector('.df-coach-btn')
    .addEventListener('click', hideCoach);

  // clicking outside closes it
  document.addEventListener('click', (e) => {
    if (!coach.classList.contains('is-open')) return;
    if (!coach.contains(e.target) && e.target !== btn) {
      hideCoach();
    }
  });

  // ESC closes it
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && coach.classList.contains('is-open')) {
      hideCoach();
    }
  });

  // reposition on resize
  window.addEventListener('resize', () => {
    if (coach.classList.contains('is-open')) {
      positionCoach();
    }
  });
})();



// ========== GLOBAL FILTERS ==========

// shared filter state
window.globalFilters = {
  region: 'ALL',        // or specific Regionname
  quarterFrom: null,    // integer: year*4 + quarter (1..4)
  quarterTo: null
};

// simple subscriber list so charts can re-render on change
window.globalFilterSubscribers = [];

function subscribeToGlobalFilters(fn) {
  window.globalFilterSubscribers.push(fn);
}

// helper for charts to check if a row passes the global filters
// row is expected to have Regionname and optionally quarterIndex
function passesGlobalFilters(row) {
  const { region, quarterFrom, quarterTo } = window.globalFilters;

  // ---- region filter ----
  const r = (row.Regionname || '').trim();
  if (region && region !== 'ALL' && r !== region) return false;

  // ---- time filter (quarterIndex) ----
  const qi = row.quarterIndex;

  // Only rows that HAVE quarterIndex are time-filtered.
  if (qi != null) {
    if (quarterFrom != null && qi < quarterFrom) return false;
    if (quarterTo != null && qi > quarterTo) return false;
  }

  return true;
}

// update + notify
function setGlobalFilters(patch) {
  Object.assign(window.globalFilters, patch);
  (window.globalFilterSubscribers || []).forEach(fn => fn(window.globalFilters));
}

// =============== Quarter utilities ===============
const MARGIN = { top: 60, right: 160, bottom: 60, left: 80 };

// flexible date parser: tries multiple formats
const dateParsers = [
  d3.timeParse('%d/%m/%Y')
];

function parseDateFlexible(str) {
  if (!str) return null;
  const s = String(str).trim();
  for (const p of dateParsers) {
    const d = p(s);
    if (d) return d;
  }
  return null;
}

// convert Date -> quarter info
function toQuarter(date) {
  const year = date.getFullYear();
  const q0 = Math.floor(date.getMonth() / 3); // 0..3
  const q = q0 + 1;                           // 1..4
  const quarterIndex = year * 4 + q;          // store 1..4 for this year
  const quarterStart = new Date(year, q0 * 3, 1);
  return { quarterIndex, quarterStart, year, quarter: q };
}

// invert quarterIndex -> Date
function quarterIndexToDate(qIdx) {
  if (qIdx == null) return null;
  const year = Math.floor((qIdx - 1) / 4);
  const q0 = (qIdx - 1) % 4;        // 0..3
  return new Date(year, q0 * 3, 1);
}

function quarterLabel(date) {
  const year = date.getFullYear();
  const q = Math.floor(date.getMonth() / 3) + 1;
  return `Q${q} ${year}`;
}

// simple linear regression + 4-quarter forecast
function regressionAndForecast(series, nForecast = 4) {
  const pts = series.filter(d => Number.isFinite(d.value));
  const n = pts.length;
  if (n < 2) return { forecasts: [] };

  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  pts.forEach(d => {
    const x = d.quarterIndex;
    const y = d.value;
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  });

  const denom = (n * sxx - sx * sx);
  if (denom === 0) return { forecasts: [] };

  const b = (n * sxy - sx * sy) / denom;
  const a = (sy - b * sx) / n;

  const lastIdx = d3.max(pts, d => d.quarterIndex);
  const forecasts = [];
  for (let i = 1; i <= nForecast; i++) {
    const qIdx = lastIdx + i;
    let y = a + b * qIdx;
    if (y < 0) y = 0;

    const date = quarterIndexToDate(qIdx);
    forecasts.push({ quarterIndex: qIdx, date, value: y });
  }
  return { forecasts };
}

// =========================================
// BUILD GLOBAL FILTER BAR (Region + Time)
// =========================================
(function initGlobalFilterBar() {
  const container = d3.select('#global-filters');
  if (container.empty()) return;

  const inner = container.append('div')
    .attr('class', 'filters-inner');

  // ---- Region dropdown ----
  const left = inner.append('div').attr('class', 'filters-left');

  left.append('span')
    .attr('class', 'filter-label')
    .text('Filter by Region:');

  const regionSelect = left.append('select')
    .attr('class', 'filter-select');

  // placeholder while loading
  regionSelect.append('option')
    .attr('value', 'ALL')
    .text('All regions (loading...)');

  // ---- Time range (quarters) ----
  const right = inner.append('div').attr('class', 'filters-right');

  right.append('span')
    .attr('class', 'filter-label')
    .text('Time range:');

  const fromSelect = right.append('select')
    .attr('class', 'filter-select filter-select-small');

  const toSelect = right.append('select')
    .attr('class', 'filter-select filter-select-small');

  // helper to set "All time" initial option
  function initTimeSelect(sel, text) {
    sel.selectAll('option').remove();
    sel.append('option')
      .attr('value', '')
      .text(text);
  }

  initTimeSelect(fromSelect, 'From (all)');
  initTimeSelect(toSelect, 'To (all)');

  // hint text
  // inner.append('span')
  //   .attr('class', 'filter-hint')
  //   .text('Applies to: time series, scatter, median price');

  // ---- Load CSV ONCE to get region list + quarter list ----
  d3.csv(CSV_PATH, d => {
    const region = d.Regionname && d.Regionname.trim();
    const dateStr = d.Date && d.Date.trim();
    if (!region || !dateStr) return null;

    const [day, month, year] = dateStr.split('/').map(Number);
    if (!year || !month) return null;

    const q = Math.floor((month - 1) / 3) + 1;   // 1..4
    const quarterIndex = year * 4 + q;

    return {
      Regionname: region,
      quarterIndex
    };
  }).then(rows => {
    const valid = rows.filter(Boolean);
    if (!valid.length) {
      regionSelect.selectAll('option').remove();
      regionSelect.append('option')
        .attr('value', 'ALL')
        .text('All regions (no data)');
      return;
    }

    // unique regions
    const regions = Array.from(new Set(valid.map(d => d.Regionname)))
      .sort(d3.ascending);

    // unique quarters
    const quartersSet = new Set(valid.map(d => d.quarterIndex));
    const quarterOptions = Array.from(quartersSet)
      .sort((a, b) => a - b)
      .map(idx => {
        const year = Math.floor((idx - 1) / 4);
        const q0 = (idx - 1) % 4;   // 0..3
        const q = q0 + 1;           // 1..4
        return { idx, label: `Q${q} ${year}` };
      });

    // ---- populate region select ----
    regionSelect.selectAll('option').remove();

    regionSelect.append('option')
      .attr('value', 'ALL')
      .text('All regions');

    regionSelect.selectAll('option.region-opt')
      .data(regions)
      .join('option')
      .attr('class', 'region-opt')
      .attr('value', d => d)
      .text(d => d);

    regionSelect.property('value', 'ALL');

    // ---- populate time selects ----
    initTimeSelect(fromSelect, 'From (all)');
    initTimeSelect(toSelect, 'To (all)');

    fromSelect.selectAll('option.q-opt')
      .data(quarterOptions)
      .join('option')
      .attr('class', 'q-opt')
      .attr('value', d => d.idx)
      .text(d => d.label);

    toSelect.selectAll('option.q-opt')
      .data(quarterOptions)
      .join('option')
      .attr('class', 'q-opt')
      .attr('value', d => d.idx)
      .text(d => d.label);

    // ---- wire interactions ----
    regionSelect.on('change', function () {
      const val = this.value || 'ALL';
      setGlobalFilters({ region: val });
    });

    fromSelect.on('change', function () {
      const val = this.value ? +this.value : null;
      setGlobalFilters({ quarterFrom: val });
    });

    toSelect.on('change', function () {
      const val = this.value ? +this.value : null;
      setGlobalFilters({ quarterTo: val });
    });

    // keep dropdowns in sync when filters are changed from elsewhere (e.g. legends / brush)
    subscribeToGlobalFilters(filters => {
      regionSelect.property('value', filters.region || 'ALL');
      fromSelect.property('value', filters.quarterFrom != null ? String(filters.quarterFrom) : '');
      toSelect.property('value', filters.quarterTo != null ? String(filters.quarterTo) : '');
    });

    // initial state
    setGlobalFilters({ region: 'ALL', quarterFrom: null, quarterTo: null });
  }).catch(err => {
    console.error('Error loading regions/time for filter bar', err);
    regionSelect.selectAll('option').remove();
    regionSelect.append('option')
      .attr('value', 'ALL')
      .text('All regions (error loading)');
  });
})();

// ================================================================================
// ======== PANEL 1: Time series – Per Quarter Sales in Different Regions =========
// ================================================================================

(function regionQuarterChart() {
  const container = d3.select('#chart1');
  if (container.empty()) return;

  const wrapper = container.append('div')
    .attr('class', 'ts-chart-wrapper');

  const svg = wrapper.append('svg')
    .attr('width', '100%')
    .attr('height', '100%');

  const tooltip = d3.select('body').append('div')
    .attr('class', 'ts-tooltip');

  const rootG = svg.append('g');

  // data caches for this panel
  let parsedAll = [];         // all rows with region + date + quarterIndex
  let allRegionsGlobal = [];  // ALL regions (for stable colors)
  let series = [];            // [{ region, points, forecasts }]
  let regionsInView = [];     // only regions after region filter
  let allDates = [];
  let allValues = [];
  let maxDate = null;
  let isBrushing = false;     // to avoid feedback loop between brush.move and filter updates

  // load once
  d3.csv(CSV_PATH).then(raw => {
    parsedAll = [];
    raw.forEach(r => {
      const date = parseDateFlexible(r.Date);
      const region = r.Regionname ? String(r.Regionname).trim() : null;
      if (!date || !region) return;

      const q = toQuarter(date); // { quarterIndex, quarterStart, year, quarter }
      parsedAll.push({
        region,
        date,
        ...q        // quarterIndex, quarterStart, year, quarter
      });
    });

    console.log('Time-series parsed rows:', parsedAll.length);

    if (!parsedAll.length) {
      container.append('div')
        .style('color', '#b91c1c')
        .style('margin-top', '8px')
        .text('No valid Date / Regionname data found. Check the CSV format.');
      return;
    }

    // ALL regions for stable color mapping
    allRegionsGlobal = Array.from(new Set(parsedAll.map(d => d.region))).sort(d3.ascending);

    // initial compute + render
    recomputeFromFilters();

    // re-run whenever global filters (region / time) change
    subscribeToGlobalFilters(() => {
      recomputeFromFilters();
    });

    // handle resize
    window.addEventListener('resize', () => {
      clearTimeout(window.__ts_resize);
      window.__ts_resize = setTimeout(render, 120);
    });
  }).catch(err => {
    console.error('Error loading CSV for time-series', err);
    container.append('div')
      .style('color', '#b91c1c')
      .text('Failed to load data for time-series chart. Check CSV path.');
  });

  // -------- recompute series given global filters --------
  function recomputeFromFilters() {
    const { region } = window.globalFilters;

    // IMPORTANT:
    // Panel 1 **ignores time filter** for the data itself (axis stays static).
    // Only region filter is applied here. Time filter is visual (greyed overlay)
    // and is shared via globalFilters for other panels.
    const filtered = parsedAll.filter(row => {
      const r = row.region;
      if (region && region !== 'ALL' && r !== region) return false;
      return true;
    });

    if (!filtered.length) {
      series = [];
      regionsInView = [];
      allDates = [];
      allValues = [];
      maxDate = null;
      render();   // will draw "no data" message
      return;
    }

    // aggregate: count sales per region x quarterIndex
    const aggMap = d3.rollup(
      filtered,
      v => v.length,
      d => d.region,
      d => d.quarterIndex
    );

    regionsInView = Array.from(aggMap.keys()).sort(d3.ascending);

    let allQuarterIdx = [];
    aggMap.forEach(regionMap => {
      allQuarterIdx = allQuarterIdx.concat(Array.from(regionMap.keys()));
    });

    const minQ = d3.min(allQuarterIdx);
    const maxQ = d3.max(allQuarterIdx);

    // build continuous series for each region (with interpolation)
    series = regionsInView.map(regionName => {
      const qMap = aggMap.get(regionName);

      const known = Array.from(qMap.entries())
        .map(([qi, count]) => ({ quarterIndex: qi, value: count }))
        .sort((a, b) => d3.ascending(a.quarterIndex, b.quarterIndex));

      const knownIdx = known.map(d => d.quarterIndex);

      function interpolatedValue(qi) {
        if (qMap.has(qi)) return qMap.get(qi);

        const prev = d3.max(knownIdx.filter(x => x < qi));
        const next = d3.min(knownIdx.filter(x => x > qi));

        if (prev != null && next != null) {
          const vPrev = qMap.get(prev);
          const vNext = qMap.get(next);
          const t = (qi - prev) / (next - prev);
          return vPrev + t * (vNext - vPrev);
        }

        return 0; // no neighbours → 0 sales
      }

      const points = [];
      for (let qi = minQ; qi <= maxQ; qi++) {
        const date = quarterIndexToDate(qi);
        points.push({
          region: regionName,
          quarterIndex: qi,
          date,
          value: interpolatedValue(qi)
        });
      }

      const { forecasts } = regressionAndForecast(points);
      return { region: regionName, points, forecasts };
    });

    const allPoints = series.flatMap(s => s.points);
    allDates = allPoints.map(d => d.date);
    allValues = allPoints.map(d => d.value);

    const allForecastDates = series.flatMap(s => s.forecasts.map(f => f.date));
    maxDate = d3.max(allDates.concat(allForecastDates));

    render();
  }

  // -------- render chart (uses current "series") --------
  function render() {
    const box = wrapper.node().getBoundingClientRect();
    const width = Math.max(320, box.width);
    const height = Math.max(260, box.height);

    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    const innerWidth = width - MARGIN.left - MARGIN.right;
    const innerHeight = height - MARGIN.top - MARGIN.bottom;

    rootG.attr('transform', `translate(${MARGIN.left},${MARGIN.top})`);
    rootG.selectAll('*').remove(); // clear previous

    const g = rootG.append('g');

    const { quarterFrom, quarterTo, region } = window.globalFilters;

    // if no data after filter, show message + bail
    if (!series.length || !allDates.length) {
      g.append('text')
        .attr('x', innerWidth / 2)
        .attr('y', innerHeight / 2)
        .attr('text-anchor', 'middle')
        .style('fill', '#6b7280')
        .text('No data in selected region / time range');
      return;
    }

    const x = d3.scaleTime()
      .domain([d3.min(allDates), maxDate])
      .range([0, innerWidth]);

    const y = d3.scaleLinear()
      .domain([0, d3.max(allValues) * 1.15])
      .nice()
      .range([innerHeight, 0]);

    const xAxis = d3.axisBottom(x)
      .ticks(d3.timeMonth.every(3))
      .tickFormat(quarterLabel)
      .tickSizeOuter(0);

    const yAxis = d3.axisLeft(y)
      .ticks(6)
      .tickSizeOuter(0);

    const gridX = d3.axisBottom(x)
      .ticks(d3.timeMonth.every(3))
      .tickSize(-innerHeight)
      .tickFormat('');

    const gridY = d3.axisLeft(y)
      .ticks(6)
      .tickSize(-innerWidth)
      .tickFormat('');

    g.append('g')
      .attr('class', 'ts-grid-x')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(gridX);

    g.append('g')
      .attr('class', 'ts-grid-y')
      .call(gridY);

    g.append('g')
      .attr('class', 'ts-x-axis')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis);

    g.append('g')
      .attr('class', 'ts-y-axis')
      .call(yAxis);

    g.append('text')
      .attr('class', 'ts-title')
      .attr('x', innerWidth / 2)
      .attr('y', -24)
      .attr('text-anchor', 'middle')
      .text('Per Quarter Sales in Different Region');

    g.append('text')
      .attr('x', innerWidth / 2)
      .attr('y', innerHeight + 40)
      .attr('text-anchor', 'middle')
      .style('font-size', '12px')
      .style('font-weight', 600)
      .text('Quarter Sold');

    g.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -innerHeight / 2)
      .attr('y', -54)
      .attr('text-anchor', 'middle')
      .style('font-size', '12px')
      .style('font-weight', 600)
      .text('Number of Sales');

    // STABLE color scale: all regions, not just filtered ones
    const color = d3.scaleOrdinal()
      .domain(allRegionsGlobal)
      .range(d3.schemeTableau10.concat(d3.schemeSet3));

    const area = d3.area()
      .x(d => x(d.date))
      .y0(innerHeight)
      .y1(d => y(d.value))
      .curve(d3.curveMonotoneX);

    const line = d3.line()
      .x(d => x(d.date))
      .y(d => y(d.value))
      .curve(d3.curveMonotoneX);

    const seriesG = g.append('g');

    // historical areas
    seriesG.selectAll('.ts-area')
      .data(series)
      .join('path')
      .attr('class', 'ts-area')
      .attr('fill', d => color(d.region))
      .attr('opacity', 0.2)
      .attr('d', d => area(d.points));

    // historical lines
    seriesG.selectAll('.ts-line')
      .data(series)
      .join('path')
      .attr('class', 'ts-line')
      .attr('stroke', d => color(d.region))
      .attr('d', d => line(d.points));

    // forecast lines
    const forecastLine = d3.line()
      .x(d => x(d.date))
      .y(d => y(d.value))
      .curve(d3.curveMonotoneX);

    seriesG.selectAll('.ts-forecast-line')
      .data(series.filter(s => s.forecasts.length))
      .join('path')
      .attr('class', 'ts-forecast-line')
      .attr('stroke', d => color(d.region))
      .attr('d', d => {
        const lastHist = d.points[d.points.length - 1];
        return forecastLine([lastHist, ...d.forecasts]);
      });

    // ===== points + multi-point tooltip when close =====
    const pointLayer = g.append('g').attr('class', 'ts-points');

    const pointData = [];
    series.forEach((s, si) => {
      s.points.forEach((p, pi) => {
        pointData.push({
          region: s.region,
          date: p.date,
          value: p.value,
          _id: `${si}-${pi}`  // unique id per point
        });
      });
    });

    // compute screen coords once per render
    pointData.forEach(d => {
      d.cx = x(d.date);
      d.cy = y(d.value);
    });

    const pointSel = pointLayer.selectAll('circle')
      .data(pointData, d => d._id)
      .join('circle')
      .attr('r', 3)
      .attr('fill', d => color(d.region))
      .attr('cx', d => d.cx)
      .attr('cy', d => d.cy)
      .on('mousemove', (event, d) => {
        const R = 8; // radius in pixels
        const R2 = R * R;
        const neighbors = pointData
          .filter(p => {
            const dx = p.cx - d.cx;
            const dy = p.cy - d.cy;
            return dx * dx + dy * dy <= R2;
          })
          .sort((a, b) => d3.descending(a.value, b.value));

        const ids = new Set(neighbors.map(p => p._id));
        pointSel
          .attr('r', p => ids.has(p._id) ? 5 : 3)
          .attr('opacity', p => ids.has(p._id) ? 1 : 0.25);

        const html = `
          <div class="title">${quarterLabel(d.date)}</div>
          ${neighbors.map(p => `
            <div>
              <span class="legend-dot" style="background:${color(p.region)}"></span>
              ${p.region}: ${p.value.toFixed(1)}
            </div>
          `).join('')}
        `;
        tooltip
          .style('opacity', 1)
          .style('transform', 'translateY(-2px)')
          .style('left', (event.clientX + 10) + 'px')
          .style('top', (event.clientY + 10) + 'px')
          .html(html);
      })
      .on('mouseleave', () => {
        tooltip.style('opacity', 0);
        pointSel.attr('r', 3).attr('opacity', 1);
      });

    // ===== GREY OUT unselected time range (visual only) =====
    if (quarterFrom != null && quarterTo != null) {
      const dFrom = quarterIndexToDate(quarterFrom);
      const dTo = quarterIndexToDate(quarterTo);
      if (dFrom && dTo) {
        const xFrom = x(dFrom);
        const xTo = x(dTo);
        const leftX = Math.min(xFrom, xTo);
        const rightX = Math.max(xFrom, xTo);

        const greyG = g.append('g').attr('class', 'ts-grey-mask');

        // left side
        if (leftX > 0) {
          greyG.append('rect')
            .attr('x', 0)
            .attr('y', 0)
            .attr('width', leftX)
            .attr('height', innerHeight)
            .attr('fill', '#f3f4f6')
            .attr('opacity', 0.9);
        }
        // right side
        if (rightX < innerWidth) {
          greyG.append('rect')
            .attr('x', rightX)
            .attr('y', 0)
            .attr('width', innerWidth - rightX)
            .attr('height', innerHeight)
            .attr('fill', '#f3f4f6')
            .attr('opacity', 0.9);
        }
      }
    }

    // ===== BRUSH for time range (over the whole chart area) =====
    const brush = d3.brushX()
      .extent([[0, 0], [innerWidth, innerHeight]])
      .on('end', event => {
        if (!event.sourceEvent) return; // ignore programmatic brush.move
        isBrushing = true;
        if (!event.selection) {
          // cleared → reset time filter
          setGlobalFilters({ quarterFrom: null, quarterTo: null });
        } else {
          const [x0, x1] = event.selection.map(x.invert);
          let qFrom = toQuarter(x0).quarterIndex;
          let qTo = toQuarter(x1).quarterIndex;
          if (qFrom > qTo) [qFrom, qTo] = [qTo, qFrom];
          setGlobalFilters({ quarterFrom: qFrom, quarterTo: qTo });
        }
        isBrushing = false;
      });

    const brushG = g.append('g')
      .attr('class', 'ts-brush')
      .call(brush);

    // reflect existing time filter in the brush, if any
    if (!isBrushing && quarterFrom != null && quarterTo != null) {
      const dFrom = quarterIndexToDate(quarterFrom);
      const dTo = quarterIndexToDate(quarterTo);
      if (dFrom && dTo) {
        brushG.call(brush.move, [x(dFrom), x(dTo)]);
      }
    }

    const brushOverlay = brushG.select('.overlay');   // the big invisible rect

    brushOverlay
      .style('cursor', 'crosshair')
      .on('mousemove', (event) => {
        // optional: don't show tooltip while actively dragging the brush
        if (event.buttons === 1) return;

        const [mx] = d3.pointer(event, g.node());   // g = inner group that uses x scale
        const date = x.invert(mx);

        // ---- find closest point PER REGION at this date ----
        const nearest = series
          .map(s => {
            const i = d3.bisector(d => d.date).center(s.points, date);
            const p = s.points[i];
            return p ? { region: s.region, date: p.date, value: p.value } : null;
          })
          .filter(Boolean)
          .sort((a,b) => d3.descending(a.value, b.value));

        if (!nearest.length) return;

        // build tooltip HTML 
        const html = `
          <div class="title">${quarterLabel(nearest[0].date)}</div>
          ${nearest.map(p => `
            <div>
              <span class="legend-dot" style="background:${color(p.region)}"></span>
              ${p.region}: ${p.value.toFixed(1)}
            </div>
          `).join('')}
        `;

        tooltip
          .style('opacity', 1)
          .style('left', (event.clientX + 10) + 'px')
          .style('top', (event.clientY + 10) + 'px')
          .html(html);
      })
      .on('mouseleave', () => {
        tooltip.style('opacity', 0);
      });


    // legend
    const legend = g.append('g')
      .attr('class', 'ts-legend')
      .attr('transform', `translate(${innerWidth + 16}, 0)`);

    const legendItem = legend.selectAll('.ts-legend-item')
      .data(regionsInView)
      .join('g')
      .attr('class', 'ts-legend-item')
      .attr('transform', (d, i) => `translate(0, ${i * 18})`);

    legendItem.append('rect')
      .attr('width', 12)
      .attr('height', 12)
      .attr('fill', d => color(d));

    legendItem.append('text')
      .attr('x', 18)
      .attr('y', 10)
      .text(d => d);

    // legend hover & click behaviour (sync with global region filter)
    legendItem
      .on('mouseenter', (_, regionName) => {
        seriesG.selectAll('.ts-area')
          .style('display', d => d.region === regionName ? null : 'none');
        seriesG.selectAll('.ts-line')
          .style('display', d => d.region === regionName ? null : 'none');
        seriesG.selectAll('.ts-forecast-line')
          .style('display', d => d.region === regionName ? null : 'none');
        pointSel
          .style('display', d => d.region === regionName ? null : 'none');
      })
      .on('mouseleave', () => {
        const currentRegion = window.globalFilters.region || 'ALL';
        if (currentRegion === 'ALL') {
          seriesG.selectAll('.ts-area').style('display', null);
          seriesG.selectAll('.ts-line').style('display', null);
          seriesG.selectAll('.ts-forecast-line').style('display', null);
          pointSel.style('display', null);
        } else {
          seriesG.selectAll('.ts-area')
            .style('display', d => d.region === currentRegion ? null : 'none');
          seriesG.selectAll('.ts-line')
            .style('display', d => d.region === currentRegion ? null : 'none');
          seriesG.selectAll('.ts-forecast-line')
            .style('display', d => d.region === currentRegion ? null : 'none');
          pointSel
            .style('display', d => d.region === currentRegion ? null : 'none');
        }
      })
      .on('click', (_, regionName) => {
        const current = window.globalFilters.region || 'ALL';
        const next = (current === regionName ? 'ALL' : regionName);
        setGlobalFilters({ region: next });
      });
  }
})();

// ==========================================================
// ================== MAP VISUAL (PANEL 2) ==================
// ==========================================================
(function priceMapChart() {
  const container = d3.select('#chart2');
  if (container.empty()) {
    console.warn('Map: #chart2 container not found');
    return;
  }

  container.append('div')
    .attr('class', 'map-title')
    .text('Melbourne House Prices Map');

  container.style('position', 'relative');

  const canvas = container.append('canvas').node();
  const ctx = canvas.getContext('2d');

  const tooltip = d3.select('body').append('div')
    .attr('class', 'map-tooltip');

  const legendWrap = container.append('div')
    .attr('class', 'legend-wrap');

  const legendTitle = legendWrap.append('div')
    .attr('class', 'legend-title')
    .text('Cluster avg price');

  const legendWidth = 180;
  const legendHeight = 12;

  const svgLegend = legendWrap.append('svg')
    .attr('width', legendWidth + 40)
    .attr('height', 40);

  const gradCanvas = legendWrap.append('canvas')
    .attr('width', legendWidth)
    .attr('height', legendHeight)
    .style('display', 'block')
    .style('margin', '4px 0 4px 20px')
    .node();

  const gradCtx = gradCanvas.getContext('2d');

  const POINTS_ZOOM_K = 6;
  let currentTransform = d3.zoomIdentity;
  let width = 800;
  let height = 500;

  let data = [];
  let projection;
  let quadtree;
  let delaunay;
  let currentHexBins = [];
  let colorPrice;
  let priceExtent;
  const fmtPrice = d3.format('~s');

  function updateLegendTitle(text) {
    legendTitle.text(text);
  }

  // ---------- LOAD DATA ----------
  d3.csv(CSV_PATH, d => {
    const lat = +d.Lattitude;   // column names: Lattitude / Longtitude
    const lon = +d.Longtitude;
    const price = +d.Price;
    if (!isFinite(lat) || !isFinite(lon) || !isFinite(price)) return null;
    return {
      lat,
      lon,
      price,
      Suburb: d.Suburb,
      Rooms: +d.Rooms,
      Type: d.Type
    };
  }).then(rows => {
    data = rows.filter(Boolean);
    console.log('Map rows loaded:', data.length, data[0]);

    if (!data.length) {
      container.append('div')
        .style('color', '#b91c1c')
        .style('margin-top', '8px')
        .text('Map: no valid Lattitude / Longtitude / Price rows.');
      return;
    }

    priceExtent = d3.extent(data, d => d.price);

    // darker low prices, still blue
    colorPrice = d3.scaleSequential()
      .domain(priceExtent)
      .interpolator(d3.interpolateRgb('#7fa6ff', '#002b80'));

    setupLayout(true);
    buildLegend();
    setupZoom();
    render();

    window.addEventListener('resize', () => {
      clearTimeout(window.__map_resize);
      window.__map_resize = setTimeout(() => {
        setupLayout(false);
        render();
      }, 120);
    });
  }).catch(err => {
    console.error('Error loading CSV for map', err);
    container.append('div')
      .style('color', '#b91c1c')
      .text('Failed to load data for map visual.');
  });

  // ---------- LAYOUT ----------
  function setupLayout(resetTransform) {
    const box = container.node().getBoundingClientRect();
    width = Math.max(320, box.width);
    height = Math.max(220, box.height);

    canvas.width = width;
    canvas.height = height;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';

    // projection centred roughly on Melbourne CBD
    const baseScale = 120000;
    const scaleFactor = Math.min(width, height) / 900;
    projection = d3.geoMercator()
      .center([144.9631, -37.8136])
      .translate([width / 2, height / 2])
      .scale(baseScale * scaleFactor);

    // precompute projected coords
    data.forEach(d => {
      const [x, y] = projection([d.lon, d.lat]);
      d.x = x;
      d.y = y;
    });

    quadtree = d3.quadtree()
      .x(d => d.x)
      .y(d => d.y)
      .addAll(data);

    delaunay = d3.Delaunay.from(data, d => d.x, d => d.y);

    if (resetTransform) currentTransform = d3.zoomIdentity;
  }

  // ---------- LEGEND ----------
  function buildLegend() {
    const img = gradCtx.createImageData(legendWidth, legendHeight);
    for (let x = 0; x < legendWidth; x++) {
      const t = x / (legendWidth - 1);
      const price = priceExtent[0] * (1 - t) + priceExtent[1] * t;
      const c = d3.color(colorPrice(price));
      for (let y = 0; y < legendHeight; y++) {
        const i = (y * legendWidth + x) * 4;
        img.data[i + 0] = c.r;
        img.data[i + 1] = c.g;
        img.data[i + 2] = c.b;
        img.data[i + 3] = 255;
      }
    }
    gradCtx.putImageData(img, 0, 0);

    svgLegend.selectAll('*').remove();

    const axisScale = d3.scaleLinear()
      .domain(priceExtent)
      .range([20, 20 + legendWidth]);

    const ticks = [
      priceExtent[0],
      (priceExtent[0] + priceExtent[1]) / 2,
      priceExtent[1]
    ];

    const currency = d3.format('$,.2s');

    const axis = d3.axisBottom(axisScale)
      .tickValues(ticks)
      .tickFormat(d => currency(d));

    svgLegend.attr('height', 55);

    svgLegend.append('g')
      .attr('transform', 'translate(0,30)')
      .call(axis);
  }

  // ---------- ZOOM ----------
  function setupZoom() {
    const zoom = d3.zoom()
      .scaleExtent([0.5, 32])
      .on('zoom', event => {
        currentTransform = event.transform;
        render();
        updateLegendTitle(
          currentTransform.k < POINTS_ZOOM_K
            ? 'Cluster avg price'
            : 'Listing price'
        );
      });

    d3.select(canvas).call(zoom);

    // Zoom controls (+ / -) overlay on map
    const zoomControls = container.append('div')
      .attr('class', 'map-zoom-controls');

    const ZOOM_STEP = 1.4;

    zoomControls.append('button')
      .attr('class', 'map-zoom-btn')
      .text('+')
      .on('click', () => {
        d3.select(canvas)
          .transition()
          .duration(250)
          .call(zoom.scaleBy, ZOOM_STEP);
      });

    zoomControls.append('button')
      .attr('class', 'map-zoom-btn')
      .text('−')
      .on('click', () => {
        d3.select(canvas)
          .transition()
          .duration(250)
          .call(zoom.scaleBy, 1 / ZOOM_STEP);
      });
  }

  function makeHexbin() {
    const r = 16 / currentTransform.k; // smaller radius when zoomed in
    return d3.hexbin()
      .x(d => d.x)
      .y(d => d.y)
      .radius(r)
      .extent([[0, 0], [width, height]]);
  }

  // ---------- RENDER ----------
  function render() {
    const t = currentTransform;
    ctx.clearRect(0, 0, width, height);

    if (t.k < POINTS_ZOOM_K) {
      // hex mode
      const pts = data.map(d => ({
        x: t.applyX(d.x),
        y: t.applyY(d.y),
        price: d.price
      }));

      const hexbin = makeHexbin();
      const rHex = hexbin.radius();

      currentHexBins = hexbin(pts).map(bin => {
        const avg = d3.mean(bin, p => p.price);
        const path = new Path2D(hexbin.hexagon());
        return { x: bin.x, y: bin.y, n: bin.length, avg, path, r: rHex };
      });

      currentHexBins.forEach(h => {
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.globalAlpha = Math.min(0.2 + h.n / 20, 0.9);
        const c = d3.color(colorPrice(h.avg));
        ctx.fillStyle = c ? c.formatRgb() : '#ccc';
        ctx.fill(h.path);
        ctx.restore();
      });

    } else {
      // point mode
      const r = Math.max(1.2, 2.5 / Math.sqrt(t.k));
      const vx0 = -10, vy0 = -10, vx1 = width + 10, vy1 = height + 10;

      quadtree.visit((node, x0, y0, x1, y1) => {
        const X0 = t.applyX(x0), Y0 = t.applyY(y0);
        const X1 = t.applyX(x1), Y1 = t.applyY(y1);
        if (X1 < vx0 || X0 > vx1 || Y1 < vy0 || Y0 > vy1) return true;

        if (!node.length) {
          const d = node.data;
          const x = t.applyX(d.x);
          const y = t.applyY(d.y);
          if (x > vx0 && x < vx1 && y > vy0 && y < vy1) {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            const c = d3.color(colorPrice(d.price));
            ctx.fillStyle = `rgba(${c.r},${c.g},${c.b},0.78)`;
            ctx.fill();
          }
        }
        return false;
      });
    }
  }

  // ---------- HOVER ----------
  d3.select(canvas)
    .on('mousemove', event => {
      const [mx, my] = d3.pointer(event);
      const t = currentTransform;

      if (t.k < POINTS_ZOOM_K) {
        let hit = null;
        const expand = 1.1;
        for (const h of currentHexBins) {
          const dx = mx - h.x;
          const dy = my - h.y;
          if (dx * dx + dy * dy <= (h.r * expand) * (h.r * expand)) {
            hit = h;
            break;
          }
        }

        if (hit) {
          tooltip
            .style('opacity', 1)
            .style('transform', 'translateY(-2px)')
            .style('left', (event.clientX + 10) + 'px')
            .style('top', (event.clientY + 10) + 'px')
            .html(
              `<b>Cluster</b><br>` +
              `Homes: ${hit.n}<br>` +
              `Avg price: $${fmtPrice(hit.avg || 0)}`
            );
        } else {
          tooltip.style('opacity', 0);
        }
      } else {
        const wx = t.invertX(mx);
        const wy = t.invertY(my);
        const i = delaunay.find(wx, wy);
        const d = data[i];
        const sx = t.applyX(d.x);
        const sy = t.applyY(d.y);
        const dist = Math.hypot(mx - sx, my - sy);
        const hoverRadius = Math.max(6, 10 / Math.sqrt(t.k));

        if (dist <= hoverRadius) {
          tooltip
            .style('opacity', 1)
            .style('transform', 'translateY(-2px)')
            .style('left', (event.clientX + 10) + 'px')
            .style('top', (event.clientY + 10) + 'px')
            .html(
              `<b>${d.Suburb || 'Property'}</b><br>` +
              `Price: $${fmtPrice(d.price || 0)}<br>` +
              `Rooms: ${Number.isFinite(d.Rooms) ? d.Rooms : '—'}<br>` +
              `Type: ${d.Type || '—'}`
            );
        } else {
          tooltip.style('opacity', 0);
        }
      }
    })
    .on('mouseleave', () => tooltip.style('opacity', 0));

})();

// ===========================================================
// ======== PANEL 3: Scatter plot – Price vs Feature =========
// ===========================================================
(function priceFeatureScatterChart() {
  const panel = d3.select('#chart3');
  if (panel.empty()) return;

  const MARGIN_SC = { top: 50, right: 320, bottom: 60, left: 80 };

  const FEATURE_OPTIONS = [
    { key: 'Rooms',     label: 'Rooms' },
    { key: 'Bedroom2',  label: 'Bedrooms (Bedroom2)' },
    { key: 'Car',       label: 'Car Spaces' },
    { key: 'Landsize',  label: 'Land size (m²)' }
  ];

  // ---------- layout wrappers ----------
  const wrapper = panel.append('div').attr('class', 'sc-wrapper');

  const chartArea = wrapper.append('div')
    .attr('class', 'sc-chart-area');

  const controls = wrapper.append('div')
    .attr('class', 'sc-controls');

  const controlsLeft = controls.append('div')
    .attr('class', 'sc-controls-left');

  controlsLeft.append('span')
    .attr('class', 'sc-label')
    .text('X-axis feature:');

  const xSelect = controlsLeft.append('select')
    .attr('class', 'sc-select');

  xSelect.selectAll('option')
    .data(FEATURE_OPTIONS)
    .join('option')
    .attr('value', d => d.key)
    .text(d => d.label);

  const controlsRight = controls.append('div')
    .attr('class', 'sc-controls-right');

  const autoBtn = controlsRight.append('button')
    .attr('class', 'sc-autoplay-btn')
    .text('Auto-play: OFF');

  const svg = chartArea.append('svg')
    .attr('width', '100%')
    .attr('height', '100%');

  const rootG = svg.append('g');
  const g = rootG.append('g');
  const gridXg = g.append('g').attr('class', 'sc-grid-x');
  const gridYg = g.append('g').attr('class', 'sc-grid-y');
  const xAxisG = g.append('g').attr('class', 'sc-x-axis');
  const yAxisG = g.append('g').attr('class', 'sc-y-axis');
  const titleText = g.append('text').attr('class', 'sc-title');
  const xLabel = g.append('text');
  const yLabel = g.append('text');
  const pointsG = g.append('g').attr('class', 'sc-points');
  const legendG = rootG.append('g').attr('class', 'sc-legend');

  const tooltip = d3.select('body').append('div')
    .attr('class', 'sc-tooltip');

  let data = [];
  let allRegions = [];
  let currentFeatureIdx = 0;
  let autoPlayOn = false;
  let autoTimer = null;

  const color = d3.scaleOrdinal();

  // ---------- load data (with quarterIndex for time filter) ----------
  d3.csv(CSV_PATH, d => {
    const price = +d.Price;
    const rooms = +d.Rooms;
    const bed2  = +d.Bedroom2;
    const car   = +d.Car;
    const land  = +d.Landsize;
    const region = d.Regionname ? String(d.Regionname).trim() : null;

    if (!isFinite(price) || !region) return null;

    // parse dd/mm/yyyy -> quarterIndex for time filter
    const dateStr = d.Date && d.Date.trim();
    let quarterIndex = null;
    if (dateStr) {
      const parts = dateStr.split('/');
      if (parts.length === 3) {
        const day   = +parts[0];
        const month = +parts[1];
        const year  = +parts[2];
        if (year && month) {
          const q = Math.floor((month - 1) / 3) + 1;   // 1..4
          quarterIndex = year * 4 + q;
        }
      }
    }

    return {
      Price: price,
      Rooms: isFinite(rooms) ? rooms : null,
      Bedroom2: isFinite(bed2) ? bed2 : null,
      Car: isFinite(car) ? car : null,
      Landsize: isFinite(land) ? land : null,
      Regionname: region,
      Suburb: d.Suburb || '',
      quarterIndex
    };
  }).then(rows => {
    data = rows.filter(Boolean);
    if (!data.length) {
      panel.append('div')
        .style('color', '#b91c1c')
        .text('No valid data for feature vs price scatter.');
      return;
    }

    allRegions = Array.from(new Set(data.map(d => d.Regionname))).sort(d3.ascending);
    color.domain(allRegions).range(d3.schemeTableau10.concat(d3.schemeSet3));

    xSelect.property('value', FEATURE_OPTIONS[0].key);
    setupInteractions();

    // re-render when global filters change (region + time)
    subscribeToGlobalFilters(() => render(false));

    render(false);

    window.addEventListener('resize', () => {
      clearTimeout(window.__sc_resize);
      window.__sc_resize = setTimeout(() => render(false), 120);
    });
  }).catch(err => {
    console.error('Error loading CSV for scatter', err);
    panel.append('div')
      .style('color', '#b91c1c')
      .text('Failed to load data for scatter visual.');
  });

  // ---------- interactions ----------
  function setupInteractions() {
    xSelect.on('change', function () {
      const key = this.value;
      const idx = FEATURE_OPTIONS.findIndex(f => f.key === key);
      if (idx >= 0) currentFeatureIdx = idx;
      stopAutoPlay();
      render(true);
    });

    autoBtn.on('click', () => {
      if (autoPlayOn) stopAutoPlay(); else startAutoPlay();
    });

    updateAutoBtn();
  }

  function startAutoPlay() {
    stopAutoPlay();
    autoPlayOn = true;
    updateAutoBtn();
    autoTimer = setInterval(() => {
      currentFeatureIdx = (currentFeatureIdx + 1) % FEATURE_OPTIONS.length;
      xSelect.property('value', FEATURE_OPTIONS[currentFeatureIdx].key);
      render(true);
    }, 3000);
  }

  function stopAutoPlay() {
    if (autoTimer !== null) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
    autoPlayOn = false;
    updateAutoBtn();
  }

  function updateAutoBtn() {
    autoBtn
      .text(autoPlayOn ? 'Auto-play: ON' : 'Auto-play: OFF')
      .classed('on', autoPlayOn);
  }

  // ---------- render ----------
  function render(animate) {
    if (!data.length) return;

    const feature = FEATURE_OPTIONS[currentFeatureIdx];
    const featureKey = feature.key;

    // apply BOTH global region + time filters
    const filtered = data.filter(d => {
      if (d[featureKey] == null) return false;
      return passesGlobalFilters({
        Regionname: d.Regionname,
        quarterIndex: d.quarterIndex
      });
    });

    if (!filtered.length) {
      pointsG.selectAll('circle').remove();
      legendG.selectAll('*').remove();

      const box = chartArea.node().getBoundingClientRect();
      const width = Math.max(320, box.width);
      const height = Math.max(230, box.height);

      svg
        .attr('viewBox', `0 0 ${width} ${height}`)
        .attr('preserveAspectRatio', 'xMidYMid meet');

      rootG.attr('transform', `translate(${MARGIN_SC.left},${MARGIN_SC.top})`);
      const innerWidth = width - MARGIN_SC.left - MARGIN_SC.right;

      titleText
        .attr('x', innerWidth / 2)
        .attr('y', -20)
        .attr('text-anchor', 'middle')
        .text(`Price vs ${feature.label} by Region (no data in range)`);
      return;
    }

    // regions present in this filtered view (for legend)
    const regionsInView = Array.from(new Set(filtered.map(d => d.Regionname)))
      .sort(d3.ascending);

    const box = chartArea.node().getBoundingClientRect();
    const width = Math.max(320, box.width);
    const height = Math.max(230, box.height);

    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    rootG.attr('transform', `translate(${MARGIN_SC.left},${MARGIN_SC.top})`);

    const innerWidth = width - MARGIN_SC.left - MARGIN_SC.right;
    const innerHeight = height - MARGIN_SC.top - MARGIN_SC.bottom;

    // ===== X SCALE with outlier handling for Landsize =====
    let xMin = d3.min(filtered, d => d[featureKey]);
    let xMax = d3.max(filtered, d => d[featureKey]);

    if (featureKey === 'Landsize') {
      const values = filtered
        .map(d => d.Landsize)
        .filter(v => v != null)
        .sort(d3.ascending);

      // cap at 99.5th percentile – keeps anomaly from stretching the axis
      const q995 = d3.quantileSorted(values, 0.995);
      if (q995 != null) {
        xMax = q995;
      }
    }

    const x = d3.scaleLinear()
      .domain([xMin, xMax]).nice()
      .range([0, innerWidth]);

    const y = d3.scaleLinear()
      .domain([0, d3.max(filtered, d => d.Price) * 1.05]).nice()
      .range([innerHeight, 0]);

    const xAxis = d3.axisBottom(x).ticks(6).tickSizeOuter(0);
    const yAxis = d3.axisLeft(y).ticks(6).tickSizeOuter(0);
    const gridX = d3.axisBottom(x).ticks(6).tickSize(-innerHeight).tickFormat('');
    const gridY = d3.axisLeft(y).ticks(6).tickSize(-innerWidth).tickFormat('');

    gridXg
      .attr('transform', `translate(0,${innerHeight})`)
      .call(gridX);

    gridYg.call(gridY);

    xAxisG
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis);

    yAxisG.call(yAxis);

    titleText
      .attr('x', innerWidth / 2)
      .attr('y', -20)
      .attr('text-anchor', 'middle')
      .text(`Price vs ${feature.label} by Region`);

    xLabel
      .attr('x', innerWidth / 2)
      .attr('y', innerHeight + 40)
      .attr('text-anchor', 'middle')
      .style('font-size', '12px')
      .style('font-weight', 600)
      .text(feature.label);

    yLabel
      .attr('transform', 'rotate(-90)')
      .attr('x', -innerHeight / 2)
      .attr('y', -70)
      .attr('text-anchor', 'middle')
      .style('font-size', '12px')
      .style('font-weight', 600)
      .text('Price (AUS$)');

    // ---- points with screen coords for tooltip clustering ----
    const xCap = x.domain()[1];

    const pts = filtered.map((d, i) => {
      const rawX = d[featureKey];
      const clippedX = (featureKey === 'Landsize')
        ? Math.min(rawX, xCap)   // push outliers to right edge
        : rawX;

      return {
        id: i,
        xVal: rawX,              // true value
        xPlot: clippedX,         // plotted value
        Price: d.Price,
        Regionname: d.Regionname,
        Suburb: d.Suburb,
        cx: x(clippedX),
        cy: y(d.Price)
      };
    });

    const sel = pointsG.selectAll('circle')
      .data(pts, d => d.id);

    sel.exit().remove();

    const enter = sel.enter().append('circle')
      .attr('r', 0)
      .attr('cx', d => d.cx)
      .attr('cy', d => d.cy)
      .attr('opacity', 0);

    const merged = enter.merge(sel);

    const t = animate
      ? d3.transition().duration(800).ease(d3.easeCubicOut)
      : null;

    if (animate && t) {
      merged.transition(t)
        .attr('cx', d => d.cx)
        .attr('cy', d => d.cy)
        .attr('r', 3)
        .attr('fill', d => color(d.Regionname))
        .attr('opacity', 1);
    } else {
      merged
        .attr('cx', d => d.cx)
        .attr('cy', d => d.cy)
        .attr('r', 3)
        .attr('fill', d => color(d.Regionname))
        .attr('opacity', 1);
    }

    // ---- tooltip cluster within radius ----
    const R = 8;
    const R2 = R * R;
    const fmtPrice = d3.format('$,');

    merged
      .on('mousemove', (event, d) => {
        const neighbors = pts.filter(p => {
          const dx = p.cx - d.cx;
          const dy = p.cy - d.cy;
          return dx * dx + dy * dy <= R2;
        }).sort((a, b) => d3.descending(a.Price, b.Price));

        const ids = new Set(neighbors.map(p => p.id));
        merged
          .attr('r', p => ids.has(p.id) ? 5 : 3)
          .attr('opacity', p => ids.has(p.id) ? 1 : 0.25);

        const html = `
          <div class="title">${feature.label} vs Price</div>
          <div><span class="dim">Points in cluster:</span> ${neighbors.length}</div>
          <hr style="border:none;border-top:1px solid #e5e7eb;margin:4px 0;">
          ${neighbors.slice(0, 6).map(p => {
            const isOutlier = (featureKey === 'Landsize' && p.xVal > xCap);
            const extra = isOutlier ? ' (outlier)' : '';
            return `
              <div>
                <span class="legend-dot" style="background:${color(p.Regionname)}"></span>
                ${p.Regionname} – ${fmtPrice(p.Price)} ( ${featureKey}: ${p.xVal}${extra} )
              </div>
            `;
          }).join('')}
          ${neighbors.length > 6 ? `<div class="dim">+ ${neighbors.length - 6} more…</div>` : ''}
        `;
        tooltip
          .style('opacity', 1)
          .style('transform', 'translateY(-2px)')
          .style('left', (event.clientX + 10) + 'px')
          .style('top', (event.clientY + 10) + 'px')
          .html(html);
      })
      .on('mouseleave', () => {
        tooltip.style('opacity', 0);
        merged
          .attr('r', 3)
          .attr('opacity', 1);
      });

    // ---- legend (only regions that appear in filtered data) ----
    legendG.selectAll('*').remove();

    const legendX = MARGIN_SC.left + innerWidth + 25;
    const legendY = MARGIN_SC.top;

    legendG.attr('transform', `translate(${legendX},${legendY})`);

    const legendItem = legendG.selectAll('.sc-legend-item')
      .data(regionsInView)
      .join('g')
      .attr('class', 'sc-legend-item')
      .attr('transform', (d, i) => `translate(0, ${i * 16})`);

    legendItem.append('rect')
      .attr('width', 12)
      .attr('height', 12)
      .attr('fill', d => color(d));

    legendItem.append('text')
      .attr('x', 18)
      .attr('y', 10)
      .text(d => d);

    // legend hover & click: show only that region on hover,
    // and click syncs global region filter (so Panel 1 follows too)
    legendItem
      .on('mouseenter', (_, regionName) => {
        merged.style('display', d => d.Regionname === regionName ? null : 'none');
      })
      .on('mouseleave', () => {
        merged.style('display', null);
      })
      .on('click', (_, regionName) => {
        const current = window.globalFilters.region || 'ALL';
        const next = (current === regionName ? 'ALL' : regionName);
        setGlobalFilters({ region: next });
      });
  }

})();

// =======================================================================
// ============ PANEL 4: Median Price by Region (bar chart) =============
// =======================================================================
(function medianPriceByRegionChart() {
  const panel = d3.select('#chart4');
  if (panel.empty()) return;

  const MARGIN_RP = { top: 40, right: 80, bottom: 50, left: 180 };

  const chartArea = panel.append('div')
    .attr('class', 'rp-chart-area');

  const svg = chartArea.append('svg')
    .attr('width', '100%')
    .attr('height', '100%');

  const rootG = svg.append('g');
  const g = rootG.append('g');
  const xAxisG = g.append('g').attr('class', 'rp-x-axis');
  const yAxisG = g.append('g').attr('class', 'rp-y-axis');
  const barsG = g.append('g');
  const titleText = g.append('text').attr('class', 'rp-title');

  const tooltip = d3.select('body').append('div')
    .attr('class', 'rp-tooltip');

  let fullData = [];       // all rows with Region + Price + quarterIndex
  let regionStats = [];    // aggregated stats used for plotting

  const currency = d3.format('$,.0f');

  // ---------- load data ----------
  d3.csv(CSV_PATH, d => {
    const price = +d.Price;
    const region = d.Regionname && d.Regionname.trim();
    const dateStr = d.Date && d.Date.trim();
    if (!isFinite(price) || !region || !dateStr) return null;

    // parse dd/mm/yyyy to quarterIndex
    const [day, month, year] = dateStr.split('/').map(Number);
    if (!year || !month) return null;

    const q = Math.floor((month - 1) / 3) + 1;     // 1..4
    const quarterIndex = year * 4 + q;

    return { Regionname: region, Price: price, quarterIndex };
  }).then(rows => {
    fullData = rows.filter(Boolean);
    if (!fullData.length) {
      panel.append('div')
        .style('color', '#b91c1c')
        .text('No valid Regionname / Price data for median price chart.');
      return;
    }

    // compute initial stats and render
    recomputeStats();

    // respond to global filter changes (region + time)
    subscribeToGlobalFilters(() => {
      recomputeStats();
    });

    // handle resize
    window.addEventListener('resize', () => {
      clearTimeout(window.__rp_resize);
      window.__rp_resize = setTimeout(render, 120);
    });
  }).catch(err => {
    console.error('Error loading CSV for median price chart', err);
    panel.append('div')
      .style('color', '#b91c1c')
      .text('Failed to load data for median price chart.');
  });

  // ---------- recompute stats based on filters ----------
  function recomputeStats() {
    const filteredRows = fullData.filter(row =>
      passesGlobalFilters({
        Regionname: row.Regionname,
        quarterIndex: row.quarterIndex
      })
    );

    if (!filteredRows.length) {
      regionStats = [];
      render();
      return;
    }

    const grouped = d3.group(filteredRows, d => d.Regionname);

    regionStats = Array.from(grouped, ([region, values]) => {
      const prices = values.map(v => v.Price).sort(d3.ascending);
      const median = d3.quantileSorted(prices, 0.5);
      const q1 = d3.quantileSorted(prices, 0.25);
      const q3 = d3.quantileSorted(prices, 0.75);
      const min = prices[0];
      const max = prices[prices.length - 1];
      const IQR = q3 - q1;
      return {
        Regionname: region,
        medianPrice: median,
        q1,
        q3,
        min,
        max,
        IQR,
        count: prices.length
      };
    }).sort((a, b) => d3.descending(a.medianPrice, b.medianPrice));

    render();
  }

  // ---------- render chart ----------
  function render() {
    const box = chartArea.node().getBoundingClientRect();
    const width = Math.max(360, box.width);
    const height = Math.max(260, box.height);

    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    rootG.attr('transform', `translate(${MARGIN_RP.left},${MARGIN_RP.top})`);

    const innerWidth = width - MARGIN_RP.left - MARGIN_RP.right;
    const innerHeight = height - MARGIN_RP.top - MARGIN_RP.bottom;

    // if nothing after filtering, just clear axes & bars
    if (!regionStats.length) {
      xAxisG.selectAll('*').remove();
      yAxisG.selectAll('*').remove();
      barsG.selectAll('*').remove();
      titleText
        .attr('x', innerWidth / 2)
        .attr('y', -16)
        .attr('text-anchor', 'middle')
        .text('Median House Price by Region (no data in range)');
      return;
    }

    const y = d3.scaleBand()
      .domain(regionStats.map(d => d.Regionname))
      .range([0, innerHeight])
      .padding(0.18);

    const x = d3.scaleLinear()
      .domain([0, d3.max(regionStats, d => d.medianPrice) * 1.1])
      .nice()
      .range([0, innerWidth]);

    const color = d3.scaleSequential()
      .domain(d3.extent(regionStats, d => d.medianPrice))
      .interpolator(t => d3.interpolateBlues(0.35 + t * 0.55));

    const xAxis = d3.axisBottom(x)
      .ticks(5)
      .tickFormat(d => currency(d));

    const yAxis = d3.axisLeft(y).tickSizeOuter(0);

    xAxisG
      .attr('transform', `translate(0,${innerHeight})`)
      .call(xAxis);

    yAxisG.call(yAxis);

    titleText
      .attr('x', innerWidth / 2)
      .attr('y', -16)
      .attr('text-anchor', 'middle')
      .text('Median House Price by Region');

    // x-axis label
    g.selectAll('.rp-x-label').data([null]).join('text')
      .attr('class', 'rp-x-label')
      .attr('x', innerWidth / 2)
      .attr('y', innerHeight + 38)
      .attr('text-anchor', 'middle')
      .style('font-size', '12px')
      .style('font-weight', 600)
      .text('Median Price (AUS$)');

    // bars
    const bars = barsG.selectAll('rect')
      .data(regionStats, d => d.Regionname);

    bars.exit().remove();

    bars.enter().append('rect')
      .attr('class', 'rp-bar')
      .attr('x', 0)
      .attr('y', d => y(d.Regionname))
      .attr('height', y.bandwidth())
      .attr('width', 0)
      .attr('fill', d => color(d.medianPrice))
      .merge(bars)
      .transition()
      .duration(800)
      .attr('y', d => y(d.Regionname))
      .attr('height', y.bandwidth())
      .attr('width', d => x(d.medianPrice))
      .attr('fill', d => color(d.medianPrice));

    // hover tooltip
    barsG.selectAll('rect')
      .on('mousemove', (event, d) => {
        const html = `
          <div class="title">${d.Regionname}</div>
          <div>Median price: <b>${currency(d.medianPrice)}</b></div>
          <div class="dim">Sales count: ${d.count}</div>
          <div class="dim">Min: ${currency(d.min)} &nbsp;&nbsp; Max: ${currency(d.max)}</div>
          <div class="dim">Q1: ${currency(d.q1)} &nbsp;&nbsp; Q3: ${currency(d.q3)}</div>
          <div class="dim">IQR: ${currency(d.IQR)}</div>
        `;
        tooltip
          .style('opacity', 1)
          .style('transform', 'translateY(-2px)')
          .style('left', (event.clientX + 10) + 'px')
          .style('top', (event.clientY + 10) + 'px')
          .html(html);
      })
      .on('mouseleave', () => {
        tooltip.style('opacity', 0);
      });
  }
})();

// ====================== END  =======================

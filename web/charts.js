/* 素账 · ClearLedger — Pure SVG Donut & 6-Month Trend Charts */

import { formatCurrency, sanitizeColor } from "./store.js";

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Pure SVG Donut Chart for Category Expense Breakdown
 */
export function buildDonutSvg(breakdown = [], totalExpense = 0) {
  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const r = 78;
  const strokeWidth = 24;
  const circ = 2 * Math.PI * r;

  if (!breakdown.length || totalExpense <= 0) {
    return `
      <svg class="donut-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="暂无支出分类数据">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-alt)" stroke-width="${strokeWidth}" />
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" class="svg-center-label">本月支出</text>
        <text x="${cx}" y="${cy + 20}" text-anchor="middle" class="svg-center-val">¥0</text>
      </svg>
    `;
  }

  let offset = 0;
  const gap = breakdown.length > 1 ? 2.5 : 0;
  const arcs = breakdown.map((item) => {
    const amt = Number(item.amount) || 0;
    const pct = Number(item.pct) || 0;
    const safeColor = sanitizeColor(item.color);
    const rawLen = (amt / totalExpense) * circ;
    const len = Math.max(2, rawLen - gap);
    const dashOffset = -offset;
    offset += rawLen;
    return `
      <circle
        class="donut-seg"
        cx="${cx}" cy="${cy}" r="${r}"
        fill="none"
        stroke="${esc(safeColor)}"
        stroke-width="${strokeWidth}"
        stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}"
        stroke-dashoffset="${dashOffset.toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})"
        data-category="${esc(item.category)}"
        data-amount="${amt}"
        data-pct="${pct}"
      >
        <title>${esc(item.category)}：${esc(formatCurrency(amt))} (${pct}%)</title>
      </circle>
    `;
  }).join("");

  return `
    <svg class="donut-svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="支出分类占比环形图">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-alt)" stroke-width="${strokeWidth}" />
      ${arcs}
      <text x="${cx}" y="${cy - 6}" text-anchor="middle" class="svg-center-label">本月支出</text>
      <text x="${cx}" y="${cy + 18}" text-anchor="middle" class="svg-center-val">${esc(formatCurrency(totalExpense, { compact: totalExpense >= 100000 }))}</text>
    </svg>
  `;
}

/**
 * Pure SVG 6-Month Cashflow (Grouped Bars) + Net Worth (Smooth Line) Chart
 */
export function buildTrendSvg(rows = []) {
  const W = 540;
  const H = 236;
  const pad = { top: 22, right: 20, bottom: 32, left: 50 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  if (!rows.length) {
    return `<svg class="trend-svg" viewBox="0 0 ${W} ${H}"></svg>`;
  }

  const maxFlow = Math.max(
    1000,
    ...rows.map((r) => Math.max(r.income || 0, r.expense || 0))
  );
  // Round maxFlow up to a clean tick
  const flowStep = Math.pow(10, Math.floor(Math.log10(maxFlow)));
  const niceMax = Math.ceil(maxFlow / (flowStep / 2)) * (flowStep / 2);

  const nwValues = rows.map((r) => r.netWorth || 0);
  const nwMin = Math.min(...nwValues);
  const nwMax = Math.max(...nwValues);
  const nwSpan = Math.max(1000, nwMax - nwMin);
  const nwPadMin = nwMin - nwSpan * 0.18;
  const nwPadMax = nwMax + nwSpan * 0.18;

  const yFlow = (v) => pad.top + plotH - (v / niceMax) * plotH;
  const yNw = (v) => pad.top + plotH - ((v - nwPadMin) / (nwPadMax - nwPadMin)) * plotH;

  const slotW = plotW / rows.length;
  const barW = Math.min(18, slotW * 0.24);
  const barGap = 4;

  // Horizontal grid lines (4 ticks)
  const gridLines = [0, 0.33, 0.66, 1].map((t) => {
    const val = niceMax * t;
    const y = yFlow(val);
    return `
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" class="svg-grid" />
      <text x="${pad.left - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="svg-axis-text">${esc(formatCurrency(val, { compact: true }))}</text>
    `;
  }).join("");

  const barsAndLabels = rows.map((r, i) => {
    const inc = Number(r.income) || 0;
    const exp = Number(r.expense) || 0;
    const cx = pad.left + slotW * i + slotW / 2;
    const incH = Math.max(2, (inc / niceMax) * plotH);
    const expH = Math.max(2, (exp / niceMax) * plotH);
    const incY = pad.top + plotH - incH;
    const expY = pad.top + plotH - expH;

    return `
      <g class="trend-col" data-index="${i}">
        <rect x="${(cx - barW - barGap / 2).toFixed(1)}" y="${incY.toFixed(1)}" width="${barW.toFixed(1)}" height="${incH.toFixed(1)}" rx="4" class="bar-income">
          <title>${esc(r.month)} 收入：${esc(formatCurrency(inc))}</title>
        </rect>
        <rect x="${(cx + barGap / 2).toFixed(1)}" y="${expY.toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" rx="4" class="bar-expense">
          <title>${esc(r.month)} 支出：${esc(formatCurrency(exp))}</title>
        </rect>
        <text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" class="svg-axis-text">${esc(r.label)}</text>
      </g>
    `;
  }).join("");

  const linePts = rows.map((r, i) => {
    const cx = pad.left + slotW * i + slotW / 2;
    const nw = Number(r.netWorth) || 0;
    const cy = yNw(nw);
    return { cx, cy, r, nw };
  });

  const polylinePoints = linePts.map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(" ");
  const dots = linePts.map((p, i) => `
    <circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="4.2" class="nw-dot" data-index="${i}">
      <title>${esc(p.r.month)} 净资产：${esc(formatCurrency(p.nw))}</title>
    </circle>
  `).join("");

  return `
    <svg class="trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="近 6 个月收支与净资产趋势图">
      ${gridLines}
      ${barsAndLabels}
      <polyline fill="none" points="${polylinePoints}" class="nw-line" />
      ${dots}
    </svg>
  `;
}

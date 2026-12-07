/* 素账 · ClearLedger — Main UI Controller */

import {
  ACCOUNT_TYPES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  MAX_BACKUP_BYTES,
  STORAGE_KEY,
  applyAccountDelta,
  applyCategorizationRules,
  clearSampleData,
  computeCategoryBudgets,
  computeDailyHeatmap,
  computeGoalsSummary,
  computeMonthlyInsights,
  computeMonthlySummary,
  computeNetWorth,
  computeSixMonthTrend,
  computeSubscriptionsSummary,
  computeTxFingerprint,
  contributeToGoal,
  decryptBackup,
  encryptBackup,
  exportLedgerCsv,
  exportMarkdownReport,
  formatCurrency,
  formatDateISO,
  formatMonthISO,
  getCategoryColor,
  loadState,
  parseQuickEntry,
  postSubscription,
  sanitizeBudgetStatus,
  sanitizeColor,
  sanitizeTxType,
  saveState,
  shiftMonth,
  uid,
  validateBackupPayload,
} from "./store.js";
import { SAMPLE_WECHAT_CSV, parseStatementCsv } from "./csv-import.js";
import { buildDonutSvg, buildTrendSvg } from "./charts.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

let state = loadState();
let activeView = "overview";
let activeMonth = formatMonthISO();
let pendingCsvResult = null;
let toastTimer = null;
let paletteIndex = 0;
let pendingSwWorker = null;

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3000);
}

function showSyncBanner(msg) {
  const banner = $("#sync-banner");
  const textEl = $("#sync-banner-text");
  if (textEl && msg) textEl.textContent = msg;
  if (banner) banner.hidden = false;
}

function persistAndRender({ force = false } = {}) {
  const res = saveState(state, { force });
  if (!res.ok) {
    if (res.conflict) {
      showSyncBanner(res.error);
    }
    showToast(res.error || "保存失败");
  }
  renderAll();
  return res;
}

function applyTheme() {
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved = state.theme === "system" ? (prefersDark ? "dark" : "light") : state.theme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.palette = state.palette || "paper";
  document.documentElement.dataset.privacy = state.privacyMode ? "true" : "false";

  const privBtn = $("#btn-privacy");
  if (privBtn) {
    privBtn.setAttribute("aria-pressed", String(Boolean(state.privacyMode)));
    privBtn.textContent = state.privacyMode ? "已隐匿" : "隐匿";
  }

  $$("#theme-group [data-theme-val]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.themeVal === state.theme));
  });
  $$("#palette-group [data-palette-val]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.paletteVal === state.palette));
  });
}

function switchView(view) {
  activeView = view;
  $$(".view-tab").forEach((tab) => {
    tab.setAttribute("aria-selected", String(tab.dataset.view === view));
  });
  $("#view-overview").hidden = view !== "overview";
  $("#view-analytics").hidden = view !== "analytics";
  $("#view-import").hidden = view !== "import";
  renderAll();
}

function downloadFile(filename, content, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function populateSelectOptions() {
  // Ledger filter categories
  const filterCat = $("#filter-category");
  const prevCat = filterCat.value;
  const allCats = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];
  filterCat.innerHTML = `<option value="all">全部分类</option>` +
    allCats.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
  filterCat.value = allCats.some((c) => c.name === prevCat) ? prevCat : "all";

  // Ledger filter accounts
  const filterAcc = $("#filter-account");
  const prevAcc = filterAcc.value;
  filterAcc.innerHTML = `<option value="all">全部账户</option>` +
    state.accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  filterAcc.value = state.accounts.some((a) => a.id === prevAcc) ? prevAcc : "all";

  // Rule category select
  const ruleCat = $("#rule-category");
  if (ruleCat.options.length === 0) {
    ruleCat.innerHTML = allCats.map((c) => {
      const isInc = INCOME_CATEGORIES.some((ic) => ic.name === c.name);
      return `<option value="${esc(c.name)}" data-type="${isInc ? "income" : "expense"}">${esc(c.name)}${isInc ? "（收入）" : ""}</option>`;
    }).join("");
  }

  // Category sub-budget select
  const catBudgetSel = $("#cat-budget-select");
  if (catBudgetSel && catBudgetSel.options.length === 0) {
    catBudgetSel.innerHTML = EXPENSE_CATEGORIES.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
  }
}

function renderOverview() {
  const summary = computeMonthlySummary(state, activeMonth);
  const nw = computeNetWorth(state.accounts);

  // Month label
  $("#active-month-label").textContent = activeMonth;

  // KPIs
  const monthTxs = state.transactions.filter((t) => String(t.date || "").startsWith(activeMonth));
  const expCount = monthTxs.filter((t) => t.type === "expense").length;
  const incCount = monthTxs.filter((t) => t.type === "income").length;
  const [y, m] = activeMonth.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const dailyAvg = summary.expense / daysInMonth;

  $("#kpi-expense").textContent = formatCurrency(summary.expense);
  $("#kpi-expense-count").textContent = `${expCount} 笔`;
  $("#kpi-expense-sub").textContent = `日均 ${formatCurrency(dailyAvg)}`;

  $("#kpi-income").textContent = formatCurrency(summary.income);
  $("#kpi-income-count").textContent = `${incCount} 笔`;

  const balEl = $("#kpi-balance");
  balEl.textContent = formatCurrency(summary.balance, { signed: true });
  balEl.classList.toggle("negative", summary.balance < 0);
  balEl.classList.toggle("income", summary.balance > 0);
  const savingsRate = summary.income > 0 ? Math.round((summary.balance / summary.income) * 100) : 0;
  $("#kpi-rate-pill").textContent = `${savingsRate}%`;
  $("#kpi-balance-sub").textContent = summary.income > 0 ? `本月储蓄率 ${savingsRate}%` : "暂无收入记录";

  $("#kpi-networth").textContent = formatCurrency(nw.netWorth);
  $("#kpi-acc-count").textContent = `${state.accounts.length} 账户`;
  $("#kpi-networth-sub").textContent = `资产 ${formatCurrency(nw.totalAssets, { compact: true })} · 负债 ${formatCurrency(nw.totalLiabilities, { compact: true })}`;

  // Budget bar
  const budgetInput = $("#budget-input");
  if (document.activeElement !== budgetInput) {
    budgetInput.value = String(summary.budget);
  }
  const pct = summary.budgetPct;
  const clamped = Math.min(100, Math.max(0, pct));
  $("#budget-used-pct").textContent = `${pct.toFixed(1)}%`;
  const fill = $("#budget-bar-fill");
  fill.style.width = `${clamped}%`;
  fill.dataset.status = summary.budgetStatus;
  $("#budget-progressbar").setAttribute("aria-valuenow", String(Math.round(pct)));

  const statusPill = $("#budget-status-pill");
  statusPill.className = "pill " + (summary.budgetStatus === "over" ? "danger" : summary.budgetStatus === "warn" ? "warn" : "ok");
  statusPill.textContent = summary.budgetStatus === "over" ? "已超支" : summary.budgetStatus === "warn" ? "接近上限" : "节奏健康";

  $("#budget-remaining-text").textContent = summary.remainingBudget >= 0
    ? `剩余可用 ${formatCurrency(summary.remainingBudget)}`
    : `已超出预算 ${formatCurrency(Math.abs(summary.remainingBudget))}`;

  // Category Sub-Budgets
  const catBudgets = computeCategoryBudgets(state, activeMonth);
  $("#cat-budget-summary-count").textContent = `(${catBudgets.length} 项)`;
  const catBudgetList = $("#cat-budget-list");
  if (catBudgets.length === 0) {
    catBudgetList.innerHTML = `<li class="small muted">尚未设置分类限额，可在下方按分类单独控预算。</li>`;
  } else {
    catBudgetList.innerHTML = catBudgets.map((cb) => {
      const safeColor = sanitizeColor(cb.color);
      const safePct = Number(cb.pct) || 0;
      const clampedPct = Math.min(100, Math.max(0, safePct));
      const safeStatus = sanitizeBudgetStatus(cb.status);
      return `
      <li class="cat-budget-item">
        <div class="cat-budget-top">
          <span><i class="cat-dot" style="background: ${esc(safeColor)}; display: inline-block; margin-right: 6px;"></i><strong>${esc(cb.category)}</strong></span>
          <span class="row" style="gap: 6px;">
            <span class="mono money-val">${esc(formatCurrency(cb.spent))} / ${esc(formatCurrency(cb.limit))}</span>
            <span class="muted">(${safePct}%)</span>
            <button type="button" class="btn-danger-quiet" style="padding: 1px 5px; font-size: 0.74rem;" data-action="del-cat-budget" data-cat="${esc(cb.category)}">×</button>
          </span>
        </div>
        <div class="cat-budget-bar">
          <div class="cat-budget-bar-fill" style="width: ${clampedPct}%" data-status="${safeStatus}"></div>
        </div>
      </li>
    `;
    }).join("");
  }

  // Sample banner
  $("#sample-banner").hidden = !state.hasSampleData;

  // Filtered ledger list
  const q = $("#filter-search").value.trim().toLowerCase();
  const fType = $("#filter-type").value;
  const fCat = $("#filter-category").value;
  const fAcc = $("#filter-account").value;
  const accMap = new Map(state.accounts.map((a) => [a.id, a.name]));

  const filtered = monthTxs
    .filter((tx) => {
      if (fType !== "all" && tx.type !== fType) return false;
      if (fCat !== "all" && tx.category !== fCat) return false;
      if (fAcc !== "all" && tx.accountId !== fAcc && tx.toAccountId !== fAcc) return false;
      if (q) {
        const hay = `${tx.date} ${tx.note} ${tx.category} ${(tx.tags || []).join(" ")} ${accMap.get(tx.accountId) || ""} ${accMap.get(tx.toAccountId) || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)));

  $("#ledger-count-label").textContent = `显示 ${filtered.length} / ${monthTxs.length} 笔`;

  const listEl = $("#tx-list");
  if (filtered.length === 0) {
    listEl.innerHTML = `<li class="empty-state">本月暂无符合条件的账单，试试上方「闪电记一笔」或按 Ctrl+K 快速记账。</li>`;
    return;
  }

  listEl.innerHTML = filtered.map((tx) => {
    const safeType = sanitizeTxType(tx.type);
    const isTransfer = safeType === "transfer";
    const color = sanitizeColor(isTransfer ? "var(--accent)" : getCategoryColor(tx.category, safeType));
    const accName = isTransfer
      ? `${accMap.get(tx.accountId) || "转出"} → ${accMap.get(tx.toAccountId) || "转入"}`
      : accMap.get(tx.accountId) || "未指定账户";
    const tagsHtml = (tx.tags || []).map((t) => `<span class="tag-chip">#${esc(t)}</span>`).join("");
    const signAmt = isTransfer
      ? `⇄ ${formatCurrency(tx.amount)}`
      : safeType === "income"
      ? `+${formatCurrency(tx.amount)}`
      : `-${formatCurrency(tx.amount)}`;
    return `
      <li class="tx-row" data-tx-id="${esc(tx.id)}">
        <div class="tx-left">
          <span class="cat-dot" style="background: ${esc(color)}" aria-hidden="true"></span>
          <div class="tx-info">
            <div class="tx-title-line">
              <span class="tx-note">${esc(tx.note)}</span>
              <span class="badge">${esc(tx.category)}</span>
              ${tagsHtml}
            </div>
            <div class="tx-sub-line">
              <span class="mono">${esc(tx.date)}</span>
              <span>·</span>
              <span>${esc(accName)}</span>
            </div>
          </div>
        </div>
        <div class="tx-right">
          <span class="tx-amount ${safeType}">${esc(signAmt)}</span>
          <button type="button" class="btn-quiet" data-action="edit-tx" data-id="${esc(tx.id)}">编辑</button>
          <button type="button" class="btn-danger-quiet" data-action="del-tx" data-id="${esc(tx.id)}">删除</button>
        </div>
      </li>
    `;
  }).join("");
}

function renderAnalytics() {
  const summary = computeMonthlySummary(state, activeMonth);
  const insights = computeMonthlyInsights(state, activeMonth);
  const heatmap = computeDailyHeatmap(state, activeMonth);

  // Smart Monthly Insights
  const momEl = $("#ins-mom");
  if (insights.momDeltaPct === null) {
    momEl.textContent = "首月无对比";
    momEl.className = "mono";
  } else {
    const sign = insights.momDeltaPct > 0 ? "+" : "";
    momEl.textContent = `${sign}${insights.momDeltaPct}%`;
    momEl.className = `mono ${insights.momDeltaPct <= 0 ? "down" : "up"}`;
  }
  $("#ins-mom-sub").textContent = `上月支出 ${formatCurrency(insights.prevExpense)}`;
  $("#ins-nospend").textContent = `${insights.noSpendDays} 天`;
  $("#ins-projected").textContent = formatCurrency(insights.projectedExpense);
  $("#ins-projected-sub").textContent = summary.budget > 0
    ? (insights.projectedExpense > summary.budget ? `预计超预算 ${formatCurrency(insights.projectedExpense - summary.budget)}` : `预计控制在预算内`)
    : "按当前日均节奏";
  if (insights.largestExpense) {
    $("#ins-largest").textContent = formatCurrency(insights.largestExpense.amount);
    $("#ins-largest-sub").textContent = `${insights.largestExpense.note} · ${insights.largestExpense.category}`;
  } else {
    $("#ins-largest").textContent = "¥0";
    $("#ins-largest-sub").textContent = "本月暂无支出";
  }

  // Daily Spending Heatmap
  $("#heatmap-nospend-pill").textContent = `零消费 ${heatmap.noSpendDays} 天`;
  const calGrid = $("#daily-heatmap-grid");
  const blanks = Array.from({ length: heatmap.firstWeekday }, () => `<span class="cal-cell empty" aria-hidden="true"></span>`).join("");
  const dayCells = heatmap.days.map((d) => {
    const safeLevel = Math.min(4, Math.max(0, Math.trunc(Number(d.level) || 0)));
    const safeDay = Math.trunc(Number(d.day) || 0);
    const safeAmt = Number(d.amount) || 0;
    const safeCount = Math.trunc(Number(d.count) || 0);
    const titleText = `${d.date}：${safeAmt > 0 ? `${formatCurrency(safeAmt)} (${safeCount} 笔)` : "零消费日"}`;
    return `
    <button
      type="button"
      class="cal-cell ${d.isFuture ? "future" : ""}"
      data-level="${safeLevel}"
      data-date="${esc(d.date)}"
      title="${esc(titleText)}"
    >
      <span>${safeDay}</span>
      ${safeAmt > 0 ? `<span class="cal-cell-amt money-val">${safeAmt >= 1000 ? `${(safeAmt / 1000).toFixed(1)}k` : Math.round(safeAmt)}</span>` : ""}
    </button>
  `;
  }).join("");
  calGrid.innerHTML = blanks + dayCells;

  // Savings Goals
  const goals = computeGoalsSummary(state.goals || []);
  $("#goals-total-pill").textContent = `${goals.length} 个目标`;
  const goalList = $("#goal-list");
  if (goals.length === 0) {
    goalList.innerHTML = `<li class="empty-state">暂无攒钱目标，在下方设定你的第一个目标吧。</li>`;
  } else {
    goalList.innerHTML = goals.map((g) => {
      const safeColor = sanitizeColor(g.color, "var(--ok)");
      const safePct = Math.min(100, Math.max(0, Number(g.pct) || 0));
      const safeMonths = g.monthsLeft !== null ? Math.max(1, Math.trunc(Number(g.monthsLeft) || 1)) : null;
      const footHint = g.isComplete
        ? "恭喜完成目标！"
        : g.monthlyNeeded
        ? `建议月存 ${formatCurrency(g.monthlyNeeded)}（剩 ${safeMonths} 个月）`
        : `还差 ${formatCurrency(g.remaining)}`;
      return `
      <li class="goal-row">
        <div class="goal-head">
          <div class="row" style="gap: 7px;">
            <span class="cat-dot" style="background: ${esc(safeColor)}"></span>
            <strong>${esc(g.name)}</strong>
            ${g.isComplete ? `<span class="pill ok">已达成</span>` : `<span class="badge mono">${safePct}%</span>`}
          </div>
          <div class="row" style="gap: 6px;">
            <button type="button" class="btn-secondary" style="padding: 4px 10px; font-size: 0.78rem;" data-action="deposit-goal" data-id="${esc(g.id)}">+ 存入</button>
            <button type="button" class="btn-danger-quiet" data-action="del-goal" data-id="${esc(g.id)}">删除</button>
          </div>
        </div>
        <div class="goal-bar">
          <div class="goal-bar-fill" style="width: ${safePct}%; background: ${esc(safeColor)}"></div>
        </div>
        <div class="goal-foot">
          <span class="mono money-val">已存 ${esc(formatCurrency(g.current))} / 目标 ${esc(formatCurrency(g.target))}</span>
          <span>${esc(footHint)}</span>
        </div>
      </li>
    `;
    }).join("");
  }

  $("#donut-month-pill").textContent = activeMonth;
  $("#donut-chart-slot").innerHTML = buildDonutSvg(summary.categoryBreakdown, summary.expense);

  const legendEl = $("#donut-legend");
  if (summary.categoryBreakdown.length === 0) {
    legendEl.innerHTML = `<li class="muted small">本月暂无支出分类数据</li>`;
  } else {
    legendEl.innerHTML = summary.categoryBreakdown.slice(0, 7).map((item) => {
      const safeColor = sanitizeColor(item.color);
      const safePct = Number(item.pct) || 0;
      return `
      <li class="legend-item">
        <span class="legend-left">
          <span class="cat-dot" style="background: ${esc(safeColor)}"></span>
          <span>${esc(item.category)}</span>
        </span>
        <span class="legend-val">${esc(formatCurrency(item.amount))} <span class="muted">(${safePct}%)</span></span>
      </li>
    `;
    }).join("");
  }

  // 6-month trend
  const trendRows = computeSixMonthTrend(state, activeMonth);
  $("#trend-chart-slot").innerHTML = buildTrendSvg(trendRows);
  const latest = trendRows[trendRows.length - 1];
  const readout = $("#trend-readout");
  const setReadout = (r) => {
    readout.innerHTML = `
      <span><strong class="mono">${esc(r.month)}</strong></span>
      <span>收入 <strong class="mono">${esc(formatCurrency(r.income))}</strong></span>
      <span>支出 <strong class="mono">${esc(formatCurrency(r.expense))}</strong></span>
      <span>净资产 <strong class="mono">${esc(formatCurrency(r.netWorth))}</strong></span>
    `;
  };
  if (latest) setReadout(latest);

  $$("#trend-chart-slot [data-index]").forEach((el) => {
    el.addEventListener("mouseenter", () => {
      const idx = Number(el.dataset.index);
      if (trendRows[idx]) setReadout(trendRows[idx]);
    });
  });

  // Subscriptions
  const subSummary = computeSubscriptionsSummary(state.subscriptions);
  $("#sub-monthly-pill").textContent = `月均 ${formatCurrency(subSummary.monthlyTotal)}`;
  $("#sub-yearly-pill").textContent = `年化 ${formatCurrency(subSummary.yearlyTotal)}`;

  const subList = $("#sub-list");
  if (subSummary.items.length === 0) {
    subList.innerHTML = `<li class="empty-state">暂无固定订阅，可在下方添加。</li>`;
  } else {
    subList.innerHTML = subSummary.items.map((sub) => {
      const safeDays = Math.trunc(Number(sub.daysUntil) || 0);
      const dueBadge = sub.isUpcoming
        ? `<span class="pill warn">${safeDays === 0 ? "今日续费" : `${safeDays} 天后续费`}</span>`
        : `<span class="badge mono">${esc(sub.nextDate)}</span>`;
      const cycleLabel = sub.cycle === "yearly" ? "年付" : "月付";
      return `
        <li class="sub-row ${sub.active === false ? "paused" : ""}">
          <div>
            <div class="row" style="gap: 6px;">
              <strong>${esc(sub.name)}</strong>
              <span class="badge">${cycleLabel}</span>
              ${dueBadge}
            </div>
            <div class="small muted">折合 ${esc(formatCurrency(sub.monthlyCost))}/月 · ${esc(formatCurrency(sub.yearlyCost))}/年</div>
          </div>
          <div class="row">
            <strong class="mono money-val">${esc(formatCurrency(sub.amount))}</strong>
            <button type="button" class="btn-secondary" style="padding: 4px 9px; font-size: 0.78rem;" data-action="post-sub" data-id="${esc(sub.id)}" title="记入本月支出并推进下期续费日">记入本月</button>
            <button type="button" class="btn-quiet" data-action="toggle-sub" data-id="${esc(sub.id)}">${sub.active === false ? "恢复" : "暂停"}</button>
            <button type="button" class="btn-danger-quiet" data-action="del-sub" data-id="${esc(sub.id)}">删除</button>
          </div>
        </li>
      `;
    }).join("");
  }

  // Accounts & Net Worth
  const nw = computeNetWorth(state.accounts);
  $("#nw-assets").textContent = formatCurrency(nw.totalAssets);
  $("#nw-liabilities").textContent = formatCurrency(nw.totalLiabilities);
  $("#nw-total").textContent = formatCurrency(nw.netWorth);

  const typeMap = new Map(ACCOUNT_TYPES.map((t) => [t.id, t.label]));
  const accList = $("#acc-list");
  accList.innerHTML = state.accounts.map((acc) => {
    const safeBalance = Number.isFinite(Number(acc.balance)) ? Number(acc.balance) : 0;
    return `
    <li class="acc-row">
      <div>
        <strong>${esc(acc.name)}</strong>
        <div class="small muted">${esc(typeMap.get(acc.type) || acc.type)}</div>
      </div>
      <div class="row">
        <input type="number" step="0.01" value="${esc(safeBalance)}" data-action="acc-balance" data-id="${esc(acc.id)}" aria-label="${esc(acc.name)} 余额" />
        <button type="button" class="btn-danger-quiet" data-action="del-acc" data-id="${esc(acc.id)}" ${state.accounts.length <= 1 ? "disabled" : ""}>移除</button>
      </div>
    </li>
  `;
  }).join("");
}

function renderImportAndRules() {
  const ruleList = $("#rule-list");
  ruleList.innerHTML = state.rules.map((r) => `
    <li class="rule-row">
      <div style="min-width: 0;">
        <div style="font-size: 0.86rem; word-break: break-all;">${esc(r.keyword)}</div>
        <div class="small muted">自动归类为 <strong>${esc(r.category)}</strong>（${r.type === "income" ? "收入" : "支出"}）</div>
      </div>
      <button type="button" class="btn-danger-quiet" data-action="del-rule" data-id="${esc(r.id)}">删除</button>
    </li>
  `).join("");
}

function renderAll() {
  populateSelectOptions();
  applyTheme();
  renderOverview();
  if (activeView === "analytics") renderAnalytics();
  if (activeView === "import") renderImportAndRules();
}

/* Quick Add Live Preview */
function updateQuickPreview() {
  const val = $("#quick-add-input").value.trim();
  const box = $("#quick-preview");
  if (!val) {
    box.innerHTML = `<span>支持自然语言解析：金额、+收入、#标签、账户名与自动分类</span>`;
    return;
  }
  const res = parseQuickEntry(val, { accounts: state.accounts, rules: state.rules, today: formatDateISO() });
  if (!res.ok) {
    box.innerHTML = `<span class="muted">${esc(res.error)}</span>`;
    return;
  }
  const { tx } = res;
  const accName = state.accounts.find((a) => a.id === tx.accountId)?.name || "";
  const toAccName = tx.toAccountId ? state.accounts.find((a) => a.id === tx.toAccountId)?.name || "" : "";
  const tags = tx.tags.map((t) => `<span class="tag-chip">#${esc(t)}</span>`).join("");
  const typeLabel = tx.type === "income" ? "收入" : tx.type === "transfer" ? "转账" : "支出";
  const accBadge = tx.type === "transfer" && toAccName ? `${accName} → ${toAccName}` : accName;
  box.innerHTML = `
    <span class="pill ${tx.type === "income" ? "ok" : ""}">${typeLabel} ${esc(formatCurrency(tx.amount))}</span>
    <span class="badge">${esc(tx.category)}</span>
    <span class="badge">${esc(accBadge)}</span>
    <span class="small">${esc(tx.note)}</span>
    ${tags}
  `;
}

function commitTransaction(tx, isEdit = false) {
  if (isEdit) {
    const idx = state.transactions.findIndex((t) => t.id === tx.id);
    if (idx >= 0) {
      applyAccountDelta(state.accounts, state.transactions[idx], -1);
      state.transactions[idx] = tx;
      applyAccountDelta(state.accounts, tx, 1);
    }
  } else {
    state.transactions.unshift(tx);
    applyAccountDelta(state.accounts, tx, 1);
  }
  activeMonth = tx.date.slice(0, 7);
  persistAndRender();
}

/* Edit / Add Modal */
function syncTxModalTypeUI(type, selectedCategory) {
  const isTransfer = type === "transfer";
  $("#tx-category-wrap").hidden = isTransfer;
  $("#tx-to-account-wrap").hidden = !isTransfer;
  $("#tx-account-label").textContent = isTransfer ? "转出账户" : "账户";
  if (!isTransfer) {
    const cats = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const sel = $("#tx-edit-category");
    sel.innerHTML = cats.map((c) => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
    sel.value = cats.some((c) => c.name === selectedCategory) ? selectedCategory : cats[0].name;
  }
}

function openTxModal(existingTx = null) {
  const modal = $("#tx-modal");
  const accSel = $("#tx-edit-account");
  const toAccSel = $("#tx-edit-to-account");
  const accHtml = state.accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("");
  accSel.innerHTML = accHtml;
  toAccSel.innerHTML = accHtml;

  if (existingTx) {
    $("#tx-modal-title").textContent = "编辑账单";
    $("#tx-edit-id").value = existingTx.id;
    $("#tx-edit-type").value = existingTx.type;
    $("#tx-edit-amount").value = existingTx.amount;
    $("#tx-edit-date").value = existingTx.date;
    syncTxModalTypeUI(existingTx.type, existingTx.category);
    accSel.value = existingTx.accountId;
    toAccSel.value = existingTx.toAccountId || state.accounts[1]?.id || state.accounts[0]?.id || "";
    $("#tx-edit-tags").value = (existingTx.tags || []).join(" ");
    $("#tx-edit-note").value = existingTx.note || "";
  } else {
    $("#tx-modal-title").textContent = "新增详细账单";
    $("#tx-edit-id").value = "";
    $("#tx-edit-type").value = "expense";
    $("#tx-edit-amount").value = "";
    $("#tx-edit-date").value = formatDateISO();
    syncTxModalTypeUI("expense", "餐饮");
    accSel.value = state.accounts[0]?.id || "";
    toAccSel.value = state.accounts[1]?.id || state.accounts[0]?.id || "";
    $("#tx-edit-tags").value = "";
    $("#tx-edit-note").value = "";
  }
  modal.showModal();
  $("#tx-edit-amount").focus();
}

/* Command & Quick-Add Palette (Ctrl+K) */
function getPaletteActions(query) {
  const actions = [];
  const q = query.trim();

  if (q) {
    const parsed = parseQuickEntry(q, { accounts: state.accounts, rules: state.rules, today: formatDateISO() });
    if (parsed.ok) {
      const { tx } = parsed;
      const prefix = tx.type === "income" ? "+" : tx.type === "transfer" ? "⇄" : "-";
      actions.push({
        label: `⚡ 闪电记账：${tx.note} (${prefix}${formatCurrency(tx.amount)} · ${tx.category})`,
        hint: "Enter",
        run: () => {
          commitTransaction(tx);
          showToast(`已记入：${tx.note} ${formatCurrency(tx.amount)}`);
        },
      });
    }
  }

  const builtins = [
    { label: "切换到：总览与记账", hint: "1", run: () => switchView("overview") },
    { label: "切换到：图表与订阅", hint: "2", run: () => switchView("analytics") },
    { label: "切换到：导入与备份", hint: "3", run: () => switchView("import") },
    { label: "新增详细账单", hint: "表单", run: () => openTxModal(null) },
    { label: "导出本月 Markdown 报告", hint: ".md", run: () => {
      downloadFile(`clear-ledger-${activeMonth}.md`, exportMarkdownReport(state, activeMonth), "text/markdown;charset=utf-8");
      showToast("已导出本月 Markdown 报告");
    } },
    { label: "导出全部账单 CSV", hint: ".csv", run: () => {
      downloadFile(`clear-ledger-${formatDateISO()}.csv`, exportLedgerCsv(state.transactions, state.accounts), "text/csv;charset=utf-8");
      showToast("已导出 CSV 账单");
    } },
    { label: "开启 / 关闭隐私护盾（隐藏金额）", hint: "P", run: () => {
      state.privacyMode = !state.privacyMode;
      persistAndRender();
      showToast(state.privacyMode ? "隐私护盾已开启（悬停金额可临时查看）" : "隐私护盾已关闭");
    } },
    { label: "切换浅色 / 深色主题", hint: "外观", run: () => {
      state.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      persistAndRender();
      showToast(`已切换为${state.theme === "dark" ? "深色" : "浅色"}主题`);
    } },
    { label: "切换色彩纸感（暖纸 / 青苔）", hint: "调色板", run: () => {
      state.palette = state.palette === "moss" ? "paper" : "moss";
      persistAndRender();
      showToast(`已切换为${state.palette === "moss" ? "青苔" : "暖纸"}纸感`);
    } },
  ];

  const low = q.toLowerCase();
  for (const item of builtins) {
    if (!low || item.label.toLowerCase().includes(low)) {
      actions.push(item);
    }
  }
  return actions;
}

function renderPalette() {
  const input = $("#palette-input");
  const list = $("#palette-list");
  const actions = getPaletteActions(input.value);
  if (paletteIndex >= actions.length) paletteIndex = 0;

  list.innerHTML = actions.map((a, i) => `
    <li>
      <button type="button" class="${i === paletteIndex ? "selected" : ""}" data-pidx="${i}">
        <span>${esc(a.label)}</span>
        <kbd>${esc(a.hint)}</kbd>
      </button>
    </li>
  `).join("");

  $$("#palette-list button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.pidx);
      $("#palette-modal").close();
      actions[idx]?.run();
    });
  });
}

function openPalette() {
  const modal = $("#palette-modal");
  $("#palette-input").value = "";
  paletteIndex = 0;
  renderPalette();
  modal.showModal();
  $("#palette-input").focus();
}

/* CSV Import Preview */
function handleCsvText(text) {
  const result = parseStatementCsv(text, {
    accounts: state.accounts,
    rules: state.rules,
    existingTransactions: state.transactions,
  });
  if (!result.ok) {
    showToast(result.error);
    return;
  }
  pendingCsvResult = result;
  $("#csv-preview-box").hidden = false;
  $("#csv-format-badge").textContent = result.formatLabel;
  $("#csv-new-badge").textContent = `新增 ${result.candidates.length} 笔`;
  $("#csv-dup-badge").textContent = `去重 ${result.duplicates.length} 笔`;
  $("#btn-confirm-csv").disabled = result.candidates.length === 0;

  const tbody = $("#csv-preview-tbody");
  if (result.candidates.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="muted">全部记录均已存在或已跳过（重复 ${result.duplicates.length} 笔）</td></tr>`;
  } else {
    tbody.innerHTML = result.candidates.slice(0, 20).map((tx) => `
      <tr>
        <td class="mono">${esc(tx.date)}</td>
        <td>${tx.type === "income" ? "收入" : "支出"}</td>
        <td class="mono">${esc(formatCurrency(tx.amount))}</td>
        <td><span class="badge">${esc(tx.category)}</span></td>
        <td>${esc(tx.note)}</td>
      </tr>
    `).join("");
  }
}

/* Event Bindings */
function bindEvents() {
  // Tabs
  $$(".view-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  });

  // Month nav
  $("#btn-prev-month").addEventListener("click", () => {
    activeMonth = shiftMonth(activeMonth, -1);
    renderAll();
  });
  $("#btn-next-month").addEventListener("click", () => {
    activeMonth = shiftMonth(activeMonth, 1);
    renderAll();
  });

  // Topbar modals & Privacy toggle
  $("#btn-privacy").addEventListener("click", () => {
    state.privacyMode = !state.privacyMode;
    persistAndRender();
    showToast(state.privacyMode ? "隐私护盾已开启（悬停金额可临时查看）" : "隐私护盾已关闭");
  });
  $("#btn-open-palette").addEventListener("click", openPalette);
  $("#btn-open-shortcuts").addEventListener("click", () => $("#shortcuts-modal").showModal());
  $("#btn-close-shortcuts").addEventListener("click", () => $("#shortcuts-modal").close());

  // Quick Add
  $("#quick-add-input").addEventListener("input", updateQuickPreview);
  $("#quick-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#quick-add-input");
    const res = parseQuickEntry(input.value, { accounts: state.accounts, rules: state.rules, today: formatDateISO() });
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    commitTransaction(res.tx);
    input.value = "";
    updateQuickPreview();
    showToast(`已记入：${res.tx.note} ${formatCurrency(res.tx.amount)}`);
  });

  // Budget inline edit & category sub-budgets
  $("#budget-input").addEventListener("change", (e) => {
    const val = Math.max(0, Number(e.target.value) || 0);
    state.monthlyBudget = val;
    persistAndRender();
    showToast(`月度预算已更新为 ${formatCurrency(val)}`);
  });

  $("#cat-budget-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const cat = $("#cat-budget-select").value;
    const amt = Math.round((Number($("#cat-budget-amount").value) || 0) * 100) / 100;
    if (!cat || amt <= 0) return;
    if (!state.categoryBudgets) state.categoryBudgets = {};
    state.categoryBudgets[cat] = amt;
    $("#cat-budget-amount").value = "";
    persistAndRender();
    showToast(`已设定「${cat}」月限额 ${formatCurrency(amt)}`);
  });

  $("#cat-budget-list").addEventListener("click", (e) => {
    const btn = e.target.closest('button[data-action="del-cat-budget"]');
    if (!btn || !state.categoryBudgets) return;
    delete state.categoryBudgets[btn.dataset.cat];
    persistAndRender();
    showToast(`已移除「${btn.dataset.cat}」分类限额`);
  });

  // Daily heatmap click -> filter ledger to that exact date
  $("#daily-heatmap-grid").addEventListener("click", (e) => {
    const cell = e.target.closest(".cal-cell[data-date]");
    if (!cell) return;
    const date = cell.dataset.date;
    $("#filter-search").value = date;
    switchView("overview");
    showToast(`已筛选 ${date} 当日账单`);
  });

  // Savings Goals
  $("#goal-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#goal-name").value.trim();
    const target = Number($("#goal-target").value) || 0;
    const current = Math.max(0, Number($("#goal-current").value) || 0);
    const deadline = $("#goal-deadline").value || "";
    if (!name || target <= 0) return;
    if (!state.goals) state.goals = [];
    const palette = ["#2f6f52", "#4a7c8c", "#b97d3b", "#796fa3"];
    state.goals.push({
      id: uid("goal"),
      name,
      target,
      current,
      deadline,
      color: palette[state.goals.length % palette.length],
    });
    $("#goal-name").value = "";
    $("#goal-target").value = "";
    $("#goal-current").value = "0";
    persistAndRender();
    showToast(`已新增目标「${name}」`);
  });

  $("#goal-list").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === "del-goal") {
      state.goals = (state.goals || []).filter((g) => g.id !== id);
      persistAndRender();
      showToast("已删除储蓄目标");
    } else if (btn.dataset.action === "deposit-goal") {
      const raw = window.prompt("请输入本次存入金额 (¥)：", "500");
      if (raw === null) return;
      const res = contributeToGoal(state, id, Number(raw));
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      persistAndRender();
      showToast(`已向「${res.goal.name}」存入 ${formatCurrency(Number(raw))}`);
    }
  });

  // Clear sample data
  $("#btn-clear-sample").addEventListener("click", () => {
    state = clearSampleData(state);
    persistAndRender();
    showToast("已清空所有示例数据");
  });

  // Ledger filters
  ["#filter-search", "#filter-type", "#filter-category", "#filter-account"].forEach((sel) => {
    $(sel).addEventListener("input", renderOverview);
    $(sel).addEventListener("change", renderOverview);
  });

  // Ledger edit/delete delegation
  $("#tx-list").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === "del-tx") {
      const existing = state.transactions.find((t) => t.id === id);
      if (existing) applyAccountDelta(state.accounts, existing, -1);
      state.transactions = state.transactions.filter((t) => t.id !== id);
      persistAndRender();
      showToast("已删除该笔账单并同步账户余额");
    } else if (btn.dataset.action === "edit-tx") {
      const tx = state.transactions.find((t) => t.id === id);
      if (tx) openTxModal(tx);
    }
  });

  // Tx Modal
  $("#btn-open-add-modal").addEventListener("click", () => openTxModal(null));
  $("#btn-close-tx-modal").addEventListener("click", () => $("#tx-modal").close());
  $("#btn-cancel-tx-modal").addEventListener("click", () => $("#tx-modal").close());
  $("#tx-edit-type").addEventListener("change", (e) => syncTxModalTypeUI(e.target.value));
  $("#tx-modal-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const editId = $("#tx-edit-id").value;
    const type = $("#tx-edit-type").value;
    const accountId = $("#tx-edit-account").value;
    const toAccountId = type === "transfer" ? $("#tx-edit-to-account").value : undefined;
    if (type === "transfer" && accountId === toAccountId) {
      showToast("转出账户与转入账户不能相同");
      return;
    }
    const tx = {
      id: editId || uid("tx"),
      type,
      amount: Math.round((Number($("#tx-edit-amount").value) || 0) * 100) / 100,
      date: $("#tx-edit-date").value || formatDateISO(),
      category: type === "transfer" ? "账户转账" : $("#tx-edit-category").value,
      accountId,
      ...(toAccountId ? { toAccountId } : {}),
      note: $("#tx-edit-note").value.trim() || (type === "transfer" ? "账户转账" : "日常账单"),
      tags: $("#tx-edit-tags").value.trim().split(/\s+/).filter(Boolean).map((t) => t.replace(/^#/, "")),
      source: "manual",
    };
    tx.fingerprint = computeTxFingerprint(tx);
    commitTransaction(tx, Boolean(editId));
    $("#tx-modal").close();
    showToast(editId ? "账单已更新" : type === "transfer" ? "已记录账户转账并同步余额" : "已添加新账单");
  });

  // Subscriptions
  $("#sub-next-date").value = formatDateISO();
  $("#sub-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    state.subscriptions.push({
      id: uid("sub"),
      name: $("#sub-name").value.trim(),
      amount: Number($("#sub-amount").value) || 0,
      cycle: $("#sub-cycle").value,
      nextDate: $("#sub-next-date").value || formatDateISO(),
      category: "订阅",
      accountId: state.accounts[0]?.id || "acc-credit",
      active: true,
    });
    $("#sub-name").value = "";
    $("#sub-amount").value = "";
    persistAndRender();
    showToast("已添加固定订阅");
  });

  $("#sub-list").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.action === "del-sub") {
      state.subscriptions = state.subscriptions.filter((s) => s.id !== id);
      persistAndRender();
      showToast("已删除订阅");
    } else if (btn.dataset.action === "post-sub") {
      const res = postSubscription(state, id, formatDateISO());
      if (res.ok) {
        persistAndRender();
        showToast(`已记入账单，下期续费日推进至 ${res.nextDate}`);
      }
    } else if (btn.dataset.action === "toggle-sub") {
      const sub = state.subscriptions.find((s) => s.id === id);
      if (sub) {
        sub.active = sub.active === false;
        persistAndRender();
      }
    }
  });

  // Accounts
  $("#acc-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    state.accounts.push({
      id: uid("acc"),
      name: $("#acc-name").value.trim(),
      type: $("#acc-type").value,
      balance: Number($("#acc-balance").value) || 0,
    });
    $("#acc-name").value = "";
    $("#acc-balance").value = "";
    persistAndRender();
    showToast("已新增账户");
  });

  $("#acc-list").addEventListener("change", (e) => {
    const input = e.target.closest('input[data-action="acc-balance"]');
    if (!input) return;
    const acc = state.accounts.find((a) => a.id === input.dataset.id);
    if (acc) {
      acc.balance = Math.round((Number(input.value) || 0) * 100) / 100;
      persistAndRender();
      showToast(`${acc.name} 余额已更新`);
    }
  });

  $("#acc-list").addEventListener("click", (e) => {
    const btn = e.target.closest('button[data-action="del-acc"]');
    if (!btn || state.accounts.length <= 1) return;
    state.accounts = state.accounts.filter((a) => a.id !== btn.dataset.id);
    persistAndRender();
    showToast("已移除账户");
  });

  // Exports
  $("#btn-export-md-month").addEventListener("click", () => {
    downloadFile(`clear-ledger-${activeMonth}.md`, exportMarkdownReport(state, activeMonth), "text/markdown;charset=utf-8");
    showToast(`已导出 ${activeMonth} 月度 Markdown 报告`);
  });
  $("#btn-export-md-year").addEventListener("click", () => {
    const year = activeMonth.slice(0, 4);
    downloadFile(`clear-ledger-${year}.md`, exportMarkdownReport(state, year), "text/markdown;charset=utf-8");
    showToast(`已导出 ${year} 年度 Markdown 报告`);
  });
  $("#btn-export-csv").addEventListener("click", () => {
    downloadFile(`clear-ledger-${formatDateISO()}.csv`, exportLedgerCsv(state.transactions, state.accounts), "text/csv;charset=utf-8");
    showToast("已导出 UTF-8 CSV 账单");
  });

  // CSV Import
  $("#btn-load-sample-csv").addEventListener("click", () => handleCsvText(SAMPLE_WECHAT_CSV));
  $("#csv-file-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    handleCsvText(await file.text());
    e.target.value = "";
  });

  const dz = $("#csv-dropzone");
  dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
  dz.addEventListener("drop", async (e) => {
    e.preventDefault();
    dz.classList.remove("dragover");
    const file = e.dataTransfer?.files?.[0];
    if (file) handleCsvText(await file.text());
  });

  $("#btn-cancel-csv").addEventListener("click", () => {
    pendingCsvResult = null;
    $("#csv-preview-box").hidden = true;
  });
  $("#btn-confirm-csv").addEventListener("click", () => {
    if (!pendingCsvResult || pendingCsvResult.candidates.length === 0) return;
    const imported = pendingCsvResult.candidates;
    for (const tx of imported) {
      applyAccountDelta(state.accounts, tx, 1);
    }
    state.transactions = [...imported, ...state.transactions];
    const count = imported.length;
    pendingCsvResult = null;
    $("#csv-preview-box").hidden = true;
    const res = persistAndRender();
    if (res.ok) {
      showToast(`成功导入 ${count} 笔账单并同步账户余额`);
    }
  });

  // Rules
  $("#rule-add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const sel = $("#rule-category");
    const opt = sel.options[sel.selectedIndex];
    state.rules.unshift({
      id: uid("rule"),
      keyword: $("#rule-keyword").value.trim(),
      category: sel.value,
      type: opt?.dataset?.type || "expense",
    });
    $("#rule-keyword").value = "";
    persistAndRender();
    showToast("已添加自动分类规则");
  });

  $("#rule-list").addEventListener("click", (e) => {
    const btn = e.target.closest('button[data-action="del-rule"]');
    if (!btn) return;
    state.rules = state.rules.filter((r) => r.id !== btn.dataset.id);
    persistAndRender();
    showToast("已删除分类规则");
  });

  $("#btn-reapply-rules").addEventListener("click", () => {
    let updated = 0;
    for (const tx of state.transactions) {
      if (tx.category === "其他" || tx.category === "其他收入") {
        const hit = applyCategorizationRules(tx.note, state.rules, tx.type);
        if (hit && hit.category !== tx.category) {
          tx.category = hit.category;
          updated++;
        }
      }
    }
    persistAndRender();
    showToast(updated > 0 ? `已重新归类 ${updated} 笔账单` : "没有需要重新归类的账单");
  });

  // Theme & Palette
  $$("#theme-group [data-theme-val]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.theme = btn.dataset.themeVal;
      persistAndRender();
    });
  });
  $$("#palette-group [data-palette-val]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.palette = btn.dataset.paletteVal;
      persistAndRender();
    });
  });

  // Plaintext JSON Backup
  const confirmBackupReplace = (nextState) => {
    const summaryText = [
      "确认使用该备份覆盖当前全部账本数据？",
      `账户：${nextState.accounts.length} 个`,
      `账单：${nextState.transactions.length} 笔`,
      `订阅：${nextState.subscriptions.length} 项`,
      `攒钱目标：${nextState.goals.length} 个`,
    ].join("\n");
    return window.confirm(summaryText);
  };

  $("#btn-export-json").addEventListener("click", () => {
    downloadFile(`clear-ledger-backup-${formatDateISO()}.json`, JSON.stringify(state, null, 2), "application/json");
    showToast("已导出明文 JSON 备份");
  });
  $("#json-import-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_BYTES) {
        showToast("备份文件超过 5MB 大小限制");
        return;
      }
      const text = await file.text();
      const validated = validateBackupPayload(text, { maxBytes: MAX_BACKUP_BYTES, byteLength: file.size });
      if (!validated.ok) {
        showToast(validated.error);
        return;
      }
      if (!confirmBackupReplace(validated.state)) {
        showToast("已取消导入");
        return;
      }
      validated.state._rev = Math.max(state._rev || 0, validated.state._rev || 0);
      state = validated.state;
      const res = persistAndRender({ force: true });
      if (res.ok) {
        showToast("已成功恢复 JSON 备份");
      }
    } catch {
      showToast("JSON 文件格式无效");
    } finally {
      e.target.value = "";
    }
  });

  // Encrypted AES-256-GCM Backup
  $("#btn-export-enc").addEventListener("click", async () => {
    const passInput = $("#vault-passphrase");
    const pass = passInput.value;
    try {
      const enc = await encryptBackup(state, pass);
      downloadFile(`clear-ledger-${formatDateISO()}.enc.json`, JSON.stringify(enc, null, 2), "application/json");
      showToast("已导出 AES-256-GCM 加密备份");
    } catch (err) {
      showToast(err.message || "加密导出失败");
    } finally {
      passInput.value = "";
    }
  });
  $("#enc-import-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const passInput = $("#vault-passphrase");
    const pass = passInput.value;
    try {
      if (file.size > MAX_BACKUP_BYTES) {
        showToast("加密备份文件超过 5MB 大小限制");
        return;
      }
      const payload = JSON.parse(await file.text());
      const nextState = await decryptBackup(payload, pass);
      if (!confirmBackupReplace(nextState)) {
        showToast("已取消解密导入");
        return;
      }
      nextState._rev = Math.max(state._rev || 0, nextState._rev || 0);
      state = nextState;
      const res = persistAndRender({ force: true });
      if (res.ok) {
        showToast("已成功解密并恢复备份");
      }
    } catch (err) {
      showToast(err.message || "解密导入失败");
    } finally {
      passInput.value = "";
      e.target.value = "";
    }
  });

  // Multi-tab Sync & PWA Update Banners
  $("#btn-sync-reload")?.addEventListener("click", () => {
    state = loadState();
    $("#sync-banner").hidden = true;
    renderAll();
    showToast("已加载最新账本数据");
  });
  $("#btn-sync-dismiss")?.addEventListener("click", () => {
    $("#sync-banner").hidden = true;
  });

  $("#btn-sw-update")?.addEventListener("click", () => {
    if (pendingSwWorker) {
      pendingSwWorker.postMessage({ type: "SKIP_WAITING" });
    }
    $("#sw-update-banner").hidden = true;
  });
  $("#btn-sw-dismiss")?.addEventListener("click", () => {
    $("#sw-update-banner").hidden = true;
  });

  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    try {
      const next = e.newValue ? JSON.parse(e.newValue) : null;
      const nextRev = Number.isInteger(next?._rev) ? next._rev : 0;
      if (nextRev > (state._rev || 0)) {
        showSyncBanner("检测到其他标签页已更新账本数据，点击「加载最新数据」同步。");
        showToast("其他标签页已更新账本，请刷新同步");
      }
    } catch {
      showSyncBanner("检测到其他标签页修改了本地账本，建议重新加载。");
    }
  });

  // Palette keyboard navigation
  $("#palette-input").addEventListener("input", () => {
    paletteIndex = 0;
    renderPalette();
  });
  $("#palette-input").addEventListener("keydown", (e) => {
    const actions = getPaletteActions($("#palette-input").value);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      paletteIndex = (paletteIndex + 1) % Math.max(1, actions.length);
      renderPalette();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      paletteIndex = (paletteIndex - 1 + Math.max(1, actions.length)) % Math.max(1, actions.length);
      renderPalette();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (actions[paletteIndex]) {
        $("#palette-modal").close();
        actions[paletteIndex].run();
      }
    }
  });

  // Global Keyboard Shortcuts
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openPalette();
      return;
    }
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    if (e.key === "?") {
      e.preventDefault();
      const dlg = $("#shortcuts-modal");
      if (dlg.open) dlg.close(); else dlg.showModal();
    } else if (e.key === "1") {
      switchView("overview");
    } else if (e.key === "2") {
      switchView("analytics");
    } else if (e.key === "3") {
      switchView("import");
    } else if (e.key.toLowerCase() === "n") {
      e.preventDefault();
      switchView("overview");
      $("#quick-add-input").focus();
    } else if (e.key.toLowerCase() === "p") {
      state.privacyMode = !state.privacyMode;
      persistAndRender();
      showToast(state.privacyMode ? "隐私护盾已开启" : "隐私护盾已关闭");
    } else if (e.key === "[") {
      activeMonth = shiftMonth(activeMonth, -1);
      renderAll();
    } else if (e.key === "]") {
      activeMonth = shiftMonth(activeMonth, 1);
      renderAll();
    }
  });

  // System theme changes
  window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener("change", applyTheme);
}

/* Service Worker Registration (Safe Shell Update) */
if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  const promptSwUpdate = (worker) => {
    if (!worker) return;
    pendingSwWorker = worker;
    const banner = $("#sw-update-banner");
    if (banner) banner.hidden = false;
  };

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        if (reg.waiting && hadController) {
          promptSwUpdate(reg.waiting);
        }
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              promptSwUpdate(installing);
            }
          });
        });
      })
      .catch(() => {});
  });
}

bindEvents();
const initialHash = window.location.hash.replace(/^#/, "");
if (initialHash === "analytics" || initialHash === "import") {
  switchView(initialHash);
} else {
  renderAll();
}

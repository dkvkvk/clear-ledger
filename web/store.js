/* 素账 · ClearLedger — Local-First Store, Quick Parser, Reports & AES-256-GCM Backup */

export const STORAGE_KEY = "clear-ledger:v1";

export const EXPENSE_CATEGORIES = [
  { name: "餐饮", color: "#c47449" },
  { name: "交通", color: "#4a7c8c" },
  { name: "居家", color: "#688962" },
  { name: "购物", color: "#a5697a" },
  { name: "订阅", color: "#b97d3b" },
  { name: "娱乐", color: "#796fa3" },
  { name: "医疗", color: "#528c78" },
  { name: "教育", color: "#4d6b8a" },
  { name: "其他", color: "#889199" },
];

export const INCOME_CATEGORIES = [
  { name: "工资", color: "#2f6f52" },
  { name: "奖金", color: "#438a66" },
  { name: "理财", color: "#4a7c8c" },
  { name: "副业", color: "#7b8f54" },
  { name: "退款", color: "#688962" },
  { name: "其他收入", color: "#889199" },
];

export const ACCOUNT_TYPES = [
  { id: "bank", label: "储蓄卡" },
  { id: "credit", label: "信用卡" },
  { id: "invest", label: "投资账户" },
  { id: "cash", label: "现金 / 零钱" },
];

const SAFE_CSS_VARS = new Set([
  "var(--accent)",
  "var(--ok)",
  "var(--accent-warm)",
  "var(--danger)",
  "var(--muted)",
  "var(--surface-alt)",
]);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const VALID_TX_TYPES = new Set(["expense", "income", "transfer"]);
const VALID_ACCOUNT_TYPES = new Set(ACCOUNT_TYPES.map((t) => t.id));
const VALID_BUDGET_STATUSES = new Set(["ok", "warn", "over"]);
const VALID_CYCLES = new Set(["monthly", "yearly"]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
export const MIN_PBKDF2_ITERATIONS = 100000;
export const MAX_PBKDF2_ITERATIONS = 600000;

export function sanitizeColor(color, fallback = "#889199") {
  const s = String(color ?? "").trim();
  if (HEX_COLOR_RE.test(s) || SAFE_CSS_VARS.has(s)) return s;
  return fallback;
}

export function sanitizeTxType(type) {
  return VALID_TX_TYPES.has(type) ? type : "expense";
}

export function sanitizeAccountType(type) {
  return VALID_ACCOUNT_TYPES.has(type) ? type : "bank";
}

export function sanitizeBudgetStatus(status) {
  return VALID_BUDGET_STATUSES.has(status) ? status : "ok";
}

export function sanitizeCycle(cycle) {
  return VALID_CYCLES.has(cycle) ? cycle : "monthly";
}

export const DEFAULT_RULES = [
  { id: "r-food-1", keyword: "咖啡,星巴克,瑞幸,Manner,奶茶,霸王茶姬", category: "餐饮", type: "expense" },
  { id: "r-shop-1", keyword: "京东,淘宝,天猫,拼多多,超市,山姆,盒马,优衣库,宜家,日用品", category: "购物", type: "expense" },
  { id: "r-food-2", keyword: "午餐,晚餐,早餐,外卖,美团,饿了么,餐厅,火锅,烧烤,麦当劳,肯德基,食堂,面包,水果", category: "餐饮", type: "expense" },
  { id: "r-trans-1", keyword: "地铁,公交,打车,滴滴,高德,加油,停车,高铁,机票,火车,单车", category: "交通", type: "expense" },
  { id: "r-home-1", keyword: "房租,水电,燃气,物业,宽带,话费,电费,水费,房贷", category: "居家", type: "expense" },
  { id: "r-sub-1", keyword: "iCloud,Apple,Netflix,Spotify,ChatGPT,Claude,会员,订阅,域名,服务器,健身", category: "订阅", type: "expense" },
  { id: "r-ent-1", keyword: "电影,演出,音乐会,Steam,游戏,门票,展览,书店", category: "娱乐", type: "expense" },
  { id: "r-med-1", keyword: "医院,药房,药店,体检,牙科,挂号", category: "医疗", type: "expense" },
  { id: "r-edu-1", keyword: "课程,书籍,培训,学费,考试", category: "教育", type: "expense" },
  { id: "r-inc-1", keyword: "工资,薪资,发薪,月薪", category: "工资", type: "income" },
  { id: "r-inc-2", keyword: "奖金,年终奖,绩效,报销", category: "奖金", type: "income" },
  { id: "r-inc-3", keyword: "分红,利息,理财,收益,基金赎回", category: "理财", type: "income" },
  { id: "r-inc-4", keyword: "副业,稿费,咨询,外包,兼职", category: "副业", type: "income" },
  { id: "r-inc-5", keyword: "退款,退货", category: "退款", type: "income" },
];

export function uid(prefix = "id") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function formatDateISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatMonthISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return formatMonthISO(d);
}

export function formatCurrency(value, { signed = false, compact = false } = {}) {
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  let formatted;
  if (compact && abs >= 10000) {
    formatted = `${(abs / 10000).toFixed(abs >= 100000 ? 1 : 2)}万`;
  } else {
    formatted = abs.toLocaleString("zh-CN", {
      minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    });
  }
  if (num < 0) return `-¥${formatted}`;
  if (signed && num > 0) return `+¥${formatted}`;
  return `¥${formatted}`;
}

export function getCategoryColor(category, type = "expense") {
  const list = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const hit = list.find((c) => c.name === category);
  if (hit) return hit.color;
  const other = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES].find((c) => c.name === category);
  return other ? other.color : "#889199";
}

export function computeTxFingerprint(tx) {
  const amt = Number(tx.amount || 0).toFixed(2);
  const note = String(tx.note || "").trim().toLowerCase().replace(/\s+/g, " ");
  const toPart = tx.type === "transfer" && tx.toAccountId ? `|${tx.toAccountId}` : "";
  return `${tx.date}|${tx.type}|${amt}|${note}${toPart}`;
}

export function applyAccountDelta(accounts = [], tx, direction = 1) {
  if (!tx) return;
  const amt = (Number(tx.amount) || 0) * direction;
  if (tx.type === "transfer") {
    const fromAcc = accounts.find((a) => a.id === tx.accountId);
    const toAcc = accounts.find((a) => a.id === tx.toAccountId);
    if (fromAcc) fromAcc.balance = Math.round((Number(fromAcc.balance || 0) - amt) * 100) / 100;
    if (toAcc) toAcc.balance = Math.round((Number(toAcc.balance || 0) + amt) * 100) / 100;
  } else {
    const acc = accounts.find((a) => a.id === tx.accountId);
    if (!acc) return;
    const delta = tx.type === "income" ? amt : -amt;
    acc.balance = Math.round((Number(acc.balance || 0) + delta) * 100) / 100;
  }
}

function findAccountByToken(accounts, tok) {
  if (!accounts.length || !tok || tok.length < 2) return null;
  const tokLow = tok.toLowerCase();
  return (
    accounts.find((a) => {
      const nameLow = a.name.toLowerCase();
      return (
        nameLow.includes(tokLow) ||
        tokLow.includes(nameLow) ||
        (tokLow.includes("招商") && nameLow.includes("招")) ||
        (tokLow.includes("储蓄") && a.type === "bank") ||
        (tokLow.includes("信用卡") && a.type === "credit") ||
        (tokLow.includes("基金") && a.type === "invest") ||
        (tokLow.includes("投资") && a.type === "invest") ||
        (tokLow.includes("现金") && a.type === "cash") ||
        (tokLow.includes("零钱") && a.type === "cash") ||
        (tokLow.includes("微信") && nameLow.includes("微信"))
      );
    }) || null
  );
}

export function applyCategorizationRules(text, rules = DEFAULT_RULES, preferredType = null) {
  const hay = String(text || "").toLowerCase();
  if (!hay) return null;
  for (const rule of rules) {
    if (preferredType && rule.type && rule.type !== preferredType) continue;
    const keywords = String(rule.keyword || "")
      .split(/[,，、/|]+/)
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    if (keywords.some((kw) => hay.includes(kw))) {
      return {
        category: rule.category,
        type: rule.type || preferredType || "expense",
      };
    }
  }
  return null;
}

export function parseQuickEntry(input, { accounts = [], rules = DEFAULT_RULES, today = formatDateISO() } = {}) {
  const raw = String(input || "").trim();
  if (!raw) return { ok: false, error: "请输入记账内容，例如：午餐 32" };

  let text = raw;
  let explicitType = null;

  if (text.startsWith("+")) {
    explicitType = "income";
    text = text.slice(1).trim();
  } else if (text.startsWith("-")) {
    explicitType = "expense";
    text = text.slice(1).trim();
  }

  // Extract tags like #工作 #报销
  const tags = [];
  text = text.replace(/#([^\s#]+)/g, (_, tag) => {
    tags.push(tag.trim());
    return " ";
  });

  // Extract explicit ISO date YYYY-MM-DD
  let date = today;
  text = text.replace(/\b(\d{4}-\d{2}-\d{2})\b/, (_, d) => {
    date = d;
    return " ";
  });

  // Extract amount (supports optional sign, ¥/￥, commas, decimals)
  const amountRegex = /(?:^|\s)([+-])?[¥￥]?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?=\s|$|元)/;
  const match = text.match(amountRegex);
  if (!match) {
    return { ok: false, error: "未识别到金额，例如：咖啡 28 或 +工资 12000" };
  }

  const signInAmount = match[1];
  if (signInAmount === "+") explicitType = "income";
  if (signInAmount === "-") explicitType = "expense";

  const amountStr = `${match[2].replace(/,/g, "")}${match[3] ? "." + match[3] : ""}`;
  const amount = Number(amountStr);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "金额必须大于 0" };
  }

  // Remove matched amount (and trailing 元 if any)
  const matchStart = match.index;
  const matchEnd = matchStart + match[0].length;
  let remainder = (text.slice(0, matchStart) + " " + text.slice(matchEnd).replace(/^元/, "")).trim();
  const tokens = remainder.split(/\s+/).filter(Boolean);

  // Match transfer syntax: "转 招商卡->信用卡 3000" or "还款 3000 招商卡->信用卡"
  const arrowMatch = remainder.match(/([^\s]+)\s*(?:->|→)\s*([^\s]+)/);
  const isTransferIntent =
    !explicitType &&
    (Boolean(arrowMatch) || /^(?:转|转账|还款)\b/.test(remainder) || tokens.some((t) => /^(?:转账|还款)$/.test(t)));

  if (isTransferIntent && accounts.length >= 2) {
    let fromAcc = null;
    let toAcc = null;
    let cleanRemainder = remainder;

    if (arrowMatch) {
      fromAcc = findAccountByToken(accounts, arrowMatch[1]);
      toAcc = findAccountByToken(accounts, arrowMatch[2]);
      cleanRemainder = (remainder.slice(0, arrowMatch.index) + " " + remainder.slice(arrowMatch.index + arrowMatch[0].length)).trim();
    } else {
      const isRepay = /还款/.test(remainder);
      for (const tok of tokens) {
        const hit = findAccountByToken(accounts, tok);
        if (hit) {
          if (isRepay && hit.type === "credit" && !toAcc) toAcc = hit;
          else if (!fromAcc) fromAcc = hit;
          else if (!toAcc && hit.id !== fromAcc.id) toAcc = hit;
        }
      }
    }

    if (!fromAcc) fromAcc = accounts.find((a) => a.type === "bank") || accounts[0];
    if (!toAcc || toAcc.id === fromAcc.id) {
      toAcc =
        (/还款/.test(remainder) && accounts.find((a) => a.type === "credit" && a.id !== fromAcc.id)) ||
        accounts.find((a) => a.id !== fromAcc.id) ||
        fromAcc;
    }

    const note = cleanRemainder.replace(/^(?:转|转账)\s*/, "").trim() || (/还款/.test(remainder) ? "信用卡还款" : `${fromAcc.name} → ${toAcc.name}`);
    const tx = {
      id: uid("tx"),
      date,
      type: "transfer",
      amount: Math.round(amount * 100) / 100,
      category: "账户转账",
      accountId: fromAcc.id,
      toAccountId: toAcc.id,
      note,
      tags,
      source: "quick",
    };
    tx.fingerprint = computeTxFingerprint(tx);
    return { ok: true, tx };
  }

  // Match account from tokens
  let accountId = accounts[0]?.id || "acc-bank";
  const remainingTokens = [];
  let matchedAccount = false;

  for (const tok of tokens) {
    if (!matchedAccount && accounts.length > 0 && tok.length >= 2) {
      const acc = findAccountByToken(accounts, tok);
      if (acc) {
        accountId = acc.id;
        matchedAccount = true;
        continue;
      }
    }
    remainingTokens.push(tok);
  }

  const note = remainingTokens.join(" ").trim() || (explicitType === "income" ? "收入记录" : "日常消费");

  // Detect category via explicit category name in note/tags or rule engine
  const allExpenseNames = EXPENSE_CATEGORIES.map((c) => c.name);
  const allIncomeNames = INCOME_CATEGORIES.map((c) => c.name);

  let type = explicitType || "expense";
  let category = null;

  // Check if any tag or token is an exact category name
  const candidates = [...remainingTokens, ...tags];
  for (const cand of candidates) {
    if (type === "income" && allIncomeNames.includes(cand)) {
      category = cand;
      break;
    }
    if (!explicitType && allIncomeNames.includes(cand)) {
      category = cand;
      type = "income";
      break;
    }
    if (allExpenseNames.includes(cand)) {
      category = cand;
      if (!explicitType) type = "expense";
      break;
    }
  }

  // Apply rule engine
  if (!category) {
    const ruleHit = applyCategorizationRules(
      `${note} ${tags.join(" ")}`,
      rules,
      explicitType
    );
    if (ruleHit) {
      category = ruleHit.category;
      if (!explicitType && ruleHit.type) type = ruleHit.type;
    }
  }

  if (!category) {
    category = type === "income" ? "其他收入" : "其他";
  }

  const tx = {
    id: uid("tx"),
    date,
    type,
    amount: Math.round(amount * 100) / 100,
    category,
    accountId,
    note,
    tags,
    source: "quick",
  };
  tx.fingerprint = computeTxFingerprint(tx);

  return { ok: true, tx };
}

export function computeNetWorth(accounts = []) {
  let totalAssets = 0;
  let totalLiabilities = 0;
  for (const acc of accounts) {
    const bal = Number(acc.balance) || 0;
    if (bal >= 0) totalAssets += bal;
    else totalLiabilities += Math.abs(bal);
  }
  return {
    totalAssets: Math.round(totalAssets * 100) / 100,
    totalLiabilities: Math.round(totalLiabilities * 100) / 100,
    netWorth: Math.round((totalAssets - totalLiabilities) * 100) / 100,
  };
}

export function computeMonthlySummary(state, monthStr) {
  const txs = (state.transactions || []).filter((t) => String(t.date || "").startsWith(monthStr));
  let income = 0;
  let expense = 0;
  let transferCount = 0;
  const catMap = new Map();

  for (const tx of txs) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === "transfer") {
      transferCount += 1;
      continue;
    }
    if (tx.type === "income") {
      income += amt;
    } else {
      expense += amt;
      catMap.set(tx.category, (catMap.get(tx.category) || 0) + amt);
    }
  }

  income = Math.round(income * 100) / 100;
  expense = Math.round(expense * 100) / 100;
  const balance = Math.round((income - expense) * 100) / 100;
  const budget = Math.max(0, Number(state.monthlyBudget) || 0);
  const budgetPct = budget > 0 ? Math.round((expense / budget) * 1000) / 10 : 0;
  const budgetStatus = budget <= 0 ? "ok" : budgetPct > 100 ? "over" : budgetPct >= 80 ? "warn" : "ok";

  const categoryBreakdown = [...catMap.entries()]
    .map(([category, amount]) => ({
      category,
      amount: Math.round(amount * 100) / 100,
      pct: expense > 0 ? Math.round((amount / expense) * 1000) / 10 : 0,
      color: getCategoryColor(category, "expense"),
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    month: monthStr,
    income,
    expense,
    balance,
    budget,
    budgetPct,
    budgetStatus,
    remainingBudget: Math.round((budget - expense) * 100) / 100,
    categoryBreakdown,
    txCount: txs.length,
    transferCount,
  };
}

export function computeCategoryBudgets(state, monthStr) {
  const limits = state.categoryBudgets || {};
  const summary = computeMonthlySummary(state, monthStr);
  const spentMap = new Map(summary.categoryBreakdown.map((c) => [c.category, c.amount]));
  const items = [];
  for (const [category, rawLimit] of Object.entries(limits)) {
    const limit = Number(rawLimit) || 0;
    if (limit <= 0) continue;
    const spent = Math.round((spentMap.get(category) || 0) * 100) / 100;
    const pct = Math.round((spent / limit) * 1000) / 10;
    const status = pct > 100 ? "over" : pct >= 80 ? "warn" : "ok";
    items.push({
      category,
      color: getCategoryColor(category, "expense"),
      spent,
      limit,
      pct,
      status,
      remaining: Math.round((limit - spent) * 100) / 100,
    });
  }
  return items.sort((a, b) => b.pct - a.pct);
}

export function computeDailyHeatmap(state, monthStr, todayStr = formatDateISO()) {
  const [y, m] = monthStr.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const jsWeekday = new Date(y, m - 1, 1).getDay(); // 0=Sun..6=Sat
  const firstWeekday = (jsWeekday + 6) % 7; // 0=Mon..6=Sun

  const dailyMap = new Map();
  for (const tx of state.transactions || []) {
    if (tx.type !== "expense" || !String(tx.date || "").startsWith(monthStr)) continue;
    const prev = dailyMap.get(tx.date) || { amount: 0, count: 0 };
    prev.amount += Number(tx.amount) || 0;
    prev.count += 1;
    dailyMap.set(tx.date, prev);
  }

  let maxDaily = 0;
  for (const v of dailyMap.values()) {
    if (v.amount > maxDaily) maxDaily = v.amount;
  }

  const days = [];
  let noSpendDays = 0;
  const isCurrentMonth = todayStr.startsWith(monthStr);
  const isFutureMonth = monthStr > todayStr.slice(0, 7);

  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${monthStr}-${String(day).padStart(2, "0")}`;
    const entry = dailyMap.get(date) || { amount: 0, count: 0 };
    const amount = Math.round(entry.amount * 100) / 100;
    let level = 0;
    if (amount > 0 && maxDaily > 0) {
      const ratio = amount / maxDaily;
      level = ratio >= 0.75 ? 4 : ratio >= 0.45 ? 3 : ratio >= 0.18 ? 2 : 1;
    }
    const isFutureDay = isFutureMonth || (isCurrentMonth && date > todayStr);
    if (!isFutureDay && amount === 0) noSpendDays += 1;
    days.push({ date, day, amount, count: entry.count, level, isFuture: isFutureDay });
  }

  return { month: monthStr, firstWeekday, daysInMonth, noSpendDays, maxDaily: Math.round(maxDaily * 100) / 100, days };
}

export function computeMonthlyInsights(state, monthStr, todayStr = formatDateISO()) {
  const cur = computeMonthlySummary(state, monthStr);
  const prev = computeMonthlySummary(state, shiftMonth(monthStr, -1));
  const heatmap = computeDailyHeatmap(state, monthStr, todayStr);

  const momDeltaPct =
    prev.expense > 0 ? Math.round(((cur.expense - prev.expense) / prev.expense) * 1000) / 10 : null;

  let projectedExpense = cur.expense;
  if (todayStr.startsWith(monthStr)) {
    const elapsed = Math.max(1, Number(todayStr.slice(8, 10)) || 1);
    projectedExpense = Math.round((cur.expense / elapsed) * heatmap.daysInMonth);
  }

  const monthExpenses = (state.transactions || []).filter(
    (t) => t.type === "expense" && String(t.date || "").startsWith(monthStr)
  );
  let largestExpense = null;
  for (const tx of monthExpenses) {
    if (!largestExpense || Number(tx.amount) > Number(largestExpense.amount)) {
      largestExpense = { note: tx.note, amount: Number(tx.amount), category: tx.category, date: tx.date };
    }
  }

  return {
    month: monthStr,
    momDeltaPct,
    prevExpense: prev.expense,
    projectedExpense,
    noSpendDays: heatmap.noSpendDays,
    largestExpense,
    topCategory: cur.categoryBreakdown[0] || null,
  };
}

export function advanceSubscriptionDate(dateStr, cycle = "monthly") {
  const [y, m, d] = String(dateStr || formatDateISO()).split("-").map(Number);
  const targetYear = cycle === "yearly" ? y + 1 : y;
  const targetMonth = cycle === "yearly" ? m : m + 1;
  const maxDay = new Date(targetYear, targetMonth, 0).getDate();
  const next = new Date(targetYear, targetMonth - 1, Math.min(d || 1, maxDay));
  return formatDateISO(next);
}

export function postSubscription(state, subId, todayStr = formatDateISO()) {
  const sub = (state.subscriptions || []).find((s) => s.id === subId);
  if (!sub) return { ok: false, error: "未找到该订阅" };

  const tx = {
    id: uid("tx"),
    date: todayStr,
    type: "expense",
    amount: Math.round((Number(sub.amount) || 0) * 100) / 100,
    category: sub.category || "订阅",
    accountId: sub.accountId || state.accounts?.[0]?.id || "acc-bank",
    note: `${sub.name}（周期订阅）`,
    tags: ["订阅"],
    source: "subscription",
  };
  tx.fingerprint = computeTxFingerprint(tx);

  state.transactions.push(tx);
  applyAccountDelta(state.accounts, tx, 1);
  sub.nextDate = advanceSubscriptionDate(sub.nextDate || todayStr, sub.cycle);
  return { ok: true, tx, nextDate: sub.nextDate };
}

export function computeGoalsSummary(goals = [], todayStr = formatDateISO()) {
  const today = new Date(`${todayStr}T00:00:00`);
  return goals.map((g) => {
    const target = Math.max(1, Number(g.target) || 1);
    const current = Math.max(0, Number(g.current) || 0);
    const remaining = Math.max(0, Math.round((target - current) * 100) / 100);
    const pct = Math.min(100, Math.round((current / target) * 1000) / 10);
    let monthsLeft = null;
    let monthlyNeeded = null;
    if (g.deadline && remaining > 0) {
      const end = new Date(`${g.deadline}T00:00:00`);
      if (Number.isFinite(end.getTime())) {
        const diffDays = Math.max(1, Math.round((end.getTime() - today.getTime()) / 86400000));
        monthsLeft = Math.max(1, Math.ceil(diffDays / 30));
        monthlyNeeded = Math.round((remaining / monthsLeft) * 100) / 100;
      }
    }
    return {
      ...g,
      target,
      current,
      remaining,
      pct,
      monthsLeft,
      monthlyNeeded,
      isComplete: current >= target,
    };
  });
}

export function contributeToGoal(state, goalId, amount) {
  const amt = Math.round((Number(amount) || 0) * 100) / 100;
  if (amt <= 0) return { ok: false, error: "存入金额必须大于 0" };
  const goal = (state.goals || []).find((g) => g.id === goalId);
  if (!goal) return { ok: false, error: "未找到该储蓄目标" };
  goal.current = Math.round(((Number(goal.current) || 0) + amt) * 100) / 100;
  return { ok: true, goal };
}

export function computeSixMonthTrend(state, endMonthStr) {
  const months = [];
  for (let i = 5; i >= 0; i--) {
    months.push(shiftMonth(endMonthStr, -i));
  }

  const currentNetWorth = computeNetWorth(state.accounts || []).netWorth;
  const rows = months.map((m) => {
    const summary = computeMonthlySummary(state, m);
    return {
      month: m,
      label: `${Number(m.slice(5, 7))}月`,
      income: summary.income,
      expense: summary.expense,
      net: summary.balance,
      netWorth: currentNetWorth,
    };
  });

  // Walk backwards from the latest month's net worth using monthly net deltas
  let running = currentNetWorth;
  for (let i = rows.length - 1; i >= 0; i--) {
    rows[i].netWorth = Math.round(running * 100) / 100;
    running -= rows[i].net;
  }

  return rows;
}

export function computeSubscriptionsSummary(subscriptions = [], todayStr = formatDateISO()) {
  const todayMs = new Date(`${todayStr}T00:00:00`).getTime();
  let monthlyTotal = 0;
  let yearlyTotal = 0;
  const items = [];

  for (const sub of subscriptions) {
    const amt = Number(sub.amount) || 0;
    const monthly = sub.cycle === "yearly" ? amt / 12 : amt;
    const yearly = sub.cycle === "yearly" ? amt : amt * 12;

    let daysUntil = null;
    if (sub.nextDate) {
      const nextMs = new Date(`${sub.nextDate}T00:00:00`).getTime();
      if (Number.isFinite(nextMs)) {
        daysUntil = Math.round((nextMs - todayMs) / 86400000);
      }
    }

    if (sub.active !== false) {
      monthlyTotal += monthly;
      yearlyTotal += yearly;
    }

    items.push({
      ...sub,
      monthlyCost: Math.round(monthly * 100) / 100,
      yearlyCost: Math.round(yearly * 100) / 100,
      daysUntil,
      isUpcoming: sub.active !== false && daysUntil !== null && daysUntil >= 0 && daysUntil <= 14,
    });
  }

  items.sort((a, b) => (a.daysUntil ?? 999) - (b.daysUntil ?? 999));

  return {
    monthlyTotal: Math.round(monthlyTotal * 100) / 100,
    yearlyTotal: Math.round(yearlyTotal * 100) / 100,
    upcomingCount: items.filter((i) => i.isUpcoming).length,
    items,
  };
}

export function createDefaultState(now = new Date()) {
  const curMonth = formatMonthISO(now);
  const clampDay = (monthStr, day) => {
    const [y, m] = monthStr.split("-").map(Number);
    const maxD = new Date(y, m, 0).getDate();
    return `${monthStr}-${String(Math.min(day, maxD)).padStart(2, "0")}`;
  };

  const accounts = [
    { id: "acc-bank", name: "招商储蓄卡", type: "bank", balance: 48600 },
    { id: "acc-credit", name: "招行信用卡", type: "credit", balance: -3420 },
    { id: "acc-invest", name: "指数基金账户", type: "invest", balance: 82500 },
    { id: "acc-cash", name: "微信零钱", type: "cash", balance: 2680 },
  ];

  const curDay = Math.min(now.getDate(), 28);
  const d = (offset) => clampDay(curMonth, Math.max(1, curDay - offset));

  const sampleCurrentMonth = [
    { date: clampDay(curMonth, 1), type: "income", amount: 18500, category: "工资", accountId: "acc-bank", note: "月度薪资入账", tags: ["工作"] },
    { date: clampDay(curMonth, 2), type: "expense", amount: 2600, category: "居家", accountId: "acc-bank", note: "公寓月租", tags: ["固定"] },
    { date: d(5), type: "expense", amount: 348, category: "购物", accountId: "acc-credit", note: "山姆日常补货", tags: ["生活"] },
    { date: d(4), type: "expense", amount: 186, category: "餐饮", accountId: "acc-credit", note: "周末朋友聚餐", tags: [] },
    { date: d(3), type: "expense", amount: 68, category: "订阅", accountId: "acc-credit", note: "iCloud+ 2TB 空间", tags: ["订阅"] },
    { date: d(3), type: "expense", amount: 42, category: "交通", accountId: "acc-cash", note: "高德打车回住处", tags: [] },
    { date: d(2), type: "income", amount: 1200, category: "副业", accountId: "acc-bank", note: "设计顾问结算", tags: ["副业"] },
    { date: d(2), type: "expense", amount: 299, category: "娱乐", accountId: "acc-credit", note: "室内音乐会门票", tags: [] },
    { date: d(1), type: "expense", amount: 128, category: "教育", accountId: "acc-credit", note: "纸质书两本", tags: ["阅读"] },
    { date: d(1), type: "expense", amount: 36, category: "餐饮", accountId: "acc-cash", note: "Manner 拿铁与可颂", tags: [] },
    { date: d(0), type: "expense", amount: 48, category: "餐饮", accountId: "acc-cash", note: "轻食午餐沙拉", tags: [] },
    { date: d(0), type: "expense", amount: 165, category: "医疗", accountId: "acc-bank", note: "口腔年度洁牙", tags: [] },
  ];

  // Historical 5 months for realistic 6-month trend
  const histSeeds = [
    { offset: -5, inc: 17200, exp: [2600, 1420, 680, 420, 310] },
    { offset: -4, inc: 17500, exp: [2600, 1580, 920, 380, 240] },
    { offset: -3, inc: 18800, exp: [2600, 1360, 740, 560, 410] },
    { offset: -2, inc: 18500, exp: [2600, 1690, 1120, 490, 320] },
    { offset: -1, inc: 19200, exp: [2600, 1480, 860, 520, 290] },
  ];
  const histCats = ["居家", "餐饮", "购物", "交通", "娱乐"];

  const transactions = [];
  let seq = 1;
  for (const h of histSeeds) {
    const m = shiftMonth(curMonth, h.offset);
    transactions.push({
      id: `sample-${seq++}`,
      date: clampDay(m, 5),
      type: "income",
      amount: h.inc,
      category: "工资",
      accountId: "acc-bank",
      note: "月度薪资与理财分红",
      tags: ["工作"],
      source: "sample",
    });
    h.exp.forEach((amt, idx) => {
      transactions.push({
        id: `sample-${seq++}`,
        date: clampDay(m, 6 + idx * 4),
        type: "expense",
        amount: amt,
        category: histCats[idx],
        accountId: idx === 0 ? "acc-bank" : "acc-credit",
        note: `${histCats[idx]}月度汇总支出`,
        tags: [],
        source: "sample",
      });
    });
  }

  for (const item of sampleCurrentMonth) {
    transactions.push({
      id: `sample-${seq++}`,
      ...item,
      source: "sample",
    });
  }

  for (const tx of transactions) {
    tx.fingerprint = computeTxFingerprint(tx);
  }

  const nextDays = (delta) => {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta);
    return formatDateISO(dt);
  };

  const subscriptions = [
    { id: "sub-1", name: "iCloud+ 2TB", amount: 68, cycle: "monthly", nextDate: nextDays(4), category: "订阅", accountId: "acc-credit", active: true, source: "sample" },
    { id: "sub-2", name: "Spotify 家庭方案", amount: 38, cycle: "monthly", nextDate: nextDays(11), category: "订阅", accountId: "acc-credit", active: true, source: "sample" },
    { id: "sub-3", name: "健身房月卡", amount: 260, cycle: "monthly", nextDate: nextDays(18), category: "居家", accountId: "acc-bank", active: true, source: "sample" },
    { id: "sub-4", name: "云主机与域名续费", amount: 480, cycle: "yearly", nextDate: nextDays(42), category: "订阅", accountId: "acc-credit", active: true, source: "sample" },
  ];

  const goals = [
    { id: "goal-1", name: "应急备用金", target: 50000, current: 32000, deadline: nextDays(240), color: "#2f6f52", source: "sample" },
    { id: "goal-2", name: "年度旅行基金", target: 12000, current: 7400, deadline: nextDays(150), color: "#4a7c8c", source: "sample" },
  ];

  return {
    version: 2,
    _rev: 0,
    hasSampleData: true,
    monthlyBudget: 6000,
    categoryBudgets: { 餐饮: 1500, 购物: 1000, 娱乐: 500 },
    privacyMode: false,
    theme: "system",
    palette: "paper",
    accounts,
    transactions,
    subscriptions,
    goals,
    rules: DEFAULT_RULES.map((r) => ({ ...r })),
  };
}

export function normalizeState(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== "object") return base;
  const catBudgets =
    raw.categoryBudgets && typeof raw.categoryBudgets === "object"
      ? Object.fromEntries(
          Object.entries(raw.categoryBudgets)
            .filter(([, v]) => Number.isFinite(Number(v)) && Number(v) > 0)
            .map(([k, v]) => [String(k), Math.round(Number(v) * 100) / 100])
        )
      : {};

  const accounts =
    Array.isArray(raw.accounts) && raw.accounts.length > 0
      ? raw.accounts
          .filter((a) => a && typeof a === "object" && String(a.id || "").trim() && String(a.name || "").trim())
          .map((a) => ({
            id: String(a.id).trim(),
            name: String(a.name).trim(),
            type: sanitizeAccountType(a.type),
            balance: Number.isFinite(Number(a.balance)) ? Math.round(Number(a.balance) * 100) / 100 : 0,
          }))
      : base.accounts;
  const finalAccounts = accounts.length > 0 ? accounts : base.accounts;
  const validAccIds = new Set(finalAccounts.map((a) => a.id));
  const fallbackAccId = finalAccounts[0].id;
  const secondAccId = finalAccounts[1]?.id || fallbackAccId;

  const transactions = Array.isArray(raw.transactions)
    ? raw.transactions
        .filter((t) => t && typeof t === "object")
        .map((t) => {
          const type = sanitizeTxType(t.type);
          const accountId = validAccIds.has(t.accountId) ? t.accountId : fallbackAccId;
          const next = {
            ...t,
            id: String(t.id || uid("tx")),
            date: typeof t.date === "string" && ISO_DATE_RE.test(t.date) ? t.date : formatDateISO(),
            type,
            amount: Number.isFinite(Number(t.amount)) ? Math.max(0, Math.round(Number(t.amount) * 100) / 100) : 0,
            category: String(t.category || (type === "transfer" ? "账户转账" : type === "income" ? "其他收入" : "其他")),
            accountId,
            note: String(t.note ?? ""),
            tags: Array.isArray(t.tags) ? t.tags.map((x) => String(x)).filter(Boolean) : [],
          };
          if (type === "transfer") {
            next.toAccountId = validAccIds.has(t.toAccountId)
              ? t.toAccountId
              : accountId === fallbackAccId
              ? secondAccId
              : fallbackAccId;
          } else {
            delete next.toAccountId;
          }
          next.fingerprint = next.fingerprint || computeTxFingerprint(next);
          return next;
        })
    : [];

  const subscriptions = Array.isArray(raw.subscriptions)
    ? raw.subscriptions
        .filter((s) => s && typeof s === "object")
        .map((s) => ({
          ...s,
          id: String(s.id || uid("sub")),
          name: String(s.name || "未命名订阅"),
          amount: Number.isFinite(Number(s.amount)) ? Math.max(0, Math.round(Number(s.amount) * 100) / 100) : 0,
          cycle: sanitizeCycle(s.cycle),
          nextDate: typeof s.nextDate === "string" && ISO_DATE_RE.test(s.nextDate) ? s.nextDate : formatDateISO(),
          category: String(s.category || "订阅"),
          accountId: validAccIds.has(s.accountId) ? s.accountId : fallbackAccId,
          active: s.active !== false,
        }))
    : [];

  const goals = Array.isArray(raw.goals)
    ? raw.goals
        .filter((g) => g && typeof g === "object")
        .map((g) => ({
          ...g,
          id: String(g.id || uid("goal")),
          name: String(g.name || "未命名目标"),
          target: Number.isFinite(Number(g.target)) ? Math.max(1, Math.round(Number(g.target) * 100) / 100) : 1,
          current: Number.isFinite(Number(g.current)) ? Math.max(0, Math.round(Number(g.current) * 100) / 100) : 0,
          deadline: typeof g.deadline === "string" && ISO_DATE_RE.test(g.deadline) ? g.deadline : "",
          color: sanitizeColor(g.color, "#2f6f52"),
        }))
    : [];

  const rules =
    Array.isArray(raw.rules) && raw.rules.length > 0
      ? raw.rules
          .filter((r) => r && typeof r === "object" && String(r.keyword || "").trim() && String(r.category || "").trim())
          .map((r) => ({
            id: String(r.id || uid("rule")),
            keyword: String(r.keyword).trim(),
            category: String(r.category).trim(),
            type: r.type === "income" ? "income" : "expense",
          }))
      : base.rules;

  return {
    version: 2,
    _rev: Number.isInteger(raw._rev) && raw._rev >= 0 ? raw._rev : 0,
    hasSampleData: Boolean(raw.hasSampleData),
    monthlyBudget: Number.isFinite(Number(raw.monthlyBudget)) ? Math.max(0, Number(raw.monthlyBudget)) : base.monthlyBudget,
    categoryBudgets: catBudgets,
    privacyMode: Boolean(raw.privacyMode),
    theme: ["system", "light", "dark"].includes(raw.theme) ? raw.theme : "system",
    palette: ["paper", "moss"].includes(raw.palette) ? raw.palette : "paper",
    accounts: finalAccounts,
    transactions,
    subscriptions,
    goals,
    rules: rules.length > 0 ? rules : base.rules,
  };
}

export function validateBackupPayload(raw, { maxBytes = MAX_BACKUP_BYTES, byteLength = null } = {}) {
  if (byteLength !== null && byteLength > maxBytes) {
    return { ok: false, error: `备份文件超过大小限制（上限 ${Math.round(maxBytes / (1024 * 1024))}MB）` };
  }

  let data = raw;
  if (typeof raw === "string") {
    const encodedLen = new TextEncoder().encode(raw).length;
    if (encodedLen > maxBytes) {
      return { ok: false, error: `备份文件超过大小限制（上限 ${Math.round(maxBytes / (1024 * 1024))}MB）` };
    }
    try {
      data = JSON.parse(raw);
    } catch {
      return { ok: false, error: "JSON 文件格式无效，无法解析" };
    }
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const encodedLen = new TextEncoder().encode(JSON.stringify(raw)).length;
    if (encodedLen > maxBytes) {
      return { ok: false, error: `备份文件超过大小限制（上限 ${Math.round(maxBytes / (1024 * 1024))}MB）` };
    }
  } else {
    return { ok: false, error: "备份数据结构无效" };
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "备份文件内容必须是有效的 JSON 对象" };
  }

  if (data.encrypted === true) {
    return { ok: false, error: "这是加密备份文件，请使用下方「解密导入」" };
  }

  if (data.version !== undefined) {
    const v = Number(data.version);
    if (!Number.isInteger(v) || v < 1 || v > 2) {
      return { ok: false, error: `不支持的备份版本：${String(data.version)}` };
    }
  }

  const hasLedgerArrays =
    Array.isArray(data.accounts) ||
    Array.isArray(data.transactions) ||
    Array.isArray(data.subscriptions) ||
    Array.isArray(data.goals);
  if (!hasLedgerArrays) {
    return { ok: false, error: "备份文件缺少有效的账本字段（accounts / transactions）" };
  }

  for (const field of ["accounts", "transactions", "subscriptions", "goals", "rules"]) {
    if (data[field] !== undefined && !Array.isArray(data[field])) {
      return { ok: false, error: `备份字段 ${field} 格式无效（应为数组）` };
    }
  }

  if (Array.isArray(data.accounts)) {
    if (data.accounts.length === 0) {
      return { ok: false, error: "备份文件中至少需要包含一个有效账户" };
    }
    for (const acc of data.accounts) {
      if (
        !acc ||
        typeof acc !== "object" ||
        typeof acc.id !== "string" ||
        !acc.id.trim() ||
        typeof acc.name !== "string" ||
        !acc.name.trim() ||
        !Number.isFinite(Number(acc.balance))
      ) {
        return { ok: false, error: "备份文件包含损坏的账户记录" };
      }
    }
  }

  let droppedRecords = 0;
  let cleanedTransactions = [];
  if (Array.isArray(data.transactions)) {
    for (const tx of data.transactions) {
      if (
        !tx ||
        typeof tx !== "object" ||
        typeof tx.date !== "string" ||
        !ISO_DATE_RE.test(tx.date) ||
        !Number.isFinite(Number(tx.amount)) ||
        Number(tx.amount) < 0
      ) {
        droppedRecords += 1;
        continue;
      }
      cleanedTransactions.push(tx);
    }
    if (data.transactions.length > 0 && cleanedTransactions.length === 0) {
      return { ok: false, error: "备份文件中的所有账单记录均已损坏" };
    }
  }

  const state = normalizeState({
    ...data,
    transactions: cleanedTransactions,
  });

  return {
    ok: true,
    state,
    summary: {
      accounts: state.accounts.length,
      transactions: state.transactions.length,
      subscriptions: state.subscriptions.length,
      goals: state.goals.length,
      droppedRecords,
    },
  };
}

export function clearSampleData(state) {
  return {
    ...state,
    hasSampleData: false,
    transactions: (state.transactions || []).filter((t) => t.source !== "sample"),
    subscriptions: (state.subscriptions || []).filter((s) => s.source !== "sample"),
    goals: (state.goals || []).filter((g) => g.source !== "sample"),
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return createDefaultState();
  }
}

export function saveState(state, { force = false } = {}) {
  try {
    let storedRev = 0;
    const existingRaw = localStorage.getItem(STORAGE_KEY);
    if (existingRaw) {
      try {
        const existing = JSON.parse(existingRaw);
        if (Number.isInteger(existing?._rev) && existing._rev >= 0) {
          storedRev = existing._rev;
        }
      } catch {
        storedRev = 0;
      }
    }

    const currentRev = Number.isInteger(state?._rev) && state._rev >= 0 ? state._rev : 0;
    if (!force && storedRev > currentRev) {
      return {
        ok: false,
        conflict: true,
        rev: storedRev,
        error: "检测到其他标签页已更新账本，请先重新加载以避免覆盖",
      };
    }

    const nextRev = Math.max(currentRev, storedRev) + 1;
    const payload = { ...state, _rev: nextRev };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    state._rev = nextRev;
    return { ok: true, rev: nextRev };
  } catch (err) {
    const isQuota =
      err?.name === "QuotaExceededError" ||
      err?.code === 22 ||
      err?.code === 1014 ||
      /quota/i.test(String(err?.message || ""));
    return {
      ok: false,
      conflict: false,
      error: isQuota
        ? "本地存储空间已满，无法保存更改，请先导出备份并清理旧数据"
        : err?.message || "本地保存失败",
    };
  }
}

export function exportLedgerCsv(transactions = [], accounts = []) {
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const escapeCsv = (val, { numeric = false } = {}) => {
    let s = String(val ?? "");
    if (!numeric && /^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["日期", "类型", "金额", "分类", "账户", "备注", "标签"];
  const lines = [header.join(",")];
  const sorted = [...transactions].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  for (const tx of sorted) {
    const typeLabel = tx.type === "income" ? "收入" : tx.type === "transfer" ? "转账" : "支出";
    const accLabel =
      tx.type === "transfer" && tx.toAccountId
        ? `${accMap.get(tx.accountId) || tx.accountId || ""} → ${accMap.get(tx.toAccountId) || tx.toAccountId}`
        : accMap.get(tx.accountId) || tx.accountId || "";
    lines.push(
      [
        escapeCsv(tx.date),
        escapeCsv(typeLabel),
        escapeCsv(Number(tx.amount).toFixed(2), { numeric: true }),
        escapeCsv(tx.category),
        escapeCsv(accLabel),
        escapeCsv(tx.note || ""),
        escapeCsv((tx.tags || []).join(" ")),
      ].join(",")
    );
  }
  return "\uFEFF" + lines.join("\n");
}

export function exportMarkdownReport(state, period) {
  const isYear = /^\d{4}$/.test(period);
  const txs = (state.transactions || []).filter((t) => String(t.date || "").startsWith(period));
  let income = 0;
  let expense = 0;
  const catMap = new Map();
  for (const tx of txs) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === "transfer") continue;
    if (tx.type === "income") income += amt;
    else {
      expense += amt;
      catMap.set(tx.category, (catMap.get(tx.category) || 0) + amt);
    }
  }
  const net = income - expense;
  const nw = computeNetWorth(state.accounts || []);
  const subs = computeSubscriptionsSummary(state.subscriptions || []);
  const breakdown = [...catMap.entries()].sort((a, b) => b[1] - a[1]);

  const lines = [
    `# 素账 · ClearLedger ${isYear ? `${period} 年度` : `${period} 月度`}财务简报`,
    "",
    `> 生成时间：${formatDateISO()} · 共 ${txs.length} 笔账单`,
    "",
    "## 核心指标",
    "",
    `- **总收入**：${formatCurrency(income)}`,
    `- **总支出**：${formatCurrency(expense)}`,
    `- **净结余**：${formatCurrency(net, { signed: true })}`,
    `- **当前净资产**：${formatCurrency(nw.netWorth)}（总资产 ${formatCurrency(nw.totalAssets)} / 总负债 ${formatCurrency(nw.totalLiabilities)}）`,
    "",
    "## 支出分类明细",
    "",
    "| 分类 | 金额 | 占比 |",
    "| --- | ---: | ---: |",
  ];

  if (breakdown.length === 0) {
    lines.push("| 暂无支出 | ¥0 | 0% |");
  } else {
    for (const [cat, amt] of breakdown) {
      const pct = expense > 0 ? ((amt / expense) * 100).toFixed(1) : "0.0";
      lines.push(`| ${cat} | ${formatCurrency(amt)} | ${pct}% |`);
    }
  }

  lines.push(
    "",
    "## 固定订阅概览",
    "",
    `- **月均订阅成本**：${formatCurrency(subs.monthlyTotal)}`,
    `- **年化订阅成本**：${formatCurrency(subs.yearlyTotal)}`,
    "",
    "## 多账户资产清单",
    "",
    "| 账户 | 类型 | 当前余额 |",
    "| --- | --- | ---: |",
  );

  const typeMap = new Map(ACCOUNT_TYPES.map((t) => [t.id, t.label]));
  for (const acc of state.accounts || []) {
    lines.push(`| ${acc.name} | ${typeMap.get(acc.type) || acc.type} | ${formatCurrency(acc.balance)} |`);
  }

  return lines.join("\n");
}

/* AES-256-GCM + PBKDF2-SHA256 Encrypted Backup */
function bytesToBase64(bytes) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(b64, "base64"));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(passphrase, saltBytes, iterations = 200000) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("当前环境不支持 Web Crypto 加密");
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return subtle.deriveKey(
    { name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptBackup(state, passphrase) {
  if (typeof passphrase !== "string" || passphrase.length < 8) {
    throw new Error("请设置至少 8 位加密口令");
  }
  const iterations = 200000;
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(state));
  const cipherBuf = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  return {
    app: "clear-ledger",
    version: 1,
    encrypted: true,
    kdf: "PBKDF2-SHA256",
    iterations,
    cipher: "AES-256-GCM",
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    exportedAt: new Date().toISOString(),
  };
}

export async function decryptBackup(payload, passphrase) {
  if (!payload || payload.encrypted !== true || !payload.ciphertext || !payload.salt || !payload.iv) {
    throw new Error("无效的加密备份文件格式");
  }
  if (!passphrase) {
    throw new Error("请输入解密口令");
  }

  const rawIterations = payload.iterations === undefined ? 200000 : Number(payload.iterations);
  if (
    !Number.isInteger(rawIterations) ||
    rawIterations < MIN_PBKDF2_ITERATIONS ||
    rawIterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error(`无效的加密迭代次数（需在 ${MIN_PBKDF2_ITERATIONS} 至 ${MAX_PBKDF2_ITERATIONS} 之间）`);
  }

  let salt;
  let iv;
  let ciphertext;
  try {
    salt = base64ToBytes(payload.salt);
    iv = base64ToBytes(payload.iv);
    ciphertext = base64ToBytes(payload.ciphertext);
  } catch {
    throw new Error("无效的加密备份编码格式");
  }

  if (salt.length !== 16 || iv.length !== 12) {
    throw new Error("无效的加密备份参数（salt 须为 16 字节，iv 须为 12 字节）");
  }

  const key = await deriveAesKey(passphrase, salt, rawIterations);
  let json;
  try {
    const plainBuf = await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    json = new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("解密失败：口令不正确或备份文件已损坏");
  }

  const validated = validateBackupPayload(json);
  if (!validated.ok) {
    throw new Error(`解密成功但备份内容无效：${validated.error}`);
  }
  return validated.state;
}

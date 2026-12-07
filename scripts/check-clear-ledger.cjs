const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const webDir = path.resolve(__dirname, "..", "web");

async function loadModules() {
  const store = await import(pathToFileURL(path.join(webDir, "store.js")).href);
  const csv = await import(pathToFileURL(path.join(webDir, "csv-import.js")).href);
  const charts = await import(pathToFileURL(path.join(webDir, "charts.js")).href);
  return { store, csv, charts };
}

test("Quick-entry natural language parser handles shorthand, income, tags, and accounts", async () => {
  const { store } = await loadModules();
  const state = store.createDefaultState(new Date("2026-12-06T10:00:00"));
  const ctx = { accounts: state.accounts, rules: state.rules, today: "2026-12-06" };

  // Basic expense shorthand
  const r1 = store.parseQuickEntry("午餐 32", ctx);
  assert.equal(r1.ok, true);
  assert.equal(r1.tx.type, "expense");
  assert.equal(r1.tx.amount, 32);
  assert.equal(r1.tx.category, "餐饮");
  assert.equal(r1.tx.note, "午餐");

  // Income with tag
  const r2 = store.parseQuickEntry("+工资 12000 #工作", ctx);
  assert.equal(r2.ok, true);
  assert.equal(r2.tx.type, "income");
  assert.equal(r2.tx.amount, 12000);
  assert.equal(r2.tx.category, "工资");
  assert.deepEqual(r2.tx.tags, ["工作"]);

  // Expense with account matching
  const r3 = store.parseQuickEntry("咖啡 28.5 招商卡 2026-12-01", ctx);
  assert.equal(r3.ok, true);
  assert.equal(r3.tx.type, "expense");
  assert.equal(r3.tx.amount, 28.5);
  assert.equal(r3.tx.category, "餐饮");
  assert.equal(r3.tx.accountId, "acc-bank");
  assert.equal(r3.tx.date, "2026-12-01");

  // Invalid input without amount
  const r4 = store.parseQuickEntry("只有备注没有金额", ctx);
  assert.equal(r4.ok, false);
});

test("Auto-categorization rules match built-in and custom keywords", async () => {
  const { store } = await loadModules();
  const hit1 = store.applyCategorizationRules("瑞幸生椰拿铁", store.DEFAULT_RULES, "expense");
  assert.equal(hit1.category, "餐饮");

  const customRules = [
    { id: "c1", keyword: "猫粮,宠物医院", category: "居家", type: "expense" },
    ...store.DEFAULT_RULES,
  ];
  const hit2 = store.applyCategorizationRules("购买进口猫粮", customRules, "expense");
  assert.equal(hit2.category, "居家");
});

test("WeChat, Alipay, and Generic CSV parsing with BOM, rules, and deduplication", async () => {
  const { store, csv } = await loadModules();
  const state = store.createDefaultState(new Date("2026-12-06T10:00:00"));

  // WeChat sample CSV
  const w1 = csv.parseStatementCsv(csv.SAMPLE_WECHAT_CSV, {
    accounts: state.accounts,
    rules: state.rules,
    existingTransactions: [],
  });
  assert.equal(w1.ok, true);
  assert.equal(w1.format, "wechat");
  assert.equal(w1.candidates.length, 4); // 5th row is 不计收支 -> skipped
  assert.equal(w1.skipped, 1);
  assert.equal(w1.candidates[0].category, "餐饮"); // 瑞幸咖啡
  assert.equal(w1.candidates[1].category, "购物"); // 盒马鲜生
  assert.equal(w1.candidates[2].category, "交通"); // 高德打车
  assert.equal(w1.candidates[3].type, "income");  // 绩效奖金

  // Deduplication on re-import
  const w2 = csv.parseStatementCsv(csv.SAMPLE_WECHAT_CSV, {
    accounts: state.accounts,
    rules: state.rules,
    existingTransactions: w1.candidates,
  });
  assert.equal(w2.candidates.length, 0);
  assert.equal(w2.duplicates.length, 4);

  // Alipay CSV
  const alipayCsv = [
    "支付宝交易记录明细查询",
    "交易时间,交易分类,交易对方,商品说明,收/支,金额,收/付款方式,交易状态",
    "2026-12-04 19:20:00,餐饮美食,海底捞,双人晚餐,支出,218.00,花呗,交易成功",
    "2026-12-04 19:20:00,餐饮美食,海底捞,双人晚餐,支出,218.00,花呗,交易成功",
    "2026-12-04 20:00:00,投资理财,余额宝,收益发放,收入,12.34,余额宝,交易成功",
  ].join("\r\n");
  const a1 = csv.parseStatementCsv(alipayCsv, {
    accounts: state.accounts,
    rules: state.rules,
    existingTransactions: [],
  });
  assert.equal(a1.ok, true);
  assert.equal(a1.format, "alipay");
  assert.equal(a1.candidates.length, 2);
  assert.equal(a1.duplicates.length, 1);
  assert.equal(a1.candidates[0].accountId, "acc-credit");

  // Generic CSV
  const genericCsv = "date,type,amount,category,note\n2026-12-03,expense,55,娱乐,电影票\n2026-12-03,income,300,副业,插画稿费";
  const g1 = csv.parseStatementCsv(genericCsv, {
    accounts: state.accounts,
    rules: state.rules,
    existingTransactions: [],
  });
  assert.equal(g1.ok, true);
  assert.equal(g1.format, "generic");
  assert.equal(g1.candidates.length, 2);
  assert.equal(g1.candidates[1].type, "income");
});

test("Monthly budget status, net worth, 6-month trend, subscriptions, and SVG charts", async () => {
  const { store, charts } = await loadModules();
  const state = store.createDefaultState(new Date("2026-12-06T10:00:00"));

  // Net worth
  const nw = store.computeNetWorth(state.accounts);
  assert.equal(nw.totalAssets, 48600 + 82500 + 2680);
  assert.equal(nw.totalLiabilities, 3420);
  assert.equal(nw.netWorth, 48600 + 82500 + 2680 - 3420);

  // Budget status transitions: ok -> warn (>=80%) -> over (>100%)
  const sOk = store.computeMonthlySummary({ ...state, monthlyBudget: 10000 }, "2026-12");
  assert.equal(sOk.budgetStatus, "ok");

  const sWarn = store.computeMonthlySummary({ ...state, monthlyBudget: 4500 }, "2026-12");
  assert.equal(sWarn.budgetStatus, "warn");

  const sOver = store.computeMonthlySummary({ ...state, monthlyBudget: 2000 }, "2026-12");
  assert.equal(sOver.budgetStatus, "over");

  // Subscriptions annualization & upcoming
  const subSummary = store.computeSubscriptionsSummary(state.subscriptions, "2026-12-06");
  assert.equal(subSummary.monthlyTotal, 68 + 38 + 260 + 40);
  assert.equal(subSummary.yearlyTotal, (68 + 38 + 260) * 12 + 480);
  assert.equal(subSummary.upcomingCount, 2);

  // 6-month trend & SVG rendering
  const trend = store.computeSixMonthTrend(state, "2026-12");
  assert.equal(trend.length, 6);
  assert.equal(trend[5].netWorth, nw.netWorth);

  const donutSvg = charts.buildDonutSvg(sOk.categoryBreakdown, sOk.expense);
  assert.match(donutSvg, /<svg[^>]*donut-svg/);
  const trendSvg = charts.buildTrendSvg(trend);
  assert.match(trendSvg, /<svg[^>]*trend-svg/);

  // Clear sample data
  const cleared = store.clearSampleData(state);
  assert.equal(cleared.hasSampleData, false);
  assert.equal(cleared.transactions.length, 0);
  assert.equal(cleared.subscriptions.length, 0);
});

test("AES-256-GCM PBKDF2 encrypted backup roundtrip and wrong passphrase rejection", async () => {
  const { store } = await loadModules();
  const state = store.createDefaultState(new Date("2026-12-06T10:00:00"));
  state.monthlyBudget = 8888;

  const encrypted = await store.encryptBackup(state, "clear-ledger-secret-2026");
  assert.equal(encrypted.encrypted, true);
  assert.equal(encrypted.cipher, "AES-256-GCM");
  assert.equal(encrypted.kdf, "PBKDF2-SHA256");

  const restored = await store.decryptBackup(encrypted, "clear-ledger-secret-2026");
  assert.equal(restored.monthlyBudget, 8888);
  assert.equal(restored.transactions.length, state.transactions.length);

  await assert.rejects(
    () => store.decryptBackup(encrypted, "wrong-passphrase"),
    /解密失败/
  );
});

test("Service worker shellFiles covers all web assets and manifest is valid", () => {
  const swText = fs.readFileSync(path.join(webDir, "sw.js"), "utf8");
  const manifest = JSON.parse(fs.readFileSync(path.join(webDir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.short_name, "素账");
  assert.ok(swText.includes('SHELL_REVISION = "1.0.0-dev"'));

  const diskAssets = fs.readdirSync(webDir).filter((f) => f !== "sw.js").sort();
  for (const file of diskAssets) {
    assert.ok(
      swText.includes(`"${file}"`),
      `Expected sw.js shellFiles to include "${file}"`
    );
  }
});

test("v2.0: transfers & credit-card repayments sync both accounts without polluting monthly totals", async () => {
  const { store } = await loadModules();
  const state = store.createDefaultState(new Date("2026-12-06T10:00:00"));
  const beforeSummary = store.computeMonthlySummary(state, "2026-12");
  const bankBefore = state.accounts.find((a) => a.id === "acc-bank").balance;
  const creditBefore = state.accounts.find((a) => a.id === "acc-credit").balance;

  const parsed = store.parseQuickEntry("还款 3000 招商储蓄卡->招行信用卡", {
    accounts: state.accounts,
    rules: state.rules,
    today: "2026-12-06",
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.tx.type, "transfer");
  assert.equal(parsed.tx.accountId, "acc-bank");
  assert.equal(parsed.tx.toAccountId, "acc-credit");
  assert.equal(parsed.tx.amount, 3000);

  state.transactions.push(parsed.tx);
  store.applyAccountDelta(state.accounts, parsed.tx, 1);

  assert.equal(state.accounts.find((a) => a.id === "acc-bank").balance, bankBefore - 3000);
  assert.equal(state.accounts.find((a) => a.id === "acc-credit").balance, creditBefore + 3000);

  const afterSummary = store.computeMonthlySummary(state, "2026-12");
  assert.equal(afterSummary.income, beforeSummary.income);
  assert.equal(afterSummary.expense, beforeSummary.expense);
  assert.equal(afterSummary.transferCount, 1);
});

test("v2.0: category sub-budgets, daily heatmap no-spend days, and smart monthly insights", async () => {
  const { store } = await loadModules();
  const state = store.createDefaultState(new Date("2026-12-06T10:00:00"));

  const catBudgets = store.computeCategoryBudgets(state, "2026-12");
  assert.equal(catBudgets.length, 3);
  assert.ok(catBudgets.some((c) => c.category === "餐饮" && c.limit === 1500));

  const heatmap = store.computeDailyHeatmap(state, "2026-12", "2026-12-06");
  assert.equal(heatmap.daysInMonth, 31);
  assert.equal(heatmap.days.length, 31);
  assert.ok(heatmap.noSpendDays >= 0 && heatmap.noSpendDays <= 6);

  const insights = store.computeMonthlyInsights(state, "2026-12", "2026-12-06");
  assert.ok(typeof insights.momDeltaPct === "number");
  assert.ok(insights.projectedExpense >= 3920);
  assert.equal(insights.largestExpense.amount, 2600);
});

test("v2.0: subscription one-click post advances nextDate and savings goals track contributions", async () => {
  const { store } = await loadModules();
  const state = store.createDefaultState(new Date("2026-12-06T10:00:00"));
  const sub = state.subscriptions[0];
  const oldNext = sub.nextDate;
  const txBefore = state.transactions.length;

  const postRes = store.postSubscription(state, sub.id, "2026-12-06");
  assert.equal(postRes.ok, true);
  assert.equal(state.transactions.length, txBefore + 1);
  assert.notEqual(sub.nextDate, oldNext);
  assert.equal(store.advanceSubscriptionDate("2026-01-31", "monthly"), "2026-02-28");

  const goalsBefore = store.computeGoalsSummary(state.goals, "2026-12-06");
  assert.equal(goalsBefore.length, 2);
  assert.equal(goalsBefore[0].pct, 64);

  const dep = store.contributeToGoal(state, "goal-1", 3000);
  assert.equal(dep.ok, true);
  assert.equal(dep.goal.current, 35000);
});

test("Security: CSV export neutralizes formula injection while preserving numeric amount", async () => {
  const { store } = await loadModules();
  const accounts = [{ id: "acc-1", name: "@evilBank", type: "bank", balance: 100 }];
  const txs = [
    { id: "t1", date: "2026-12-06", type: "expense", amount: 12.5, category: "+cmd", accountId: "acc-1", note: "=SUM(A1:A10)", tags: ["-1+1"] },
    { id: "t2", date: "2026-12-05", type: "income", amount: 99, category: "工资", accountId: "acc-1", note: "\tcmd", tags: ["\rtest"] },
  ];
  const csvOut = store.exportLedgerCsv(txs, accounts).replace(/^\uFEFF/, "");
  const lines = csvOut.split("\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes("'=SUM(A1:A10)"), "Expected = formula to be prefixed with single quote");
  assert.ok(lines[1].includes("'+cmd"), "Expected + formula to be prefixed with single quote");
  assert.ok(lines[1].includes("'@evilBank"), "Expected @ formula to be prefixed with single quote");
  assert.ok(lines[1].includes("'-1+1"), "Expected - formula to be prefixed with single quote");
  assert.ok(lines[1].includes(",12.50,"), "Expected pure numeric amount to stay unprefixed");
  assert.ok(lines[2].includes("'\tcmd"), "Expected tab-prefixed cell to be neutralized");
});

test("Security: validateBackupPayload rejects oversized/corrupted/invalid backups and sanitizes colors & account refs", async () => {
  const { store, charts } = await loadModules();

  // Oversized rejection
  const huge = store.validateBackupPayload("{}", { maxBytes: 10, byteLength: 5 * 1024 * 1024 + 1 });
  assert.equal(huge.ok, false);
  assert.match(huge.error, /大小限制/);

  // Invalid JSON
  const badJson = store.validateBackupPayload("{broken json");
  assert.equal(badJson.ok, false);

  // Invalid schema (unrelated object)
  const unrelated = store.validateBackupPayload({ hello: "world" });
  assert.equal(unrelated.ok, false);

  // Unsupported version
  const badVersion = store.validateBackupPayload({ version: 99, accounts: [], transactions: [] });
  assert.equal(badVersion.ok, false);
  assert.match(badVersion.error, /不支持的备份版本/);

  // Corrupted accounts
  const badAcc = store.validateBackupPayload({
    version: 2,
    accounts: [{ id: "", name: "", balance: "NaN" }],
    transactions: [],
  });
  assert.equal(badAcc.ok, false);

  // Malicious color, invalid tx type, dangling account reference, and 1 corrupted tx record
  const maliciousPayload = {
    version: 2,
    accounts: [{ id: "acc-main", name: "主卡", type: "invalid-type", balance: 1000 }],
    transactions: [
      { id: "tx-1", date: "2026-12-06", type: 'expense" onclick="alert(1)', amount: 42, category: "餐饮", accountId: "non-existent", note: "测试" },
      { id: "tx-bad", date: "not-a-date", type: "expense", amount: -10, category: "餐饮", accountId: "acc-main", note: "bad" },
    ],
    goals: [
      { id: "g-1", name: "目标", target: 1000, current: 100, color: 'red; background-image: url(javascript:alert(1))' },
    ],
  };
  const valid = store.validateBackupPayload(maliciousPayload);
  assert.equal(valid.ok, true);
  assert.equal(valid.summary.droppedRecords, 1);
  assert.equal(valid.state.accounts[0].type, "bank");
  assert.equal(valid.state.transactions.length, 1);
  assert.equal(valid.state.transactions[0].type, "expense");
  assert.equal(valid.state.transactions[0].accountId, "acc-main");
  assert.equal(valid.state.goals[0].color, "#2f6f52");

  // SVG chart color sanitization
  const svg = charts.buildDonutSvg(
    [{ category: "<script>", amount: 100, pct: 100, color: 'red" onload="alert(1)' }],
    100
  );
  assert.ok(!svg.includes("onload="));
  assert.ok(svg.includes('stroke="#889199"'));
  assert.ok(!svg.includes("<script>"));
});

test("Security: encryptBackup enforces passphrase >= 8, decryptBackup stays backward-compatible and bounds PBKDF2 iterations", async () => {
  const { store } = await loadModules();
  const state = store.createDefaultState(new Date("2026-12-06T10:00:00"));

  // New encryption requires >= 8 chars
  await assert.rejects(() => store.encryptBackup(state, "1234567"), /至少 8 位/);

  // Legacy 4-char passphrase encrypted payload can still be decrypted
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("1234"),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(state))
  );
  const legacyPayload = {
    app: "clear-ledger",
    version: 1,
    encrypted: true,
    kdf: "PBKDF2-SHA256",
    iterations: 100000,
    cipher: "AES-256-GCM",
    salt: Buffer.from(salt).toString("base64"),
    iv: Buffer.from(iv).toString("base64"),
    ciphertext: Buffer.from(new Uint8Array(cipherBuf)).toString("base64"),
  };
  const restored = await store.decryptBackup(legacyPayload, "1234");
  assert.equal(restored.accounts.length, state.accounts.length);

  // Iterations bounds checks (<100000 and >600000 rejected)
  await assert.rejects(
    () => store.decryptBackup({ ...legacyPayload, iterations: 1000 }, "1234"),
    /迭代次数/
  );
  await assert.rejects(
    () => store.decryptBackup({ ...legacyPayload, iterations: 1000000 }, "1234"),
    /迭代次数/
  );

  // Invalid salt / iv length rejected
  await assert.rejects(
    () => store.decryptBackup({ ...legacyPayload, salt: Buffer.from(new Uint8Array(8)).toString("base64") }, "1234"),
    /salt|iv/
  );
  await assert.rejects(
    () => store.decryptBackup({ ...legacyPayload, iv: Buffer.from(new Uint8Array(4)).toString("base64") }, "1234"),
    /salt|iv/
  );
});

test("Reliability: saveState detects cross-tab _rev conflict and reports QuotaExceededError", async () => {
  const { store } = await loadModules();
  const prevStorage = globalThis.localStorage;
  const mem = new Map();
  let failQuota = false;

  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      if (failQuota) {
        const err = new Error("Storage quota exceeded");
        err.name = "QuotaExceededError";
        throw err;
      }
      mem.set(k, String(v));
    },
    removeItem: (k) => mem.delete(k),
  };

  try {
    const tabA = store.createDefaultState(new Date("2026-12-06T10:00:00"));
    const r1 = store.saveState(tabA);
    assert.equal(r1.ok, true);
    assert.equal(r1.rev, 1);
    assert.equal(tabA._rev, 1);

    // Tab B loads rev 1 and saves rev 2
    const tabB = store.loadState();
    assert.equal(tabB._rev, 1);
    tabB.monthlyBudget = 7777;
    const r2 = store.saveState(tabB);
    assert.equal(r2.ok, true);
    assert.equal(r2.rev, 2);

    // Tab A still has rev 1 -> saveState detects conflict
    tabA.monthlyBudget = 5555;
    const conflictRes = store.saveState(tabA);
    assert.equal(conflictRes.ok, false);
    assert.equal(conflictRes.conflict, true);

    // Force save resolves when explicitly requested
    const forced = store.saveState(tabA, { force: true });
    assert.equal(forced.ok, true);
    assert.equal(forced.rev, 3);

    // QuotaExceededError is returned cleanly instead of failing silently
    failQuota = true;
    const quotaRes = store.saveState(tabA);
    assert.equal(quotaRes.ok, false);
    assert.equal(quotaRes.conflict, false);
    assert.match(quotaRes.error, /存储空间已满/);
  } finally {
    globalThis.localStorage = prevStorage;
  }
});

test("PWA: sw.js waits for explicit SKIP_WAITING message instead of auto-skipping on install", () => {
  const swText = fs.readFileSync(path.join(webDir, "sw.js"), "utf8");
  const installMatch = swText.match(/addEventListener\("install"[\s\S]*?\n\}\);/);
  assert.ok(installMatch, "Expected install handler in sw.js");
  assert.ok(!installMatch[0].includes("skipWaiting"), "install handler must not auto-call skipWaiting()");
  assert.ok(swText.includes("SKIP_WAITING"), "sw.js must listen for SKIP_WAITING message");
});

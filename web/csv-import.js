/* 素账 · ClearLedger — WeChat / Alipay / Generic CSV Bill Parser & Deduplicator */

import { applyCategorizationRules, computeTxFingerprint, uid } from "./store.js";

/**
 * RFC-4180 compliant CSV parser handling UTF-8 BOM, CRLF, quoted fields, and escaped quotes.
 */
export function parseCsvRows(text) {
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ""));
}

function normalizeDate(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}

function parseAmount(raw) {
  const cleaned = String(raw || "").replace(/[¥￥,\s]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.abs(Math.round(n * 100) / 100) : NaN;
}

function matchAccountId(hint, accounts, fallbackId) {
  if (!hint || !accounts || accounts.length === 0) return fallbackId;
  const h = String(hint).toLowerCase();
  const exact = accounts.find((a) => h.includes(a.name.toLowerCase()) || a.name.toLowerCase().includes(h));
  if (exact) return exact.id;
  if (h.includes("信用卡") || h.includes("花呗")) {
    const credit = accounts.find((a) => a.type === "credit");
    if (credit) return credit.id;
  }
  if (h.includes("零钱") || h.includes("余额") || h.includes("现金")) {
    const cash = accounts.find((a) => a.type === "cash");
    if (cash) return cash.id;
  }
  if (h.includes("储蓄") || h.includes("银行") || h.includes("招行") || h.includes("招商")) {
    const bank = accounts.find((a) => a.type === "bank");
    if (bank) return bank.id;
  }
  return fallbackId;
}

function detectHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cols = rows[i].map((c) => c.trim());
    const joined = cols.join("|");
    // WeChat Pay CSV
    if (cols.includes("交易时间") && (cols.includes("金额(元)") || joined.includes("支付方式"))) {
      return { format: "wechat", formatLabel: "微信支付账单", headerIndex: i, cols };
    }
    // Alipay CSV
    if ((cols.includes("交易时间") || cols.includes("交易创建时间")) && (cols.includes("收/支") || cols.includes("交易分类")) && (cols.includes("金额") || cols.includes("金额（元）"))) {
      return { format: "alipay", formatLabel: "支付宝账单", headerIndex: i, cols };
    }
    // Generic CSV
    const lower = cols.map((c) => c.toLowerCase());
    const hasDate = lower.some((c) => c === "date" || c === "日期" || c === "交易日期" || c === "时间");
    const hasAmount = lower.some((c) => c === "amount" || c === "金额" || c === "金额(元)");
    if (hasDate && hasAmount) {
      return { format: "generic", formatLabel: "通用 CSV 账单", headerIndex: i, cols };
    }
  }
  return null;
}

function findCol(cols, names) {
  const lower = cols.map((c) => c.toLowerCase());
  for (const name of names) {
    const idx = lower.indexOf(name.toLowerCase());
    if (idx !== -1) return idx;
  }
  return -1;
}

export function parseStatementCsv(csvText, { accounts = [], rules = [], existingTransactions = [] } = {}) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { ok: false, error: "CSV 内容为空或行数不足" };
  }

  const detected = detectHeader(rows);
  if (!detected) {
    return { ok: false, error: "未能识别表头，请确认是微信、支付宝或包含「日期/金额」列的通用 CSV" };
  }

  const { format, formatLabel, headerIndex, cols } = detected;
  const fallbackAccountId = accounts[0]?.id || "acc-bank";

  const existingSet = new Set(
    existingTransactions.map((t) => t.fingerprint || computeTxFingerprint(t))
  );
  const seenInBatch = new Set();

  const candidates = [];
  const duplicates = [];
  let skipped = 0;

  const idxDate = findCol(cols, ["交易时间", "交易创建时间", "日期", "交易日期", "date", "时间"]);
  const idxAmount = findCol(cols, ["金额(元)", "金额（元）", "金额", "amount"]);
  const idxDir = findCol(cols, ["收/支", "收支", "类型", "type"]);
  const idxCounterparty = findCol(cols, ["交易对方", "商户", "商家"]);
  const idxProduct = findCol(cols, ["商品", "商品说明", "备注", "说明", "note", "description"]);
  const idxCategory = findCol(cols, ["交易分类", "交易类型", "分类", "category"]);
  const idxAccount = findCol(cols, ["支付方式", "收/付款方式", "账户", "account"]);
  const idxStatus = findCol(cols, ["当前状态", "交易状态", "状态", "status"]);

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 2) continue;

    const date = normalizeDate(r[idxDate]);
    if (!date) {
      skipped++;
      continue;
    }

    const status = idxStatus >= 0 ? String(r[idxStatus] || "") : "";
    if (/交易关闭|已取消|失败/.test(status)) {
      skipped++;
      continue;
    }

    const rawAmtStr = r[idxAmount] || "";
    const amount = parseAmount(rawAmtStr);
    if (!Number.isFinite(amount) || amount <= 0) {
      skipped++;
      continue;
    }

    const dirRaw = idxDir >= 0 ? String(r[idxDir] || "").trim() : "";
    let type = "expense";
    if (format === "wechat" || format === "alipay") {
      if (dirRaw === "收入") type = "income";
      else if (dirRaw === "支出") type = "expense";
      else {
        // 不计收支 / 中性交易 / '/'
        skipped++;
        continue;
      }
    } else {
      if (/收入|income|\+/i.test(dirRaw) || rawAmtStr.trim().startsWith("+")) type = "income";
      else if (/支出|expense|-/i.test(dirRaw) || rawAmtStr.trim().startsWith("-")) type = "expense";
    }

    const counterparty = idxCounterparty >= 0 ? String(r[idxCounterparty] || "").replace(/^\/$/, "").trim() : "";
    const product = idxProduct >= 0 ? String(r[idxProduct] || "").replace(/^\/$/, "").trim() : "";
    const rawCat = idxCategory >= 0 ? String(r[idxCategory] || "").replace(/^\/$/, "").trim() : "";
    const accountHint = idxAccount >= 0 ? String(r[idxAccount] || "").trim() : "";

    let note = [counterparty, product].filter(Boolean).join(" · ");
    if (!note) note = rawCat || (type === "income" ? "导入收入" : "导入支出");
    if (note.length > 60) note = note.slice(0, 60);

    // Categorize via rule engine first, then fallback to source category mapping
    const ruleHit = applyCategorizationRules(`${note} ${rawCat}`, rules, type);
    let category = ruleHit?.category || null;

    if (!category && rawCat) {
      if (/餐饮|美食/.test(rawCat)) category = "餐饮";
      else if (/交通|出行/.test(rawCat)) category = "交通";
      else if (/日用|百货|服饰|购物|数码/.test(rawCat)) category = "购物";
      else if (/住房|水电|通讯|生活/.test(rawCat)) category = "居家";
      else if (/医疗|健康/.test(rawCat)) category = "医疗";
      else if (/文教|教育|书籍/.test(rawCat)) category = "教育";
      else if (/娱乐|休闲|电影/.test(rawCat)) category = "娱乐";
      else if (format === "generic") category = rawCat;
    }
    if (!category) category = type === "income" ? "其他收入" : "其他";

    const accountId = matchAccountId(accountHint, accounts, fallbackAccountId);

    const tx = {
      id: uid("csv"),
      date,
      type,
      amount,
      category,
      accountId,
      note,
      tags: [format === "wechat" ? "微信导入" : format === "alipay" ? "支付宝导入" : "CSV导入"],
      source: "csv",
    };
    tx.fingerprint = computeTxFingerprint(tx);

    if (existingSet.has(tx.fingerprint) || seenInBatch.has(tx.fingerprint)) {
      duplicates.push(tx);
    } else {
      seenInBatch.add(tx.fingerprint);
      candidates.push(tx);
    }
  }

  return {
    ok: true,
    format,
    formatLabel,
    totalRows: candidates.length + duplicates.length + skipped,
    candidates,
    duplicates,
    skipped,
  };
}

export const SAMPLE_WECHAT_CSV = `\uFEFF微信支付账单明细
微信昵称：[素账体验]
起始时间：[2026-12-01 00:00:00] 终止时间：[2026-12-06 23:59:59]
----------------------微信支付账单明细列表--------------------
交易时间,交易类型,交易对方,商品,收/支,金额(元),支付方式,当前状态,交易单号,商户单号,备注
2026-12-05 08:42:10,商户消费,瑞幸咖啡,生椰拿铁,支出,¥18.50,零钱,支付成功,10001,20001,/
2026-12-05 12:15:30,商户消费,盒马鲜生,有机蔬菜与水果,支出,¥96.80,招商银行信用卡,支付成功,10002,20002,/
2026-12-05 18:50:12,商户消费,高德打车,快车行程,支出,¥34.20,招商银行储蓄卡,支付成功,10003,20003,/
2026-12-06 09:30:00,转账,公司财务,项目绩效奖金,收入,¥2500.00,招商银行储蓄卡,已存入零钱,10004,20004,/
2026-12-06 10:00:00,零钱提现,零钱提现,/,不计收支,¥500.00,零钱,提现成功,10005,20005,/
`;

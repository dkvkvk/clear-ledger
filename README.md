<p align="center"><img src="web/icon.svg" width="76" alt="素账 · ClearLedger 图标"></p>
<h1 align="center">素账 · ClearLedger</h1>
<p align="center"><strong>零依赖、离线优先、本地加密的个人记账、预算与净资产 PWA 看板。</strong></p>
<p align="center">
  <a href="https://dkvkvk.github.io/clear-ledger/"><strong>立即在线体验 ↗</strong></a>
  · <a href="#界面预览">界面预览</a>
  · <a href="#核心特性">核心特性</a>
  · <a href="#快捷键">快捷键</a>
  · <a href="#本地运行与测试">本地运行</a>
</p>

无需注册账号、不依赖自建服务器，全部财务数据仅存于本机浏览器；支持安装为桌面 / 移动端离线 PWA，断网亦可完整记账与查表。

![素账总览与闪电记账（暖纸浅色模式）](docs/screenshots/overview-light.png)

## 界面预览

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/analytics-light.png" alt="图表、每日消费热力日历与攒钱目标罐"><br>
      <sub><b>图表分析与攒钱目标</b> · SVG 环形图、6 个月趋势、热力日历与目标罐</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/import-vault.png" alt="微信支付宝 CSV 导入、分类规则与加密备份"><br>
      <sub><b>本地 CSV 导入与加密金库</b> · 微信/支付宝去重预览与 AES-256-GCM 备份</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/screenshots/overview-dark.png" alt="深色青苔主题总览"><br>
      <sub><b>深色青苔（Dark Moss）主题</b> · 支持暖纸 / 青苔双纸感与浅色 / 深色 / 跟随系统切换</sub>
    </td>
  </tr>
</table>

## 核心特性

| 模块 | 功能说明 |
| :--- | :--- |
| **总览与闪电记账** | 自然语言一行速记：自动识别金额、`+收入`、`#标签`、账户名，以及 `招商卡->信用卡` 账户转账与信用卡还款；配合 `Ctrl+K` 全局命令面板与月度预算进度条。 |
| **预算与分类限额** | 支持月度总预算（≥80% 预警、>100% 超支）与细分**分类子预算**，实时跟踪餐饮、购物、娱乐等单项消费进度。 |
| **消费洞察与 SVG 图表** | 纯原生 SVG 绘制分类占比环形图、近 6 个月收支与净资产趋势图，无任何第三方图表库；自动计算环比上月支出、零消费自律天数、预计月底支出与最大单笔消费。 |
| **消费热力日历与攒钱目标** | 按日呈现月度消费热力日历，点击任意日期可快速定位当日账单；内置**攒钱目标罐**，自动核算完成度与建议月存额。 |
| **固定订阅与多账户净资产** | 统计固定订阅的月均 / 年化成本并支持一键入账与续费倒计时；统一管理储蓄卡、信用卡负债、投资账户与现金零钱，一键导出月度 / 年度 Markdown 报告与 UTF-8 CSV。 |
| **微信 / 支付宝 CSV 本地导入** | 纯浏览器解析微信支付、支付宝及通用 UTF-8/BOM CSV 账单，内置可自定义关键词的**自动分类规则引擎**，导入前自动去重并预览明细。 |
| **隐私护盾与加密备份** | 按 `P` 一键开启隐私护盾模糊全部金额；支持明文 JSON 与原生 Web Crypto API **PBKDF2-SHA256 + AES-256-GCM** 口令加密备份导出/恢复。 |
| **工程稳健与离线 PWA** | 内置 `manifest.webmanifest` 与 Service Worker（无打断安全更新提示），具备多标签页 `_rev` 并发冲突检测与严格导入校验。 |

## 快捷键

| 快捷键 | 说明 |
| :--- | :--- |
| `Ctrl+K` / `⌘K` | 打开命令与闪电记账面板 |
| `1` / `2` / `3` | 切换「总览与记账 / 图表与订阅 / 导入与备份」 |
| `N` | 快速聚焦闪电记一笔输入框 |
| `[` / `]` | 切换上个月 / 下个月账单 |
| `P` | 开启或关闭隐私护盾（一键隐藏金额） |
| `?` | 打开键盘快捷键说明 |

## 本地运行与测试

需要 Node.js 20+（零 `npm install` 依赖）。

```bash
# 语法检查
npm run check

# 运行单元测试与安全回归测试
npm test

# 本地静态预览（任选其一）
npx serve web
# 或
python -m http.server 8080 -d web
```

仓库已配置 `.github/workflows/pages.yml` 与 `.github/workflows/ci.yml`，推送至 `main` 分支后自动执行语法校验、回归测试并部署至 GitHub Pages。

---

<sub>属于 <b>素笺工坊 · Folio Suite</b> 离线优先工具系列 · 同系列：<a href="https://github.com/dkvkvk/verba-folio">素笺研习 Verba Folio</a> · <a href="https://github.com/dkvkvk/paper-folio">研笺 PaperFolio</a> · <a href="https://github.com/dkvkvk/quiet-desk">静案 QuietDesk</a> · <a href="https://github.com/dkvkvk/prompt-forge">码坊 PromptForge</a></sub>

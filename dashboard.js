import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.4/+esm";
import { CONFIG, loadSnapshot, makeDisplay, assessPrizeBalances, assessSettlementProgress, formatAmount } from "./dashboard-core.mjs?v=20261210-safe-claim";
import { HISTORY_CACHE_KEY, BUYBACK_CATEGORIES, loadBuybackHistory, serializeHistoryCache } from "./buyback-history.mjs?v=20261210-buyback-breakdown-v1";
import { checkSafeContext, prepareMarketingClaim, submitMarketingClaim } from "./marketing-claim.mjs?v=20261210-safe-claim";

const refreshButton = document.getElementById("refresh");
const historyRecalculate = document.getElementById("history-recalculate");
const status = document.getElementById("status");
const notice = document.getElementById("notice");
const blockNode = document.getElementById("block");
const blockTime = document.getElementById("block-time");
const updated = document.getElementById("updated");
const solvency = document.getElementById("solvency");
const historyStatus = document.getElementById("history-status");
const marketingTotalNode = document.getElementById("marketing-total");
const marketingHistoryStatus = document.getElementById("marketing-history-status");
const marketingWalletAddress = document.getElementById("marketing-wallet-address");
const settlementContext = document.getElementById("settlement-context");
const connectWalletButton = document.getElementById("connect-wallet");
const claimMarketingButton = document.getElementById("claim-marketing");
const walletStatus = document.getElementById("wallet-status");
const claimStatus = document.getElementById("claim-status");
const openSafe = document.getElementById("open-safe");
const nodes = [...document.querySelectorAll("[data-value]")];
const historyNodes = [...document.querySelectorAll("[data-history]")];
const historyDetailNodes = [...document.querySelectorAll("[data-history-detail], [data-history-count], #burn-history-tokens")];
const historyChecks = ["burn", "tax"].map((key) => document.getElementById(`${key}-history-check`));
const dateFormat = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});

const rpc = new ethers.FetchRequest(CONFIG.readRpc);
rpc.timeout = 20000;
const provider = new ethers.JsonRpcProvider(rpc, undefined, { batchMaxCount: 1, cacheTimeout: -1 });
let busy = false;
let hasSnapshot = false;
let historyBusy = false;
let hasHistory = false;
let hasMarketingHistory = false;
let historyRaw = null;
let latestSnapshotBlock = null;
let latestSnapshot = null;
let safeSdk = null;
let safeInfo = null;
let ordinaryWallet = null;
let walletSyncVersion = 0;
let claimBusy = false;
let proposalLocked = false;
try { historyRaw = localStorage.getItem(HISTORY_CACHE_KEY); } catch {}

for (const link of document.querySelectorAll("[data-link]")) {
  link.href = `https://bscscan.com/address/${CONFIG[link.dataset.link]}`;
}

function setStatus(text, kind) {
  status.textContent = text;
  status.className = `status ${kind}`;
}

function updateWalletStatus() {
  claimMarketingButton.disabled = true;
  connectWalletButton.textContent = safeSdk && safeInfo
    ? "已连接 Safe"
    : ordinaryWallet
      ? `${ordinaryWallet.address.slice(0, 6)}...${ordinaryWallet.address.slice(-4)}`
      : "连接钱包";
  const marketing = latestSnapshot?.marketingWallet?.address;
  if (marketing) openSafe.href = `https://app.safe.global/home?safe=${encodeURIComponent(`bnb:${marketing}`)}`;
  if (safeSdk && safeInfo) {
    if (!marketing) {
      walletStatus.textContent = "已连接 Safe，正在等待链上营销地址；未核实前不能发起提案。";
      return;
    }
    try {
      checkSafeContext(ethers, safeInfo, marketing);
      walletStatus.textContent = `已连接营销 Safe：${safeInfo.safeAddress}。提案需要 Safe 持有人审批和执行。`;
      claimMarketingButton.disabled = claimBusy || proposalLocked;
    } catch (error) {
      walletStatus.textContent = error.message;
    }
    return;
  }
  if (ordinaryWallet) {
    const chain = ordinaryWallet.chainId === "0x38" ? "BSC 主网" : "非 BSC 主网";
    walletStatus.textContent = `已连接个人钱包：${ordinaryWallet.address}（${chain}）。签名人直接调用会被拒绝，请在 Safe 多签内打开看板。`;
  } else {
    walletStatus.textContent = "尚未连接钱包。在 Safe 多签内打开看板可发起领取提案。";
  }
}

async function syncWallet(accounts) {
  const version = ++walletSyncVersion;
  try {
    const provider = window.ethereum;
    if (!provider?.request) return;
    const currentAccounts = accounts ?? await provider.request({ method: "eth_accounts" });
    const chainId = await provider.request({ method: "eth_chainId" });
    if (version !== walletSyncVersion || safeSdk) return;
    ordinaryWallet = Array.isArray(currentAccounts) && ethers.isAddress(currentAccounts[0])
      ? { address: ethers.getAddress(currentAccounts[0]), chainId }
      : null;
    updateWalletStatus();
  } catch {
    if (version !== walletSyncVersion || safeSdk) return;
    ordinaryWallet = null;
    updateWalletStatus();
    walletStatus.textContent = "无法读取钱包状态，请检查钱包后重试。";
  }
}

async function connectWallet() {
  if (safeSdk && safeInfo) {
    updateWalletStatus();
    return;
  }
  if (!window.ethereum?.request) {
    walletStatus.textContent = "未检测到浏览器钱包，请使用安装钱包扩展的浏览器或钱包内置浏览器。";
    return;
  }
  connectWalletButton.disabled = true;
  walletStatus.textContent = "请在钱包中确认连接。";
  try {
    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    if (!Array.isArray(accounts) || !ethers.isAddress(accounts[0])) throw new Error("未获取到钱包地址。");
    await syncWallet(accounts);
  } catch (error) {
    walletStatus.textContent = error?.code === 4001 ? "已取消连接钱包。"
      : error?.code === -32002 ? "钱包已有待处理的连接请求，请打开钱包确认。"
      : "钱包连接失败，请检查钱包后重试。";
  } finally {
    connectWalletButton.disabled = false;
  }
}

async function detectSafeApp() {
  if (window.self === window.top) return;
  try {
    const { default: SafeAppsSDK } = await import("https://cdn.jsdelivr.net/npm/@safe-global/safe-apps-sdk@9.1.0/+esm");
    const sdk = new SafeAppsSDK({ allowedDomains: [/^https:\/\/app\.safe\.global$/] });
    const info = await Promise.race([
      sdk.safe.getInfo(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Safe 连接超时")), 5000))
    ]);
    if (!info || !ethers.isAddress(info.safeAddress)) throw new Error("无效 Safe 地址");
    safeSdk = sdk;
    safeInfo = info;
    ordinaryWallet = null;
    connectWalletButton.textContent = "已连接 Safe";
    updateWalletStatus();
  } catch {
    walletStatus.textContent = "未能连接 Safe。请确认通过 Safe 官方网站的自定义应用打开看板。";
  }
}

async function claimMarketing() {
  if (!safeSdk || claimBusy || proposalLocked) return;
  claimBusy = true;
  updateWalletStatus();
  claimStatus.textContent = "正在核对 Safe、链上营销地址和领取条件，不会自动发送交易。";
  let confirmed = false;
  try {
    const info = await safeSdk.safe.getInfo();
    const prepared = await prepareMarketingClaim(ethers, provider, CONFIG, info);
    const text = `发起营销领取多签提案？\n\nSafe：${prepared.marketingWallet}\n奖励合约：${prepared.transaction.to}\n当前待领取：${ethers.formatEther(prepared.amount)} BNB\n\n实际领取金额以执行时为准，资金只进入营销 Safe。请先确认 Safe 队列没有重复提案。`;
    if (!window.confirm(text)) {
      claimStatus.textContent = "已取消，未提交提案。";
      return;
    }
    confirmed = true;
    proposalLocked = true;
    claimStatus.textContent = "正在向 Safe 请求创建提案，请在 Safe 中核对并确认。";
    const result = await submitMarketingClaim(ethers, provider, CONFIG, safeSdk);
    claimStatus.textContent = `Safe 已返回提案编号 ${result.safeTxHash}。这不代表资金已到账；请在 Safe 队列完成审批和执行，并核对链上交易结果。`;
    void refresh();
  } catch (error) {
    const known = [
      "无法核实多签地址，请在 Safe 中重新打开看板。",
      "请在 Safe 中切换至 BSC 主网。",
      "当前 Safe 不是链上配置的营销地址，不能发起领取。",
      "只读节点不是 BSC 主网，已停止操作。",
      "无法读取最新区块，已停止操作。",
      "金库与奖励合约不匹配，已停止操作。",
      "当前没有可领取的营销资金。",
      "领取预检失败，未提交多签提案，请核对链上状态。",
      "预检期间区块发生变化，请重试。"
    ];
    claimStatus.textContent = confirmed
      ? "提案提交状态未确认或已取消。请先核对 Safe 队列，避免重复提案；确认后刷新页面再操作。"
      : (known.includes(error?.message) ? error.message : "领取预检失败，未提交提案。请检查网络和 Safe 状态。");
  } finally {
    claimBusy = false;
    updateWalletStatus();
  }
}

function renderBuybackBreakdown(history) {
  const values = { ...history.totals, burnFunded: history.burnFunded,
    burnPending: history.burnPending, taxPending: history.taxPending };
  for (const node of historyDetailNodes) {
    if (node.dataset.historyCount) {
      node.textContent = values[node.dataset.historyCount].toLocaleString("en-US");
    } else if (node.dataset.historyDetail) {
      const amount = values[node.dataset.historyDetail];
      node.textContent = amount === null ? "读取失败" : formatAmount(ethers, amount, 18, "BNB");
      node.title = amount === null ? "" : `${ethers.formatEther(amount)} BNB`;
    } else {
      const decimals = latestSnapshot?.tokenDecimals;
      node.textContent = decimals == null ? "代币精度未读取" :
        formatAmount(ethers, values.burnTokens, decimals, latestSnapshot.tokenSymbol);
    }
  }
  for (const [index, balanced] of [history.burnBalanced, history.taxBalanced].entries()) {
    const node = historyChecks[index];
    node.classList.toggle("warning", balanced !== true);
    node.textContent = balanced === true ? "同区块对账一致：累计入池 = 已花费 + 池内剩余（精确到 wei）。"
      : balanced === false ? "同区块对账不一致，请重新统计并核对链上日志。"
      : "同区块余额读取失败，暂不能核对入池和支出。";
  }
}

async function refreshHistory(snapshotBlock) {
  if (historyBusy) return;
  historyBusy = true;
  historyRecalculate.disabled = true;
  historyStatus.classList.remove("warning");
  historyStatus.textContent = "正在校验并扫描回购及营销历史；首次打开可能需要一些时间。";
  marketingHistoryStatus.classList.remove("warning");
  marketingHistoryStatus.textContent = "正在统计营销历史；首次打开可能需要一些时间。";
  try {
    const history = await loadBuybackHistory(ethers, provider, CONFIG, snapshotBlock, historyRaw, (progress) => {
      const percent = Math.floor((progress.current - progress.from + 1) * 100 / (progress.target - progress.from + 1));
      historyStatus.textContent = `正在扫描回购历史：${Math.min(percent, 100)}%。`;
    });
    const totals = { ...history.totals };
    totals.total = BUYBACK_CATEGORIES.reduce((sum, key) => sum + history.totals[key], 0n);
    for (const node of historyNodes) {
      node.textContent = formatAmount(ethers, totals[node.dataset.history], 18, "BNB");
    }
    renderBuybackBreakdown(history);
    historyStatus.textContent = `统计截至区块 ${history.blockNumber.toLocaleString("en-US")}；${history.usedCache ? "已核对缓存区块并增量更新" : "已扫描合约创建以来的事件"}。`;
    if (history.marketingTotal === null) {
      marketingHistoryStatus.classList.add("warning");
      marketingHistoryStatus.textContent = hasMarketingHistory
        ? "营销累计更新失败，保留上次统计；请检查节点并刷新。"
        : "营销累计读取失败，未显示不完整合计；请检查节点并刷新。";
    } else {
      marketingTotalNode.textContent = formatAmount(ethers, history.marketingTotal, 18, "BNB");
      marketingHistoryStatus.textContent = `累计截至区块 ${history.blockNumber.toLocaleString("en-US")}，等于该区块待领取加历史已领取；比当前余额落后至少 20 块。`;
      hasMarketingHistory = true;
    }
    historyRaw = serializeHistoryCache(history, CONFIG);
    try { localStorage.setItem(HISTORY_CACHE_KEY, historyRaw); } catch {}
    hasHistory = true;
  } catch {
    historyStatus.classList.add("warning");
    historyStatus.textContent = hasHistory
      ? "回购历史更新失败，保留上次统计；请检查节点并刷新。"
      : "回购历史统计失败，未显示不完整合计；请检查节点并刷新。";
    marketingHistoryStatus.classList.add("warning");
    marketingHistoryStatus.textContent = hasMarketingHistory
      ? "营销累计更新失败，保留上次统计；请检查节点并刷新。"
      : "营销历史统计失败，未显示不完整合计；请检查节点并刷新。";
  } finally {
    historyBusy = false;
    historyRecalculate.disabled = latestSnapshotBlock === null;
  }
}

async function refresh() {
  if (busy) return;
  busy = true;
  refreshButton.disabled = true;
  setStatus("正在读取链上数据", "loading");
  try {
    const snapshot = await loadSnapshot(ethers, provider);
    latestSnapshot = snapshot;
    const { display, failures } = makeDisplay(ethers, snapshot);
    const assessment = assessPrizeBalances(snapshot);
    for (const node of nodes) {
      const value = display[node.dataset.value] || { text: "读取失败", failed: true };
      node.textContent = value.text;
      node.classList.toggle("failed", value.failed);
    }
    blockNode.textContent = snapshot.block.number.toLocaleString("en-US");
    blockTime.textContent = `${dateFormat.format(new Date(snapshot.block.timestamp * 1000))}（北京时间）`;
    updated.textContent = dateFormat.format(new Date());
    solvency.textContent = assessment.message;
    solvency.classList.toggle("warning", assessment.state === "warning");
    const settlement = assessSettlementProgress(snapshot);
    settlementContext.textContent = settlement.message;
    settlementContext.classList.toggle("warning", settlement.state !== "caught-up");
    const walletAddress = snapshot.marketingWallet?.address;
    marketingWalletAddress.textContent = walletAddress || "读取失败";
    if (walletAddress) marketingWalletAddress.href = `https://bscscan.com/address/${walletAddress}`;
    else marketingWalletAddress.removeAttribute("href");
    updateWalletStatus();
    const blockAge = Math.floor(Date.now() / 1000) - snapshot.block.timestamp;
    const notes = [];
    if (failures) notes.push(`${failures} 项读取失败，未用零代替，请稍后刷新。`);
    if (snapshot.tokenDecimals === null) notes.push("代币精度读取失败，代币金额暂不显示。");
    if (blockAge > 180) notes.push("节点区块时间较旧，数据可能延迟，请检查 RPC。");
    notice.hidden = notes.length === 0;
    notice.textContent = notes.join(" ");
    setStatus(failures || blockAge > 180 ? "数据需核对" : "数据已更新", failures || blockAge > 180 ? "error" : "ok");
    hasSnapshot = true;
    latestSnapshotBlock = snapshot.block.number;
    void refreshHistory(snapshot.block.number);
  } catch (error) {
    const known = ["节点网络不是 BSC 主网", "无法获取有效的最新区块",
      "金库与项目合约地址不一致，已停止读取", "读取期间区块发生变化，请重新刷新",
      "批量查询合约校验失败", "批量查询返回数量异常"];
    const message = known.includes(error?.message) ? error.message : "节点请求失败，请检查网络或 RPC 配置";
    setStatus("刷新失败", "error");
    notice.hidden = false;
    notice.textContent = hasSnapshot ? `${message}；当前保留上次快照，请勿当作实时数据。` : `${message}；暂未获取到链上数据。`;
  } finally {
    busy = false;
    refreshButton.disabled = false;
  }
}

refreshButton.addEventListener("click", refresh);
connectWalletButton.addEventListener("click", connectWallet);
claimMarketingButton.addEventListener("click", claimMarketing);
if (window.ethereum?.request) {
  window.ethereum.on?.("accountsChanged", (accounts) => { void syncWallet(accounts); });
  window.ethereum.on?.("chainChanged", () => { void syncWallet(); });
  void syncWallet();
}
historyRecalculate.addEventListener("click", () => {
  if (historyBusy || latestSnapshotBlock === null) return;
  historyRaw = null;
  hasHistory = false;
  hasMarketingHistory = false;
  marketingTotalNode.textContent = "—";
  for (const node of [...historyNodes, ...historyDetailNodes]) {
    node.textContent = "—";
    node.removeAttribute("title");
  }
  for (const node of historyChecks) {
    node.classList.remove("warning");
    node.textContent = "等待同区块对账。";
  }
  try { localStorage.removeItem(HISTORY_CACHE_KEY); } catch {}
  void refreshHistory(latestSnapshotBlock);
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refresh();
});
window.setInterval(() => {
  if (!document.hidden) refresh();
}, 30000);
refresh();
void detectSafeApp();

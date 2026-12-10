import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.4/+esm";
import { CONFIG, loadSnapshot, makeDisplay, assessPrizeBalances, assessSettlementProgress, formatAmount } from "./dashboard-core.mjs?v=20261210-safe-claim";
import { HISTORY_CACHE_KEY, BUYBACK_CATEGORIES, loadBuybackHistory, serializeHistoryCache } from "./buyback-history.mjs?v=20261210-buyback-breakdown-v1";
import { readTpClaim, makeTpAction, verifyTpExecution, switchToBsc } from "./tp-marketing.mjs?v=20261210-tp-multisig-v3";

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
const claimProgress = document.getElementById("claim-progress");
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
let ordinaryWallet = null;
let walletSyncVersion = 0;
let claimBusy = false;
let claimState = null;
let claimLocked = false;
let claimReadVersion = 0;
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
  const address = ordinaryWallet?.address;
  connectWalletButton.textContent = address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "连接我的签名钱包";
  const owner = address && claimState?.owners.includes(address);
  const onBsc = ordinaryWallet?.chainId === "0x38";
  walletStatus.textContent = !address ? "请在 TP 中选中你绑定的签名钱包，然后连接看板。不要选择营销多签合约地址。"
    : !onBsc ? "已连接钱包，请切换至 BSC 主网。"
    : `已连接 ${address}${address === latestSnapshot?.marketingWallet?.address
      ? "（这是营销多签合约，请切换到你绑定的签名钱包）"
      : claimState ? owner ? "（已核验为绑定的签名钱包）" : "（未绑定到本营销多签）" : ""}`;
  const action = owner && onBsc ? makeTpAction(ethers, claimState, address) : null;
  claimMarketingButton.textContent = action?.kind === "execute" ? "执行领取"
    : owner && claimState.approved.includes(address) ? "已批准，等待其他签名人" : "批准领取";
  claimMarketingButton.disabled = !action || claimBusy || claimLocked;
}

async function refreshClaimProgress() {
  const version = ++claimReadVersion;
  const snapshot = latestSnapshot;
  const marketing = snapshot?.marketingWallet?.address;
  claimState = null;
  updateWalletStatus();
  if (!marketing) {
    claimProgress.textContent = "暂未读取到营销多签地址。";
    return;
  }
  if (snapshot.values.marketing?.ok && snapshot.values.marketing.value === 0n) {
    claimProgress.textContent = "当前没有待领营销资金。";
    return;
  }
  try {
    const state = await readTpClaim(ethers, provider, CONFIG, marketing);
    if (version !== claimReadVersion || snapshot !== latestSnapshot) return;
    claimState = state;
    claimProgress.textContent = `链上已批准：${state.approved.length} 位 · 多签门槛：${state.threshold}/${state.owners.length} · 当前序号：${state.nonce}。`;
  } catch {
    if (version === claimReadVersion && snapshot === latestSnapshot) {
      claimProgress.textContent = "暂无法核验多签进度或领取条件，请刷新后再试。";
    }
  }
  updateWalletStatus();
}

async function syncWallet(accounts) {
  const version = ++walletSyncVersion;
  try {
    const provider = window.ethereum;
    if (!provider?.request) return;
    const currentAccounts = accounts ?? await provider.request({ method: "eth_accounts" });
    const chainId = await provider.request({ method: "eth_chainId" });
    if (version !== walletSyncVersion) return;
    ordinaryWallet = Array.isArray(currentAccounts) && ethers.isAddress(currentAccounts[0])
      ? { address: ethers.getAddress(currentAccounts[0]), chainId }
      : null;
    updateWalletStatus();
  } catch {
    if (version !== walletSyncVersion) return;
    ordinaryWallet = null;
    updateWalletStatus();
    walletStatus.textContent = "无法读取钱包状态，请检查钱包后重试。";
  }
}

async function connectWallet() {
  const injected = window.ethereum;
  if (!injected?.request) {
    walletStatus.textContent = "未检测到浏览器钱包，请使用安装钱包扩展的浏览器或钱包内置浏览器。";
    return;
  }
  connectWalletButton.disabled = true;
  walletStatus.textContent = "请在钱包中确认连接。";
  try {
    const accounts = await injected.request({ method: "eth_requestAccounts" });
    if (!Array.isArray(accounts) || !ethers.isAddress(accounts[0])) throw new Error("未获取到钱包地址。");
    walletStatus.textContent = "正在检查钱包网络，必要时请确认切换至 BSC 主网。";
    try {
      const switched = await switchToBsc(injected);
      await syncWallet();
      if (!switched && ordinaryWallet?.chainId !== "0x38") {
        walletStatus.textContent = "钱包还未切到 BSC 主网，请在 TP 手动切换。";
      }
    } catch (error) {
      await syncWallet();
      if (ordinaryWallet?.chainId !== "0x38") {
        walletStatus.textContent = error?.code === 4001 ? "已取消切换网络，请在 TP 手动切换至 BSC 主网。"
          : "无法自动切换网络，请在 TP 手动切换至 BSC 主网。";
      }
    }
  } catch (error) {
    walletStatus.textContent = error?.code === 4001 ? "已取消连接钱包。"
      : error?.code === -32002 ? "钱包已有待处理的连接请求，请打开钱包确认。"
      : "钱包连接失败，请检查钱包后重试。";
  } finally {
    connectWalletButton.disabled = false;
  }
}

async function claimMarketing() {
  if (!claimState || !ordinaryWallet || claimBusy || claimLocked) return;
  const initial = claimState;
  const { address } = ordinaryWallet;
  const injected = window.ethereum;
  claimBusy = true;
  updateWalletStatus();
  claimStatus.textContent = "正在核对多签序号、签名权限和交易内容。";
  let sending = false;
  try {
    const current = await readTpClaim(ethers, provider, CONFIG, initial.marketingWallet);
    const action = makeTpAction(ethers, current, address);
    if (current.hash !== initial.hash || !action || action.kind !== makeTpAction(ethers, initial, address)?.kind) {
      claimStatus.textContent = "多签进度已变化，请按刷新后的按钮操作。";
      return;
    }
    const tx = { from: address, to: current.marketingWallet, value: "0x0", data: action.data };
    const simulated = await provider.call({ ...tx, blockTag: current.blockNumber });
    if (action.kind === "execute" && !ethers.AbiCoder.defaultAbiCoder().decode(["bool"], simulated)[0]) {
      throw new Error("执行预检失败。");
    }
    const [accounts, chain] = await Promise.all([
      injected.request({ method: "eth_accounts" }), injected.request({ method: "eth_chainId" })
    ]);
    if (chain !== "0x38" || accounts[0]?.toLowerCase() !== address.toLowerCase()) {
      claimStatus.textContent = "钱包账户或网络已切换，未发送交易。";
      return;
    }
    const verb = action.kind === "execute" ? "执行领取" : "批准领取";
    claimStatus.textContent = `请在钱包确认${verb}。收款仅限营销多签 ${current.marketingWallet}。`;
    sending = true;
    const hash = await injected.request({ method: "eth_sendTransaction", params: [tx] });
    if (!ethers.isHexString(hash, 32)) throw new Error("未返回交易哈希。");
    claimStatus.textContent = `已提交 ${hash}，等待链上确认。`;
    const receipt = await provider.waitForTransaction(hash, 1, 120000);
    if (!receipt) throw new Error("未取得回执。");
    if (receipt.status !== 1) {
      claimStatus.textContent = `交易已确认失败：${hash}。`;
    } else if (action.kind === "execute") {
      const amount = verifyTpExecution(ethers, receipt, current);
      claimLocked = amount === null;
      claimStatus.textContent = amount === null ? `未核实到账，请检查回执：${hash}。`
        : `领取成功：${ethers.formatEther(amount)} BNB 已进入营销多签。`;
    } else {
      claimStatus.textContent = `批准交易已确认：${hash}。请查看刷新后的链上进度。`;
    }
  } catch (error) {
    const cancelled = error?.code === 4001 || error?.code === "ACTION_REJECTED";
    claimLocked = sending && !cancelled;
    claimStatus.textContent = cancelled ? "已取消钱包确认。"
      : claimLocked ? "提交结果不明，请先在 TP 核对交易记录，再重新打开看板。"
      : "预检未通过，没有发送交易。请刷新后重试。";
  } finally {
    claimBusy = false;
    claimState = null;
    updateWalletStatus();
    if (sending && !busy) void refresh();
    else void refreshClaimProgress();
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
    void refreshClaimProgress();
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

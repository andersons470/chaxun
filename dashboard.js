import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.4/+esm";
import { CONFIG, loadSnapshot, makeDisplay, assessPrizeBalances, formatAmount } from "./dashboard-core.mjs?v=20261210-multicall";
import { HISTORY_CACHE_KEY, loadBuybackHistory, serializeHistoryCache } from "./buyback-history.mjs?v=20261210-history";

const refreshButton = document.getElementById("refresh");
const historyRecalculate = document.getElementById("history-recalculate");
const status = document.getElementById("status");
const notice = document.getElementById("notice");
const blockNode = document.getElementById("block");
const blockTime = document.getElementById("block-time");
const updated = document.getElementById("updated");
const solvency = document.getElementById("solvency");
const historyStatus = document.getElementById("history-status");
const nodes = [...document.querySelectorAll("[data-value]")];
const historyNodes = [...document.querySelectorAll("[data-history]")];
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
let historyRaw = null;
let latestSnapshotBlock = null;
try { historyRaw = localStorage.getItem(HISTORY_CACHE_KEY); } catch {}

for (const link of document.querySelectorAll("[data-link]")) {
  link.href = `https://bscscan.com/address/${CONFIG[link.dataset.link]}`;
}

function setStatus(text, kind) {
  status.textContent = text;
  status.className = `status ${kind}`;
}

async function refreshHistory(snapshotBlock) {
  if (historyBusy) return;
  historyBusy = true;
  historyRecalculate.disabled = true;
  historyStatus.classList.remove("warning");
  historyStatus.textContent = "正在校验并扫描回购历史；首次打开可能需要一些时间。";
  try {
    const history = await loadBuybackHistory(ethers, provider, CONFIG, snapshotBlock, historyRaw, (progress) => {
      const percent = Math.floor((progress.current - progress.from + 1) * 100 / (progress.target - progress.from + 1));
      historyStatus.textContent = `正在扫描回购历史：${Math.min(percent, 100)}%。`;
    });
    const totals = { ...history.totals };
    totals.total = Object.values(history.totals).reduce((sum, value) => sum + value, 0n);
    for (const node of historyNodes) {
      node.textContent = formatAmount(ethers, totals[node.dataset.history], 18, "BNB");
    }
    historyStatus.textContent = `统计截至区块 ${history.blockNumber.toLocaleString("en-US")}；${history.usedCache ? "已核对缓存区块并增量更新" : "已扫描合约创建以来的事件"}。`;
    historyRaw = serializeHistoryCache(history, CONFIG);
    try { localStorage.setItem(HISTORY_CACHE_KEY, historyRaw); } catch {}
    hasHistory = true;
  } catch {
    historyStatus.classList.add("warning");
    historyStatus.textContent = hasHistory
      ? "回购历史更新失败，保留上次统计；请检查节点并刷新。"
      : "回购历史统计失败，未显示不完整合计；请检查节点并刷新。";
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
historyRecalculate.addEventListener("click", () => {
  if (historyBusy || latestSnapshotBlock === null) return;
  historyRaw = null;
  hasHistory = false;
  for (const node of historyNodes) node.textContent = "—";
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

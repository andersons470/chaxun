export const HISTORY_CONFIRMATIONS = 20;
export const HISTORY_PAGE_BLOCKS = 5000;
export const HISTORY_CACHE_KEY = "world-gift-buyback-history-v1";
export const HISTORY_ABI = [
  "event SwapRetryCompleted(bytes32 indexed jobKey,uint8 indexed kind,uint256 indexed sourceId,uint256 epoch,uint256 bnbAmount,uint256 tokenAmount)",
  "event UserBuybackExecuted(uint256 indexed orderId,address indexed user,uint256 bnbSpent,uint256 tokensBought,uint256 boughtAt)",
  "event BurnBuybackExecuted(uint256 bnbSpent,uint256 tokensBought,uint256 tokensReceivedByDead)",
  "event TaxBuybackExecuted(uint256 indexed day,uint256 bnbSpent,uint256 tokensBought,uint256 tokensReceivedByDead,uint256 remainingBudget)"
];
const CATEGORIES = ["dividend", "world", "user", "burn", "tax"];

export function emptyTotals() {
  return Object.fromEntries(CATEGORIES.map((key) => [key, 0n]));
}

export function addHistoryLogs(ethers, totals, logs, config, fromBlock, toBlock) {
  const iface = new ethers.Interface(HISTORY_ABI);
  const seen = new Set();
  for (const log of logs) {
    if (log.removed || log.address?.toLowerCase() !== config.buyback.toLowerCase() ||
        !Number.isSafeInteger(log.blockNumber) || log.blockNumber < fromBlock || log.blockNumber > toBlock ||
        !ethers.isHexString(log.transactionHash, 32) || !Number.isSafeInteger(log.index) || log.index < 0) {
      throw new Error("回购历史事件数据异常");
    }
    const identity = `${log.transactionHash.toLowerCase()}:${log.index}`;
    if (seen.has(identity)) continue;
    seen.add(identity);
    const event = iface.parseLog(log);
    if (!event) throw new Error("回购历史事件无法解析");
    let category;
    let amount;
    if (event.name === "SwapRetryCompleted") {
      const kind = event.args.kind;
      if (kind === 0n) category = "dividend";
      else if (kind >= 1n && kind <= 3n) category = "world";
      else throw new Error("未知回购任务类型");
      amount = event.args.bnbAmount;
    } else {
      category = {
        UserBuybackExecuted: "user",
        BurnBuybackExecuted: "burn",
        TaxBuybackExecuted: "tax"
      }[event.name];
      amount = event.args.bnbSpent;
    }
    if (!category || typeof amount !== "bigint" || amount < 0n) throw new Error("回购历史金额异常");
    totals[category] += amount;
  }
  return totals;
}

export function parseHistoryCache(raw, config, targetBlock) {
  if (!raw) return null;
  try {
    const item = JSON.parse(raw);
    if (item.version !== 1 || item.chainId !== config.chainId.toString() ||
        item.address?.toLowerCase() !== config.buyback.toLowerCase() ||
        item.startBlock !== config.buybackDeploymentBlock ||
        !Number.isSafeInteger(item.blockNumber) || item.blockNumber < item.startBlock ||
        item.blockNumber > targetBlock || !/^0x[0-9a-f]{64}$/i.test(item.blockHash)) return null;
    const totals = {};
    for (const key of CATEGORIES) {
      const value = item.totals?.[key];
      if (typeof value !== "string" || !/^\d{1,78}$/.test(value)) return null;
      totals[key] = BigInt(value);
    }
    return { blockNumber: item.blockNumber, blockHash: item.blockHash, totals };
  } catch {
    return null;
  }
}

export function serializeHistoryCache(history, config) {
  return JSON.stringify({
    version: 1, chainId: config.chainId.toString(), address: config.buyback,
    startBlock: config.buybackDeploymentBlock, blockNumber: history.blockNumber,
    blockHash: history.blockHash,
    totals: Object.fromEntries(CATEGORIES.map((key) => [key, history.totals[key].toString()]))
  });
}

export async function loadBuybackHistory(ethers, provider, config, snapshotBlock, cacheRaw, onProgress = () => {}) {
  const target = snapshotBlock - HISTORY_CONFIRMATIONS;
  const start = config.buybackDeploymentBlock;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(target) || target < start) {
    throw new Error("回购历史起始区块无效");
  }
  const targetBlock = await provider.getBlock(target);
  if (!targetBlock?.hash || !ethers.isHexString(targetBlock.hash, 32)) throw new Error("回购历史区块不可用");
  let cached = parseHistoryCache(cacheRaw, config, target);
  if (cached) {
    const previous = await provider.getBlock(cached.blockNumber);
    if (!previous?.hash || previous.hash.toLowerCase() !== cached.blockHash.toLowerCase()) cached = null;
  }
  if (!cached) {
    const [beforeCode, deploymentCode] = await Promise.all([
      provider.getCode(config.buyback, start - 1), provider.getCode(config.buyback, start)
    ]);
    if (beforeCode !== "0x" || deploymentCode === "0x") throw new Error("回购合约起始区块校验失败");
  }
  const totals = cached ? { ...cached.totals } : emptyTotals();
  let next = cached ? cached.blockNumber + 1 : start;
  const iface = new ethers.Interface(HISTORY_ABI);
  const topics = HISTORY_ABI.map((_, index) => iface.getEvent([
    "SwapRetryCompleted", "UserBuybackExecuted", "BurnBuybackExecuted", "TaxBuybackExecuted"
  ][index]).topicHash);
  while (next <= target) {
    const last = Math.min(next + HISTORY_PAGE_BLOCKS - 1, target);
    const logs = await provider.getLogs({
      address: config.buyback, topics: [topics], fromBlock: next, toBlock: last
    });
    addHistoryLogs(ethers, totals, logs, config, next, last);
    next = last + 1;
    onProgress({ from: start, current: last, target, cached: Boolean(cached) });
  }
  const confirmed = await provider.getBlock(target);
  if (!confirmed?.hash || confirmed.hash.toLowerCase() !== targetBlock.hash.toLowerCase()) {
    throw new Error("回购历史区块发生变化，请重新扫描");
  }
  return { blockNumber: target, blockHash: targetBlock.hash, totals, usedCache: Boolean(cached) };
}

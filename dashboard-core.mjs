export const CONFIG = Object.freeze({
  chainId: 56n,
  readRpc: "https://rpc.ankr.com/bsc/79933c434b129746bce3bab41e14839cdf840acbf4c1db40b2a3db882cc243c7",
  vault: "0x0331956b21BcAD6b0a0d4fF224acfF7EAF7D21f8",
  manager: "0x7967978Fe9263dFb230544a16d29fe08FC1BaFb5",
  token: "0xe8ef58e6a2259b5cc3a544b5cb4a64b5ee4d7777",
  prize: "0x647Ef00485602A559cC95c578a2Bd82c7021Fa38",
  rewards: "0xD02852F9925F3a95Bf82E2D942728185f99eca15",
  buyback: "0x228Bd9F08ADB96615767C0030eD02Ea997342a48",
  blackhole: "0x000000000000000000000000000000000000dEaD",
  buybackDeploymentBlock: 138304914,
  multicall: "0xcA11bde05977b3631167028862bE2a173976CA11",
  multicallCodeHash: "0xd5c15df687b16f2ff992fc8d767b4216323184a2bbc6ee2f9c398c318e770891"
});

const ABIS = {
  vault: [
    "function businessReady() view returns (bool)",
    "function manager() view returns (address)",
    "function projectToken() view returns (address)",
    "function prizePool() view returns (address)",
    "function rewardDistributor() view returns (address)",
    "function buybackExecutor() view returns (address)",
    "function totalPendingTax() view returns (uint256)"
  ],
  prize: [
    "function unallocatedBalance(uint8) view returns (uint256)",
    "function outstandingRewards(uint8) view returns (uint256)",
    "function tokenUnallocatedBalance(uint8) view returns (uint256)",
    "function tokenOutstandingRewards(uint8) view returns (uint256)",
    "function totalLiabilities() view returns (uint256)",
    "function totalTokenLiabilities() view returns (uint256)",
    "function nextEpochToSettle() view returns (uint256)",
    "function nextTokenEpochToSettle() view returns (uint256)"
  ],
  rewards: [
    "function marketingWallet() view returns (address)",
    "function founderPoolBalance() view returns (uint256)",
    "function founderOutstandingRewards() view returns (uint256)",
    "function marketingClaimable() view returns (uint256)",
    "function totalPendingGlobalDividendTokens() view returns (uint256)",
    "function totalGlobalDividendLiability() view returns (uint256)",
    "function totalPendingMatrix() view returns (uint256)",
    "function totalClaimableMatrix() view returns (uint256)",
    "function totalClaimableDirect() view returns (uint256)",
    "function totalClaimableTeam() view returns (uint256)",
    "function nextFounderDayToSettle() view returns (uint256)"
  ],
  buyback: [
    "function pendingTaxBuybackBNB() view returns (uint256)",
    "function pendingBurnBuybackBNB() view returns (uint256)",
    "function pendingUserBuybackBNB() view returns (uint256)",
    "function pendingSwapRetryBNB() view returns (uint256)",
    "function pendingSwapRetryJobs() view returns (uint256)",
    "function taxBuybackBudgetRemaining() view returns (uint256)",
    "function outstandingVestingTokens() view returns (uint256)",
    "function triggerFeeTankBalance() view returns (uint256)",
    "function totalFailedGlobalDividendRefundBNB() view returns (uint256)"
  ],
  token: [
    "function decimals() view returns (uint8)",
    "function symbol() view returns (string)",
    "function balanceOf(address) view returns (uint256)"
  ],
  marketingWallet: [
    "function getOwners() view returns (address[])",
    "function getThreshold() view returns (uint256)"
  ]
};

export const READS = [
  ...[5, 6, 7].flatMap((id) => [
    { key: `pool${id}BnbAvailable`, contract: "prize", method: "unallocatedBalance", args: [id], unit: "bnb" },
    { key: `pool${id}BnbOutstanding`, contract: "prize", method: "outstandingRewards", args: [id], unit: "bnb" },
    { key: `pool${id}TokenAvailable`, contract: "prize", method: "tokenUnallocatedBalance", args: [id], unit: "token" },
    { key: `pool${id}TokenOutstanding`, contract: "prize", method: "tokenOutstandingRewards", args: [id], unit: "token" }
  ]),
  { key: "prizeActualBnb", contract: "provider", method: "balance", address: "prize", unit: "bnb" },
  { key: "vaultActualBnb", contract: "provider", method: "balance", address: "vault", unit: "bnb" },
  { key: "rewardsActualBnb", contract: "provider", method: "balance", address: "rewards", unit: "bnb" },
  { key: "buybackActualBnb", contract: "provider", method: "balance", address: "buyback", unit: "bnb" },
  { key: "prizeBnbLiabilities", contract: "prize", method: "totalLiabilities", unit: "bnb" },
  { key: "prizeActualToken", contract: "token", method: "balanceOf", addressArg: "prize", unit: "token" },
  { key: "prizeTokenLiabilities", contract: "prize", method: "totalTokenLiabilities", unit: "token" },
  { key: "blackholeTokenBalance", contract: "token", method: "balanceOf", addressArg: "blackhole", unit: "token" },
  { key: "taxBuyback", contract: "buyback", method: "pendingTaxBuybackBNB", unit: "bnb" },
  { key: "burnBuyback", contract: "buyback", method: "pendingBurnBuybackBNB", unit: "bnb" },
  { key: "userBuyback", contract: "buyback", method: "pendingUserBuybackBNB", unit: "bnb" },
  { key: "swapRetryBnb", contract: "buyback", method: "pendingSwapRetryBNB", unit: "bnb" },
  { key: "swapRetryCount", contract: "buyback", method: "pendingSwapRetryJobs", unit: "count" },
  { key: "taxBudget", contract: "buyback", method: "taxBuybackBudgetRemaining", unit: "bnb" },
  { key: "vestingTokens", contract: "buyback", method: "outstandingVestingTokens", unit: "token" },
  { key: "triggerFee", contract: "buyback", method: "triggerFeeTankBalance", unit: "bnb" },
  { key: "failedRefund", contract: "buyback", method: "totalFailedGlobalDividendRefundBNB", unit: "bnb" },
  { key: "founderPool", contract: "rewards", method: "founderPoolBalance", unit: "bnb" },
  { key: "founderOutstanding", contract: "rewards", method: "founderOutstandingRewards", unit: "bnb" },
  { key: "marketing", contract: "rewards", method: "marketingClaimable", unit: "bnb" },
  { key: "pendingTax", contract: "vault", method: "totalPendingTax", unit: "bnb" },
  { key: "dividendPending", contract: "rewards", method: "totalPendingGlobalDividendTokens", unit: "token" },
  { key: "dividendOutstanding", contract: "rewards", method: "totalGlobalDividendLiability", unit: "token" },
  { key: "matrixPending", contract: "rewards", method: "totalPendingMatrix", unit: "bnb" },
  { key: "matrixClaimable", contract: "rewards", method: "totalClaimableMatrix", unit: "bnb" },
  { key: "directClaimable", contract: "rewards", method: "totalClaimableDirect", unit: "bnb" },
  { key: "teamClaimable", contract: "rewards", method: "totalClaimableTeam", unit: "bnb" },
  { key: "bnbEpoch", contract: "prize", method: "nextEpochToSettle", unit: "count" },
  { key: "tokenEpoch", contract: "prize", method: "nextTokenEpochToSettle", unit: "count" },
  { key: "founderDay", contract: "rewards", method: "nextFounderDayToSettle", unit: "count" }
];

const MULTICALL_ABI = [
  "function aggregate3((address target,bool allowFailure,bytes callData)[] calls) payable returns ((bool success,bytes returnData)[])",
  "function getEthBalance(address addr) view returns (uint256)"
];
const VALIDATION_READS = [
  { key: "ready", contract: "vault", method: "businessReady" },
  { key: "manager", contract: "vault", method: "manager" },
  { key: "token", contract: "vault", method: "projectToken" },
  { key: "prize", contract: "vault", method: "prizePool" },
  { key: "rewards", contract: "vault", method: "rewardDistributor" },
  { key: "buyback", contract: "vault", method: "buybackExecutor" },
  { key: "decimals", contract: "token", method: "decimals" },
  { key: "symbol", contract: "token", method: "symbol" },
  { key: "marketingWallet", contract: "rewards", method: "marketingWallet" }
];

export function formatAmount(ethers, value, decimals, unit) {
  const [whole, fraction = ""] = ethers.formatUnits(value, decimals).split(".");
  const grouped = BigInt(whole).toLocaleString("en-US");
  const shownFraction = fraction.slice(0, 6).replace(/0+$/, "");
  if (value > 0n && whole === "0" && !shownFraction) return `<0.000001 ${unit}`;
  return `${grouped}${shownFraction ? `.${shownFraction}` : ""} ${unit}`;
}

export async function loadSnapshot(ethers, provider, config = CONFIG) {
  const network = await provider.getNetwork();
  if (network.chainId !== config.chainId) throw new Error("节点网络不是 BSC 主网");
  const block = await provider.getBlock("latest");
  if (!block || !Number.isSafeInteger(block.number) || !Number.isSafeInteger(block.timestamp)) {
    throw new Error("无法获取有效的最新区块");
  }
  const code = await provider.getCode(config.multicall, block.number);
  if (ethers.keccak256(code).toLowerCase() !== config.multicallCodeHash.toLowerCase()) {
    throw new Error("批量查询合约校验失败");
  }
  const interfaces = Object.fromEntries(
    Object.entries(ABIS).map(([name, abi]) => [name, new ethers.Interface(abi)])
  );
  interfaces.multicall = new ethers.Interface(MULTICALL_ABI);
  const descriptors = [...VALIDATION_READS, ...READS];
  const calls = descriptors.map((read) => {
    const name = read.contract === "provider" ? "multicall" : read.contract;
    const method = read.contract === "provider" ? "getEthBalance" : read.method;
    const args = read.addressArg ? [config[read.addressArg]]
      : read.contract === "provider" ? [config[read.address]] : (read.args || []);
    return {
      target: config[name], allowFailure: true,
      callData: interfaces[name].encodeFunctionData(method, args)
    };
  });
  const encoded = interfaces.multicall.encodeFunctionData("aggregate3", [calls]);
  const raw = await provider.call({
    to: config.multicall, data: encoded, blockTag: block.number, gasLimit: 5000000n
  });
  const batch = interfaces.multicall.decodeFunctionResult("aggregate3", raw)[0];
  if (batch.length !== descriptors.length) throw new Error("批量查询返回数量异常");
  const results = descriptors.map((read, index) => {
    if (!batch[index].success) return { ok: false };
    const name = read.contract === "provider" ? "multicall" : read.contract;
    const method = read.contract === "provider" ? "getEthBalance" : read.method;
    try {
      return { ok: true, value: interfaces[name].decodeFunctionResult(method, batch[index].returnData)[0] };
    } catch {
      return { ok: false };
    }
  });
  const validated = Object.fromEntries(VALIDATION_READS.map((read, index) => [read.key, results[index]]));
  if (!validated.ready?.ok || validated.ready.value !== true ||
      ["manager", "token", "prize", "rewards", "buyback"].some((name) =>
        !validated[name]?.ok || typeof validated[name].value !== "string" ||
        validated[name].value.toLowerCase() !== config[name].toLowerCase())) {
    throw new Error("金库与项目合约地址不一致，已停止读取");
  }
  const rawDecimals = validated.decimals.ok ? Number(validated.decimals.value) : null;
  const tokenDecimals = Number.isInteger(rawDecimals) && rawDecimals >= 0 && rawDecimals <= 36 ? rawDecimals : null;
  const rawSymbol = validated.symbol.ok ? validated.symbol.value : "";
  const tokenSymbol = typeof rawSymbol === "string" && rawSymbol.trim() ? rawSymbol.trim().slice(0, 16) : "项目代币";

  const address = validated.marketingWallet?.ok ? validated.marketingWallet.value : null;
  const marketingWallet = { address: null, balance: { ok: false }, code: null, owners: null, threshold: null };
  if (typeof address === "string" && ethers.isAddress(address) && address !== ethers.ZeroAddress) {
    marketingWallet.address = address;
    const marketingCalls = [
      { target: config.multicall, allowFailure: true,
        callData: interfaces.multicall.encodeFunctionData("getEthBalance", [address]) },
      { target: address, allowFailure: true,
        callData: interfaces.marketingWallet.encodeFunctionData("getOwners") },
      { target: address, allowFailure: true,
        callData: interfaces.marketingWallet.encodeFunctionData("getThreshold") }
    ];
    const [extra, codeResult] = await Promise.allSettled([
      provider.call({ to: config.multicall,
        data: interfaces.multicall.encodeFunctionData("aggregate3", [marketingCalls]),
        blockTag: block.number, gasLimit: 1000000n }),
      provider.getCode(address, block.number)
    ]);
    if (codeResult.status === "fulfilled") marketingWallet.code = codeResult.value;
    if (extra.status === "fulfilled") {
      try {
        const entries = interfaces.multicall.decodeFunctionResult("aggregate3", extra.value)[0];
        if (entries.length === marketingCalls.length) {
          if (entries[0].success) {
            marketingWallet.balance = { ok: true,
              value: interfaces.multicall.decodeFunctionResult("getEthBalance", entries[0].returnData)[0] };
          }
          if (entries[1].success && entries[2].success) {
            marketingWallet.owners = interfaces.marketingWallet.decodeFunctionResult("getOwners", entries[1].returnData)[0].length;
            marketingWallet.threshold = interfaces.marketingWallet.decodeFunctionResult("getThreshold", entries[2].returnData)[0];
          }
        }
      } catch {
        // Partial marketing-wallet reads must not invalidate the remaining snapshot.
      }
    }
  }

  const confirmedBlock = await provider.getBlock(block.number);
  if (!block.hash || !confirmedBlock?.hash ||
      block.hash.toLowerCase() !== confirmedBlock.hash.toLowerCase()) {
    throw new Error("读取期间区块发生变化，请重新刷新");
  }
  const values = Object.fromEntries(READS.map((read, index) => [read.key, results[index + VALIDATION_READS.length]]));
  return {
    block, values, tokenDecimals, tokenSymbol, marketingWallet,
    currentEpoch: BigInt(Math.floor((block.timestamp + 28800) / 43200)),
    currentFounderDay: BigInt(Math.floor(block.timestamp / 86400))
  };
}

export function makeDisplay(ethers, snapshot) {
  const display = {};
  let failures = 0;
  for (const read of READS) {
    const result = snapshot.values[read.key];
    if (!result?.ok || typeof result.value !== "bigint" ||
        (read.unit === "token" && snapshot.tokenDecimals === null)) {
      display[read.key] = { text: "读取失败", failed: true };
      failures++;
      continue;
    }
    const text = read.unit === "count" ? result.value.toLocaleString("en-US")
      : formatAmount(ethers, result.value, read.unit === "bnb" ? 18 : snapshot.tokenDecimals,
        read.unit === "bnb" ? "BNB" : snapshot.tokenSymbol);
    display[read.key] = { text, failed: false };
  }
  const sum = (keys, unit) => {
    const entries = keys.map((key) => snapshot.values[key]);
    if (entries.some((entry) => !entry?.ok || typeof entry.value !== "bigint") ||
        (unit === "token" && snapshot.tokenDecimals === null)) return { text: "读取失败", failed: true };
    const total = entries.reduce((value, entry) => value + entry.value, 0n);
    return { text: formatAmount(ethers, total, unit === "bnb" ? 18 : snapshot.tokenDecimals,
      unit === "bnb" ? "BNB" : snapshot.tokenSymbol), failed: false };
  };
  display.userBnbClaimable = sum(["matrixClaimable", "directClaimable", "teamClaimable"], "bnb");
  display.businessActualBnb = sum(["vaultActualBnb", "rewardsActualBnb", "prizeActualBnb", "buybackActualBnb"], "bnb");
  display.prizeBnbOutstandingTotal = sum([5, 6, 7].map((id) => `pool${id}BnbOutstanding`), "bnb");
  display.prizeTokenOutstandingTotal = sum([5, 6, 7].map((id) => `pool${id}TokenOutstanding`), "token");
  const wallet = snapshot.marketingWallet;
  display.marketingWalletBnb = wallet?.balance?.ok && typeof wallet.balance.value === "bigint"
    ? { text: formatAmount(ethers, wallet.balance.value, 18, "BNB"), failed: false }
    : { text: "读取失败", failed: true };
  if (typeof wallet?.owners === "number" && typeof wallet.threshold === "bigint" &&
      wallet.threshold > 0n && wallet.threshold <= BigInt(wallet.owners)) {
    display.marketingControl = { text: `${wallet.owners} 个持有人，需 ${wallet.threshold} 个批准`, failed: false };
  } else if (wallet?.code === "0x") {
    display.marketingControl = { text: "地址无合约代码，控制权需核实", failed: false };
  } else {
    display.marketingControl = { text: "未识别，需核实账户控制方式", failed: true };
  }
  for (const key of ["userBnbClaimable", "businessActualBnb", "prizeBnbOutstandingTotal", "prizeTokenOutstandingTotal",
    "marketingWalletBnb", "marketingControl"]) {
    if (display[key].failed) failures++;
  }
  display.currentEpoch = { text: snapshot.currentEpoch.toString(), failed: false };
  const founder = snapshot.values.founderDay;
  display.founderProgress = founder?.ok
    ? { text: `${founder.value} / ${snapshot.currentFounderDay}`, failed: false }
    : { text: "读取失败", failed: true };
  return { display, failures };
}

export function assessPrizeBalances(snapshot) {
  const read = (key) => snapshot.values[key]?.ok ? snapshot.values[key].value : null;
  const bnb = read("prizeActualBnb");
  const bnbLiability = read("prizeBnbLiabilities");
  const tokens = read("prizeActualToken");
  const tokenLiability = read("prizeTokenLiabilities");
  if ([bnb, bnbLiability, tokens, tokenLiability].some((value) => typeof value !== "bigint")) {
    return { state: "unknown", message: "礼池资产或账本读取不完整，无法比较。" };
  }
  if (bnb < bnbLiability || tokens < tokenLiability) {
    return { state: "warning", message: "注意：礼池实际资产低于对应账本总额，请核对链上资产及代币转账行为。" };
  }
  return { state: "ok", message: "本区块礼池实际 BNB 和代币均不低于对应账本总额；多余资产不一定已计入奖池。" };
}

export function assessSettlementProgress(snapshot) {
  const bnb = snapshot.values.bnbEpoch;
  const token = snapshot.values.tokenEpoch;
  const current = snapshot.currentEpoch;
  if (!bnb?.ok || !token?.ok || typeof bnb.value !== "bigint" ||
      typeof token.value !== "bigint" || typeof current !== "bigint" ||
      bnb.value > current || token.value > current) {
    return { state: "unknown", message: "结算进度读取不完整或异常，无法判断是否追平。" };
  }
  if (bnb.value < current || token.value < current) {
    return { state: "behind", message: "礼池存在未追平周期。此前结算模拟曾超过单笔 Gas 上限；当前是否仍超限需另行模拟，不能仅凭周期差判断。" };
  }
  return { state: "caught-up", message: "礼池周期已追平；用户是否可领取仍取决于各自账目及领取条件。" };
}

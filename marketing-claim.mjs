const VAULT_ABI = [
  "function businessReady() view returns (bool)",
  "function rewardDistributor() view returns (address)"
];
const REWARDS_ABI = [
  "function marketingWallet() view returns (address)",
  "function marketingClaimable() view returns (uint256)",
  "function claimMarketing()"
];

export function checkSafeContext(ethers, info, expectedAddress) {
  if (!info || !ethers.isAddress(info.safeAddress) || !ethers.isAddress(expectedAddress)) {
    throw new Error("无法核实多签地址，请在 Safe 中重新打开看板。");
  }
  if (String(info.chainId) !== "56") throw new Error("请在 Safe 中切换至 BSC 主网。");
  if (ethers.getAddress(info.safeAddress) !== ethers.getAddress(expectedAddress)) {
    throw new Error("当前 Safe 不是链上配置的营销地址，不能发起领取。");
  }
}

export async function prepareMarketingClaim(ethers, provider, config, safeInfo) {
  const network = await provider.getNetwork();
  if (network.chainId !== 56n) throw new Error("只读节点不是 BSC 主网，已停止操作。");
  const block = await provider.getBlock("latest");
  if (!block?.hash || !Number.isSafeInteger(block.number)) throw new Error("无法读取最新区块，已停止操作。");
  const vault = new ethers.Interface(VAULT_ABI);
  const rewards = new ethers.Interface(REWARDS_ABI);
  const read = async (to, iface, method) => {
    const raw = await provider.call({ to, data: iface.encodeFunctionData(method), blockTag: block.number });
    return iface.decodeFunctionResult(method, raw)[0];
  };
  const [ready, distributor, marketingWallet, amount, code] = await Promise.all([
    read(config.vault, vault, "businessReady"),
    read(config.vault, vault, "rewardDistributor"),
    read(config.rewards, rewards, "marketingWallet"),
    read(config.rewards, rewards, "marketingClaimable"),
    provider.getCode(config.rewards, block.number)
  ]);
  if (!ready || !ethers.isAddress(distributor) ||
      ethers.getAddress(distributor) !== ethers.getAddress(config.rewards) || code === "0x") {
    throw new Error("金库与奖励合约不匹配，已停止操作。");
  }
  checkSafeContext(ethers, safeInfo, marketingWallet);
  if (typeof amount !== "bigint" || amount <= 0n) throw new Error("当前没有可领取的营销资金。");
  const transaction = { to: ethers.getAddress(config.rewards), value: "0",
    data: rewards.encodeFunctionData("claimMarketing") };
  try {
    await provider.call({ ...transaction, from: ethers.getAddress(marketingWallet), blockTag: block.number });
  } catch {
    throw new Error("领取预检失败，未提交多签提案，请核对链上状态。");
  }
  const verified = await provider.getBlock(block.number);
  if (!verified?.hash || verified.hash.toLowerCase() !== block.hash.toLowerCase()) {
    throw new Error("预检期间区块发生变化，请重试。");
  }
  return { amount, marketingWallet: ethers.getAddress(marketingWallet),
    blockNumber: block.number, blockHash: block.hash, transaction };
}

export async function submitMarketingClaim(ethers, provider, config, sdk) {
  const info = await sdk.safe.getInfo();
  const prepared = await prepareMarketingClaim(ethers, provider, config, info);
  checkSafeContext(ethers, await sdk.safe.getInfo(), prepared.marketingWallet);
  const result = await sdk.txs.send({ txs: [prepared.transaction] });
  if (!result || typeof result.safeTxHash !== "string" || !/^0x[0-9a-f]{64}$/i.test(result.safeTxHash)) {
    throw new Error("Safe 未返回有效提案编号，请先核对 Safe 交易队列。");
  }
  return { ...prepared, safeTxHash: result.safeTxHash };
}

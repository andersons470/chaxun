import { prepareMarketingClaim } from "./marketing-claim.mjs";

const SINGLETON = "0x3e5c63644e683549055b9be8653de26e0b4cd36e";
const ABI = [
  "function masterCopy() view returns (address)",
  "function getOwners() view returns (address[])",
  "function getThreshold() view returns (uint256)",
  "function nonce() view returns (uint256)",
  "function approvedHashes(address,bytes32) view returns (uint256)",
  "function getTransactionHash(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,uint256) view returns (bytes32)",
  "function approveHash(bytes32)",
  "function execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes) payable returns (bool)",
  "event ExecutionSuccess(bytes32 txHash,uint256 payment)",
  "event MarketingClaimed(address indexed wallet,uint256 amount)"
];

export async function switchToBsc(injected) {
  const chainId = "0x38";
  const readChain = () => injected.request({ method: "eth_chainId" });
  const switchChain = () => injected.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  if (await readChain() === chainId) return true;
  try {
    await switchChain();
  } catch (error) {
    if (error?.code !== 4902) throw error;
    await injected.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId, chainName: "BNB Smart Chain",
        nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
        rpcUrls: ["https://bsc-dataseed.bnbchain.org"],
        blockExplorerUrls: ["https://bscscan.com"]
      }]
    });
    if (await readChain() !== chainId) await switchChain();
  }
  return await readChain() === chainId;
}

export async function readTpClaim(ethers, provider, config, marketingWallet) {
  const prepared = await prepareMarketingClaim(ethers, provider, config, { safeAddress: marketingWallet, chainId: 56 });
  const safe = new ethers.Contract(prepared.marketingWallet, ABI, provider);
  const opts = { blockTag: prepared.blockNumber };
  const [singleton, owners, threshold, nonce] = await Promise.all([
    safe.masterCopy(opts), safe.getOwners(opts), safe.getThreshold(opts), safe.nonce(opts)
  ]);
  if (singleton.toLowerCase() !== SINGLETON || threshold !== 3n || owners.length !== 4) {
    throw new Error("链上多签规则已变化，已停止操作。");
  }
  const { to, data } = prepared.transaction;
  const args = [to, 0n, data, 0, 0n, 0n, 0n, ethers.ZeroAddress, ethers.ZeroAddress];
  const hash = await safe.getTransactionHash(...args, nonce, opts);
  const approvals = await Promise.all(owners.map(owner => safe.approvedHashes(owner, hash, opts)));
  if ((await provider.getBlock(prepared.blockNumber))?.hash !== prepared.blockHash) {
    throw new Error("查询区块已变化，请刷新。");
  }
  return { ...prepared, owners, threshold, nonce, args, hash, approved: owners.filter((_, i) => approvals[i] > 0n) };
}

export function makeTpAction(ethers, state, account) {
  const owner = ethers.getAddress(account);
  if (!state.owners.includes(owner)) return null;
  const other = state.approved.filter(address => address !== owner);
  const safe = new ethers.Interface(ABI);
  if (other.length >= Number(state.threshold) - 1) {
    const signers = [owner, ...other.slice(0, Number(state.threshold) - 1)]
      .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    // Safe v=1 slots represent on-chain approvals, or the executing owner.
    const signatures = ethers.concat(signers.map(address =>
      ethers.concat([ethers.zeroPadValue(address, 32), ethers.ZeroHash, "0x01"])));
    return { kind: "execute", data: safe.encodeFunctionData("execTransaction", [...state.args, signatures]) };
  }
  return state.approved.includes(owner) ? null :
    { kind: "approve", data: safe.encodeFunctionData("approveHash", [state.hash]) };
}

export function verifyTpExecution(ethers, receipt, state) {
  if (receipt?.status !== 1) return null;
  const iface = new ethers.Interface(ABI);
  let executed = false;
  let claimed = null;
  for (const log of receipt.logs) {
    const x = iface.parseLog(log);
    if (log.address.toLowerCase() === state.marketingWallet.toLowerCase() &&
        x?.name === "ExecutionSuccess" && x.args.txHash === state.hash) executed = true;
    if (log.address.toLowerCase() === state.transaction.to.toLowerCase() &&
        x?.name === "MarketingClaimed" && x.args.wallet.toLowerCase() === state.marketingWallet.toLowerCase()) {
      claimed = x.args.amount;
    }
  }
  return executed && claimed > 0n ? claimed : null;
}

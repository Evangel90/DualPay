import { defineChain, parseAbi } from "viem";

export const AEVUM_CHAIN_ID = 44005;
export const EXPLORER_URL = "https://explorer-test.qday.info";
export const TOKEN_SYMBOL = "tUSD8";
export const TOKEN_DECIMALS = 6;
/** EIP-712 domain of tUSD8, checked against its on-chain DOMAIN_SEPARATOR. */
export const TOKEN_EIP712 = { name: "tUSD8", version: "2" } as const;
/** CAIP-2 id used in x402 payment requirements. */
export const X402_NETWORK = `eip155:${AEVUM_CHAIN_ID}`;

export const aevum = defineChain({
  id: AEVUM_CHAIN_ID,
  name: "QDay Aevum Testnet",
  nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.NEXT_PUBLIC_AEVUM_RPC_URL || "https://rpc-test.qday.info"],
      webSocket: ["wss://rpc-test.qday.info"],
    },
  },
  blockExplorers: { default: { name: "QDay Explorer", url: EXPLORER_URL } },
  testnet: true,
});

export const routerAbi = parseAbi([
  "struct Invoice { bytes32 id; address merchant; uint256 amount; uint64 expiry; }",
  "struct Payment { address payer; address merchant; uint128 amount; uint128 refunded; }",
  "function pay(Invoice invoice, bytes voucher)",
  "function payWithAuthorization(Invoice invoice, bytes voucher, address payer, uint256 validAfter, uint256 validBefore, uint8 v, bytes32 r, bytes32 s)",
  "function refund(bytes32 invoiceId)",
  "function refund(bytes32 invoiceId, uint256 amount)",
  "function setRefundOperator(address operator, bool allowed)",
  "function setRefundOperatorWithSig(address merchant, address operator, bool allowed, uint256 deadline, bytes signature)",
  "function isRefundOperator(address merchant, address operator) view returns (bool)",
  "function nonces(address merchant) view returns (uint256)",
  "function invoiceDigest(Invoice invoice) view returns (bytes32)",
  "function payments(bytes32 invoiceId) view returns (Payment)",
  "function isPaid(bytes32 invoiceId) view returns (bool)",
  "function voucherSigner() view returns (address)",
  "function token() view returns (address)",
  "event InvoicePaid(bytes32 indexed invoiceId, address indexed merchant, address indexed payer, uint256 amount)",
  "event InvoiceRefunded(bytes32 indexed invoiceId, address indexed merchant, address indexed payer, uint256 amount)",
  "error ZeroAmount()",
  "error InvalidVoucher()",
  "error InvoiceExpired(uint64 expiry)",
  "error InvoiceAlreadyPaid(bytes32 invoiceId)",
  "error InvoiceNotPaid(bytes32 invoiceId)",
  "error NotMerchantOrOperator()",
  "error RefundExceedsPayment(uint256 requested, uint256 refundable)",
  "error SignatureExpired(uint256 deadline)",
  "error InvalidSignature()",
  "error ZeroAddress()",
]);

export const agentWalletAbi = parseAbi([
  "struct Invoice { bytes32 id; address merchant; uint256 amount; uint64 expiry; }",
  "function pay(Invoice invoice, bytes voucher)",
  "function payWithSignature(Invoice invoice, bytes voucher, bytes agentSignature)",
  "function payIntentDigest(Invoice invoice) view returns (bytes32)",
  "function owner() view returns (address)",
  "function agent() view returns (address)",
  "function perPaymentCap() view returns (uint128)",
  "function dailyLimit() view returns (uint128)",
  "function expiresAt() view returns (uint64)",
  "function revoked() view returns (bool)",
  "function isActive() view returns (bool)",
  "function isMerchantAllowed(address merchant) view returns (bool)",
  "function allowedMerchants() view returns (address[])",
  "function spentLast24h() view returns (uint256)",
  "function remainingDaily() view returns (uint256)",
  "function balance() view returns (uint256)",
  "function setLimits(uint128 perPaymentCap, uint128 dailyLimit, uint64 expiresAt)",
  "function setMerchantAllowed(address merchant, bool allowed)",
  "function setAgent(address newAgent)",
  "function revoke()",
  "function withdraw(address to, uint256 amount)",
  "event AgentPayment(bytes32 indexed invoiceId, address indexed merchant, uint256 amount)",
  "event MerchantAllowed(address indexed merchant, bool allowed)",
  "error NotOwner()",
  "error NotAgent()",
  "error AgentRevoked()",
  "error WalletExpired(uint64 expiresAt)",
  "error MerchantNotAllowed(address merchant)",
  "error OverPerPaymentCap(uint256 amount, uint256 cap)",
  "error OverDailyLimit(uint256 amount, uint256 remaining)",
  "error InvalidVoucher()",
  "error InvoiceExpired(uint64 expiry)",
  "error InvoiceAlreadyPaid(bytes32 invoiceId)",
]);

export const agentWalletFactoryAbi = parseAbi([
  "function createWallet(address agent, uint128 perPaymentCap, uint128 dailyLimit, uint64 expiresAt, address[] merchants) returns (address)",
  "function walletsOf(address owner) view returns (address[])",
  "event WalletCreated(address indexed owner, address indexed wallet, address indexed agent)",
]);

/** EIP-712 type an agent key signs so a relayer can call AgentWallet.payWithSignature. */
export const payIntentTypes = {
  PayIntent: [{ name: "invoiceDigest", type: "bytes32" }],
} as const;

export function agentWalletDomain(wallet: `0x${string}`) {
  return { name: "DualPayAgentWallet", version: "1", chainId: AEVUM_CHAIN_ID, verifyingContract: wallet } as const;
}

export const erc20Abi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function nonces(address owner) view returns (uint256)",
  "function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
]);

/** EIP-712 type a merchant signs to let an operator (the DualPay relayer) trigger refunds. */
export const refundOperatorTypes = {
  RefundOperator: [
    { name: "merchant", type: "address" },
    { name: "operator", type: "address" },
    { name: "allowed", type: "bool" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

/** EIP-2612 permit: approves the router to move tUSD8 for refunds, signed instead of sent. */
export const permitTypes = {
  Permit: [
    { name: "owner", type: "address" },
    { name: "spender", type: "address" },
    { name: "value", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

/** EIP-712 types of the invoice voucher the router verifies. */
export const invoiceTypes = {
  Invoice: [
    { name: "id", type: "bytes32" },
    { name: "merchant", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "expiry", type: "uint64" },
  ],
} as const;

/** EIP-3009 type the payer signs for a relayed payment. */
export const receiveWithAuthorizationTypes = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

/** EIP-3009 type a merchant signs to move tUSD8 out of the payout wallet; anyone (the relayer) may submit it. */
export const transferWithAuthorizationTypes = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export function routerDomain(router: `0x${string}`) {
  return { name: "DualPayRouter", version: "1", chainId: AEVUM_CHAIN_ID, verifyingContract: router } as const;
}

export function tokenDomain(token: `0x${string}`) {
  return { ...TOKEN_EIP712, chainId: AEVUM_CHAIN_ID, verifyingContract: token } as const;
}

export const explorerTx = (hash: string) => `${EXPLORER_URL}/tx/${hash}`;
export const explorerAddress = (address: string) => `${EXPLORER_URL}/address/${address}`;

import { apiRequest } from "./api";

export type PayjnMarket = "pakistan" | "bangladesh";
export type PayjnCurrency = "PKR" | "BDT";

export interface PayjnChannelOption {
  channel: string;
  displayName: string;
  minAmount: number;
  maxAmount: number;
  available: boolean;
}

export interface PayjnMarketInfo {
  market: PayjnMarket;
  currency: PayjnCurrency;
  label: string;
  countryIso: "PK" | "BD";
  phoneHint: string;
  minAmount: number;
  maxAmount: number;
  payinChannels: PayjnChannelOption[];
  payoutEwalletChannels: Array<{ channel: string; displayName: string }>;
  payoutBankSupported: boolean;
  payoutBankChannels: Array<{ channel: string; displayName: string }>;
}

export interface PayjnPortalAccess {
  allowed: boolean;
  role: "admin" | "merchant" | "coin_seller" | null;
  isAdmin: boolean;
  isCoinSeller: boolean;
  sellerRole: "merchant" | "coin_seller" | null;
  countryIso: string | null;
  allowedMarkets: PayjnMarket[];
  canPayout: boolean;
  payjnEnabled: boolean;
  configured: boolean;
  markets: PayjnMarketInfo[];
}

export interface PayjnPayinOrder {
  reference: string;
  userId: string;
  market: PayjnMarket;
  currency: PayjnCurrency;
  channel: string | null;
  amount: number;
  amountReceived: number | null;
  providerOrderId: string | null;
  status: string;
  checkoutUrl: string | null;
  qrContent: string | null;
  note: string | null;
  reviewReason: string | null;
  purpose?: "offline_send" | "coin_topup";
  tierId?: string | null;
  payerIdInput?: string | null;
  creditedAt?: string | null;
  lastCheckedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayjnPublicMarketsResponse {
  payjnEnabled: boolean;
  configured: boolean;
  cashfreeConfigured: boolean;
  feePercent: { pakistan: number; bangladesh: number };
  fxRates: { PKR: number; BDT: number };
  markets: PayjnMarketInfo[];
}

export interface PayjnTopupPack {
  id: string;
  version?: "target" | "fun";
  baseId?: string;
  displayName: string;
  netInr: number;
  storePrice: number;
  baseGold: number;
  bonusGold: number;
  bonusPercent: number;
  totalGold: number;
  superCoins: number;
  exp: number;
  firstRechargeTier: "A" | "B" | "C" | null;
  isPopular: boolean;
  isBestValue: boolean;
  market: PayjnMarket;
  currency: PayjnCurrency;
  fxRate: number;
  feePercent: number;
  baseLocalAmount: number;
  feeLocalAmount: number;
  localAmount: number;
  available: boolean;
  channels: PayjnChannelOption[];
}

export interface PayjnTopupPacksResponse {
  market: PayjnMarket;
  currency: PayjnCurrency;
  label: string;
  phoneHint: string;
  fxRate: number;
  feePercent: number;
  payjnEnabled: boolean;
  configured: boolean;
  payinChannels: PayjnChannelOption[];
  packs: PayjnTopupPack[];
}

export interface PayjnSendMoneyResponse {
  market: "india" | PayjnMarket;
  currency: "INR" | PayjnCurrency;
  purpose: "offline_send";
  reference: string;
  amount: number;
  status: string;
  checkoutUrl: string | null;
  paymentSessionId?: string;
}

export function fetchPublicPayjnMarkets() {
  return apiRequest<PayjnPublicMarketsResponse>("/payments/payjn/markets");
}

export function fetchPayjnTopupPacks(market: PayjnMarket) {
  return apiRequest<PayjnTopupPacksResponse>(`/payments/payjn/topup-packs?market=${encodeURIComponent(market)}`);
}

export interface PayjnPayerPreview {
  displayName: string;
  displayId: string | null;
  customId: string | null;
  shortId: string;
  avatarUrl: string | null;
  matchedId: string;
}

export function lookupPublicPayjnPayer(id: string) {
  return apiRequest<PayjnPayerPreview>(`/payments/payjn/lookup?id=${encodeURIComponent(id.trim())}`);
}

export function createPublicSendMoneyOrder(
  payload: {
    market: "india" | PayjnMarket;
    gappeyId?: string;
    channel?: string;
    amount: number;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    note?: string;
  },
  token?: string | null
) {
  return apiRequest<PayjnSendMoneyResponse>("/payments/payjn/send", {
    method: "POST",
    ...(token ? { token } : {}),
    body: payload,
  });
}

export function createPayjnTopupOrder(
  token: string,
  payload: {
    market: PayjnMarket;
    tierId: string;
    channel: string;
    customerName?: string;
    customerPhone: string;
    customerEmail?: string;
  }
) {
  return apiRequest<PayjnPayinOrder>("/payments/payjn/topup", {
    method: "POST",
    token,
    body: payload,
  });
}

export interface PayjnPayoutOrder {
  reference: string;
  adminId: string;
  targetUserId: string | null;
  market: PayjnMarket;
  currency: PayjnCurrency;
  amount: number;
  beneficiaryType: "ewallet" | "bank_account";
  beneficiaryChannel: string;
  beneficiaryAccountMasked: string;
  beneficiaryName: string;
  description: string | null;
  providerPayoutId: string | null;
  status: string;
  failureReason: string | null;
  lastCheckedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayjnRecipientUser {
  userId: string;
  username: string;
  displayName: string;
  displayId: string | null;
  customId: string | null;
  countryIso: string | null;
  role: "admin" | "merchant" | "coin_seller" | "user";
}

export interface PayjnBalance {
  market: PayjnMarket;
  currency: PayjnCurrency;
  merchantCode: string;
  available: number;
  frozen: number;
  pending: number;
}

export interface PayjnDailyReport {
  total: number;
  pageNum: number;
  pageSize: number;
  items: Array<{
    reference: string;
    amount: number;
    paidAmount: number;
    fee: number;
    methodCode: string;
    createdAt: string;
    completedAt: string;
  }>;
}

export function fetchPayjnAccess(token: string) {
  return apiRequest<PayjnPortalAccess>("/payments/payjn/me", { token });
}

export function createPayjnPayin(
  token: string,
  payload: {
    market: PayjnMarket;
    channel: string;
    amount: number;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    note?: string;
  }
) {
  return apiRequest<PayjnPayinOrder>("/payments/payjn/payins", {
    method: "POST",
    token,
    body: payload,
  });
}

export function fetchMyPayjnPayins(token: string) {
  return apiRequest<{ orders: PayjnPayinOrder[] }>("/payments/payjn/payins", { token });
}

export function refreshPayjnPayin(token: string, reference: string) {
  return apiRequest<PayjnPayinOrder>(`/payments/payjn/payins/${encodeURIComponent(reference)}`, { token });
}

export function fetchAdminPayjnBalances(token: string) {
  return apiRequest<{ balances: PayjnBalance[] }>("/admin/payments/payjn/balances", { token });
}

export interface AdminUnifiedTransaction {
  reference: string;
  kind: "send_money" | "recharge";
  provider: "payjn" | "cashfree";
  market: "india" | PayjnMarket;
  currency: "INR" | PayjnCurrency;
  channel: string | null;
  amount: number;
  amountReceived: number | null;
  tierId: string | null;
  status: string;
  userId: string;
  senderName: string | null;
  senderDisplayId: string | null;
  payerIdInput: string | null;
  note: string | null;
  reviewReason: string | null;
  createdAt: string;
}

export function fetchAdminUnifiedTransactions(
  token: string,
  params: { kind?: string; market?: string; status?: string; limit?: number } = {}
) {
  const qs = new URLSearchParams();
  if (params.kind) qs.set("kind", params.kind);
  if (params.market) qs.set("market", params.market);
  if (params.status) qs.set("status", params.status);
  if (params.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<{ transactions: AdminUnifiedTransaction[] }>(
    `/admin/payments/payjn/transactions${suffix}`,
    { token }
  );
}

export function fetchAdminPayjnPayins(token: string, params: { market?: string; status?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.market) qs.set("market", params.market);
  if (params.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<{ orders: PayjnPayinOrder[] }>(`/admin/payments/payjn/payins${suffix}`, { token });
}

export function fetchAdminPayjnPayouts(token: string, params: { market?: string; status?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.market) qs.set("market", params.market);
  if (params.status) qs.set("status", params.status);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<{ payouts: PayjnPayoutOrder[] }>(`/admin/payments/payjn/payouts${suffix}`, { token });
}

export function lookupAdminPayjnRecipient(token: string, query: string) {
  return apiRequest<{ users: PayjnRecipientUser[] }>(
    `/admin/payments/payjn/recipient?q=${encodeURIComponent(query.trim())}`,
    { token }
  );
}

export function createAdminPayjnPayout(
  token: string,
  payload: {
    idempotencyKey: string;
    targetUserId?: string;
    market: PayjnMarket;
    beneficiaryType: "ewallet" | "bank_account";
    beneficiaryChannel: string;
    beneficiaryAccount: string;
    beneficiaryName: string;
    customerPhone?: string;
    customerEmail?: string;
    amount: number;
    description?: string;
  }
) {
  return apiRequest<{ replayed: boolean; payout: PayjnPayoutOrder }>("/admin/payments/payjn/payouts", {
    method: "POST",
    token,
    body: payload,
  });
}

export function refreshAdminPayjnPayout(token: string, reference: string) {
  return apiRequest<PayjnPayoutOrder>(`/admin/payments/payjn/payouts/${encodeURIComponent(reference)}`, { token });
}

export function fetchAdminPayjnDailyReport(token: string, market: PayjnMarket, date: string, pageNum = 1) {
  const qs = new URLSearchParams({ market, date, pageNum: String(pageNum) });
  return apiRequest<PayjnDailyReport>(`/admin/payments/payjn/reports/payins?${qs.toString()}`, { token });
}

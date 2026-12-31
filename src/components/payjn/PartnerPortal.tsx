"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  LogIn,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  createAdminPayjnPayout,
  createPayjnPayin,
  fetchAdminPayjnBalances,
  fetchAdminPayjnDailyReport,
  fetchAdminPayjnPayins,
  fetchAdminPayjnPayouts,
  fetchMyPayjnPayins,
  fetchPayjnAccess,
  lookupAdminPayjnRecipient,
  refreshAdminPayjnPayout,
  refreshPayjnPayin,
  type PayjnBalance,
  type PayjnDailyReport,
  type PayjnMarket,
  type PayjnPayinOrder,
  type PayjnPayoutOrder,
  type PayjnPortalAccess,
  type PayjnRecipientUser,
} from "@/lib/payjn";

type TabKey = "payin" | "admin_payout" | "admin_orders" | "admin_report";

const WALLET_LOGOS: Record<string, { src: string; alt: string; accent: string }> = {
  jazzcash: { src: "/payments/jazzcash.png", alt: "JazzCash", accent: "border-red-500/70 bg-red-500/10" },
  jazzbusiness: { src: "/payments/jazzcash.png", alt: "JazzCash Business", accent: "border-red-500/70 bg-red-500/10" },
  easypaisa: { src: "/payments/easypaisa.png", alt: "Easypaisa", accent: "border-emerald-500/70 bg-emerald-500/10" },
  "easypaisa-personnal": { src: "/payments/easypaisa.png", alt: "Easypaisa Personal", accent: "border-emerald-500/70 bg-emerald-500/10" },
  tmfb: { src: "/payments/easypaisa.png", alt: "Easypaisa Bank", accent: "border-emerald-500/70 bg-emerald-500/10" },
  bkash: { src: "/payments/bkash.svg", alt: "bKash", accent: "border-pink-500/70 bg-pink-500/10" },
  bkash_agent: { src: "/payments/bkash.svg", alt: "bKash Agent", accent: "border-pink-500/70 bg-pink-500/10" },
  bkash_personal: { src: "/payments/bkash.svg", alt: "bKash Personal", accent: "border-pink-500/70 bg-pink-500/10" },
  nagad: { src: "/payments/nagad.svg", alt: "Nagad", accent: "border-orange-500/70 bg-orange-500/10" },
  nagad_agent: { src: "/payments/nagad.svg", alt: "Nagad Agent", accent: "border-orange-500/70 bg-orange-500/10" },
  nagad_personal: { src: "/payments/nagad.svg", alt: "Nagad Personal", accent: "border-orange-500/70 bg-orange-500/10" },
  upay: { src: "/payments/upay.svg", alt: "Upay", accent: "border-sky-400/70 bg-sky-500/10" },
};

function getWalletMeta(channel: string | null | undefined) {
  const key = (channel || "").toLowerCase();
  if (WALLET_LOGOS[key]) return WALLET_LOGOS[key];
  if (key.includes("jazz")) return WALLET_LOGOS.jazzcash;
  if (key.includes("easypaisa")) return WALLET_LOGOS.easypaisa;
  if (key.includes("bkash")) return WALLET_LOGOS.bkash;
  if (key.includes("nagad")) return WALLET_LOGOS.nagad;
  if (key.includes("upay")) return WALLET_LOGOS.upay;
  return null;
}

function WalletLogo({
  channel,
  size = "md",
}: {
  channel: string | null | undefined;
  size?: "sm" | "md" | "lg";
}) {
  const meta = getWalletMeta(channel);
  const boxClass =
    size === "lg"
      ? "h-12 w-24 px-2 py-1.5 rounded-xl"
      : size === "sm"
        ? "h-6 w-12 px-1 py-0.5 rounded-md"
        : "h-9 w-20 px-1.5 py-1 rounded-lg";

  if (!meta) {
    return (
      <span className={`inline-flex items-center justify-center bg-zinc-800 border border-white/10 text-zinc-200 ${boxClass}`}>
        <Building2 className={size === "sm" ? "w-3.5 h-3.5" : "w-5 h-5"} />
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center justify-center bg-white shadow-sm shrink-0 overflow-hidden ${boxClass}`}>
      <Image
        src={meta.src}
        alt={meta.alt}
        width={120}
        height={48}
        unoptimized
        className="max-h-full max-w-full w-auto h-auto object-contain"
      />
    </span>
  );
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "succeeded":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    case "awaiting_payment":
    case "queued":
    case "in_transit":
    case "pending_create":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    case "failed":
    case "expired":
      return "bg-red-500/15 text-red-300 border-red-500/30";
    case "needs_review":
    case "unknown":
      return "bg-orange-500/20 text-orange-300 border-orange-500/40";
    default:
      return "bg-zinc-500/15 text-zinc-300 border-zinc-500/30";
  }
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `payout-${crypto.randomUUID()}`;
  }
  return `payout-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function PartnerPortal() {
  const { session, user, openAuthModal, logout } = useAuth();
  const searchParams = useSearchParams();
  const returnedRef = searchParams.get("ref");

  const [access, setAccess] = useState<PayjnPortalAccess | null>(null);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>("payin");

  // Pay-in state
  const [selectedMarket, setSelectedMarket] = useState<PayjnMarket>("pakistan");
  const [selectedChannel, setSelectedChannel] = useState<string>("");
  const [amountInput, setAmountInput] = useState<string>("");
  const [customerNameInput, setCustomerNameInput] = useState<string>("");
  const [customerPhoneInput, setCustomerPhoneInput] = useState<string>("");
  const [customerEmailInput, setCustomerEmailInput] = useState<string>("");
  const [noteInput, setNoteInput] = useState<string>("");
  const [creatingPayin, setCreatingPayin] = useState(false);
  const [payinError, setPayinError] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<PayjnPayinOrder | null>(null);
  const [myOrders, setMyOrders] = useState<PayjnPayinOrder[]>([]);
  const [loadingMyOrders, setLoadingMyOrders] = useState(false);
  const [refreshingRef, setRefreshingRef] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // Admin state
  const [balances, setBalances] = useState<PayjnBalance[]>([]);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const [adminPayins, setAdminPayins] = useState<PayjnPayinOrder[]>([]);
  const [adminPayouts, setAdminPayouts] = useState<PayjnPayoutOrder[]>([]);
  const [adminMarketFilter, setAdminMarketFilter] = useState<string>("");
  const [adminStatusFilter, setAdminStatusFilter] = useState<string>("");
  const [loadingAdminLists, setLoadingAdminLists] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminSuccess, setAdminSuccess] = useState<string | null>(null);

  // Admin payout form
  const [recipientQuery, setRecipientQuery] = useState("");
  const [recipientResults, setRecipientResults] = useState<PayjnRecipientUser[]>([]);
  const [searchingRecipient, setSearchingRecipient] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState<PayjnRecipientUser | null>(null);
  const [payoutMarket, setPayoutMarket] = useState<PayjnMarket>("pakistan");
  const [payoutType, setPayoutType] = useState<"ewallet" | "bank_account">("ewallet");
  const [payoutChannel, setPayoutChannel] = useState<string>("jazzcash");
  const [payoutAccount, setPayoutAccount] = useState("");
  const [payoutName, setPayoutName] = useState("");
  const [payoutPhone, setPayoutPhone] = useState("");
  const [payoutEmail, setPayoutEmail] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutDescription, setPayoutDescription] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [payoutIdempotencyKey, setPayoutIdempotencyKey] = useState("");
  const [submittingPayout, setSubmittingPayout] = useState(false);

  // Admin daily report
  const [reportMarket, setReportMarket] = useState<PayjnMarket>("pakistan");
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState<PayjnDailyReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const token = session?.accessToken ?? null;

  const loadAccess = useCallback(async () => {
    if (!token) {
      setAccess(null);
      return;
    }
    setLoadingAccess(true);
    setAccessError(null);
    try {
      const data = await fetchPayjnAccess(token);
      setAccess(data);
      if (data.markets.length > 0) {
        const firstMarket = data.markets[0];
        setSelectedMarket(firstMarket.market);
        const firstChannel = firstMarket.payinChannels.find((c) => c.available)?.channel ?? firstMarket.payinChannels[0]?.channel ?? "";
        setSelectedChannel(firstChannel);
      }
      if (data.allowed) {
        setLoadingMyOrders(true);
        try {
          const hist = await fetchMyPayjnPayins(token);
          setMyOrders(hist.orders);
        } catch (err) {
          setPayinError((err as Error).message);
        } finally {
          setLoadingMyOrders(false);
        }
      }
    } catch (err) {
      setAccessError((err as Error).message);
      setAccess(null);
    } finally {
      setLoadingAccess(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let ignore = false;
    Promise.resolve().then(async () => {
      if (ignore) return;
      await loadAccess();
    });
    return () => {
      ignore = true;
    };
  }, [token, loadAccess]);

  // Auto-refresh returned reference once when coming back from PAYJN hosted checkout
  useEffect(() => {
    if (!token || !access?.allowed || !returnedRef) return;
    let ignore = false;
    refreshPayjnPayin(token, returnedRef)
      .then((order) => {
        if (!ignore) {
          setActiveOrder(order);
          setMyOrders((prev) => [order, ...prev.filter((o) => o.reference !== order.reference)]);
        }
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [token, access?.allowed, returnedRef]);

  const currentMarketInfo = useMemo(
    () => access?.markets.find((m) => m.market === selectedMarket) ?? null,
    [access, selectedMarket]
  );

  const payoutMarketInfo = useMemo(
    () => access?.markets.find((m) => m.market === payoutMarket) ?? null,
    [access, payoutMarket]
  );

  const handleCopyRef = (reference: string) => {
    try {
      void navigator.clipboard.writeText(reference);
      setCopiedRef(reference);
      setTimeout(() => setCopiedRef((cur) => (cur === reference ? null : cur)), 1500);
    } catch {}
  };

  const handleMarketSwitch = (m: PayjnMarket) => {
    setSelectedMarket(m);
    const info = access?.markets.find((x) => x.market === m);
    const firstAvail = info?.payinChannels.find((c) => c.available)?.channel ?? info?.payinChannels[0]?.channel ?? "";
    setSelectedChannel(firstAvail);
    setPayinError(null);
  };

  const handleCreatePayin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !currentMarketInfo) return;
    setPayinError(null);
    const amountNum = Number(amountInput.trim());
    if (!Number.isSafeInteger(amountNum) || amountNum <= 0) {
      setPayinError("Please enter a valid whole number amount.");
      return;
    }

    setCreatingPayin(true);
    try {
      const order = await createPayjnPayin(token, {
        market: currentMarketInfo.market,
        channel: selectedChannel,
        amount: amountNum,
        customerName: (customerNameInput.trim() || user?.displayName || user?.username || "").trim(),
        customerPhone: customerPhoneInput.trim(),
        customerEmail: customerEmailInput.trim() || undefined,
        note: noteInput.trim() || undefined,
      });
      setActiveOrder(order);
      setMyOrders((prev) => [order, ...prev.filter((o) => o.reference !== order.reference)]);
      setAmountInput("");
      setNoteInput("");
      if (order.checkoutUrl) {
        window.open(order.checkoutUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      setPayinError((err as Error).message);
      // Reload order list so any `unknown` / `failed` reference is immediately visible for safe lookup
      fetchMyPayjnPayins(token)
        .then((res) => setMyOrders(res.orders))
        .catch(() => {});
    } finally {
      setCreatingPayin(false);
    }
  };

  const handleRefreshPayin = async (reference: string, adminView = false) => {
    if (!token) return;
    setRefreshingRef(reference);
    setPayinError(null);
    setAdminError(null);
    try {
      const updated = await refreshPayjnPayin(token, reference);
      if (activeOrder?.reference === reference) setActiveOrder(updated);
      setMyOrders((prev) => prev.map((o) => (o.reference === reference ? updated : o)));
      if (adminView) setAdminPayins((prev) => prev.map((o) => (o.reference === reference ? updated : o)));
    } catch (err) {
      const msg = (err as Error).message;
      if (adminView) setAdminError(msg);
      else setPayinError(msg);
    } finally {
      setRefreshingRef(null);
    }
  };

  const loadAdminOverview = useCallback(async () => {
    if (!token || !access?.canPayout) return;
    setAdminError(null);
    setLoadingAdminLists(true);
    try {
      const [payinsRes, payoutsRes] = await Promise.all([
        fetchAdminPayjnPayins(token, { market: adminMarketFilter || undefined, status: adminStatusFilter || undefined }),
        fetchAdminPayjnPayouts(token, { market: adminMarketFilter || undefined, status: adminStatusFilter || undefined }),
      ]);
      setAdminPayins(payinsRes.orders);
      setAdminPayouts(payoutsRes.payouts);
    } catch (err) {
      setAdminError((err as Error).message);
    } finally {
      setLoadingAdminLists(false);
    }
  }, [token, access?.canPayout, adminMarketFilter, adminStatusFilter]);

  const canPayout = Boolean(access?.canPayout);
  const payjnConfigured = Boolean(access?.configured);

  const loadBalances = useCallback(async () => {
    if (!token || !canPayout || !payjnConfigured) return;
    setLoadingBalances(true);
    try {
      const res = await fetchAdminPayjnBalances(token);
      setBalances(res.balances);
    } catch (err) {
      setAdminError((err as Error).message);
    } finally {
      setLoadingBalances(false);
    }
  }, [token, canPayout, payjnConfigured]);

  useEffect(() => {
    let ignore = false;
    Promise.resolve().then(() => {
      if (ignore) return;
      if (activeTab === "admin_orders" && canPayout) {
        void loadAdminOverview();
        void loadBalances();
      } else if (activeTab === "admin_payout" && canPayout && payjnConfigured) {
        void loadBalances();
      }
    });
    return () => {
      ignore = true;
    };
  }, [activeTab, canPayout, payjnConfigured, loadAdminOverview, loadBalances]);

  const handlePayoutMarketChange = (m: PayjnMarket) => {
    setPayoutMarket(m);
    const info = access?.markets.find((x) => x.market === m);
    if (!info?.payoutBankSupported) {
      setPayoutType("ewallet");
    }
    setPayoutChannel(info?.payoutEwalletChannels[0]?.channel ?? "");
  };

  const handleSearchRecipient = async () => {
    if (!token || !recipientQuery.trim()) return;
    setSearchingRecipient(true);
    setAdminError(null);
    try {
      const res = await lookupAdminPayjnRecipient(token, recipientQuery);
      setRecipientResults(res.users);
    } catch (err) {
      setAdminError((err as Error).message);
    } finally {
      setSearchingRecipient(false);
    }
  };

  const handleOpenPayoutConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setAdminSuccess(null);
    const amt = Number(payoutAmount.trim());
    if (!Number.isSafeInteger(amt) || amt <= 0) {
      setAdminError("Enter a valid whole number payout amount.");
      return;
    }
    if (!payoutChannel.trim()) {
      setAdminError("Select a payout channel.");
      return;
    }
    if (payoutAccount.trim().length < 4) {
      setAdminError("Enter a valid wallet or bank account number.");
      return;
    }
    if (payoutName.trim().length < 2) {
      setAdminError("Enter the beneficiary account holder name.");
      return;
    }
    setPayoutIdempotencyKey(makeIdempotencyKey());
    setConfirmOpen(true);
  };

  const handleConfirmPayout = async () => {
    if (!token) return;
    setSubmittingPayout(true);
    setAdminError(null);
    try {
      const res = await createAdminPayjnPayout(token, {
        idempotencyKey: payoutIdempotencyKey,
        targetUserId: selectedRecipient?.userId,
        market: payoutMarket,
        beneficiaryType: payoutType,
        beneficiaryChannel: payoutChannel,
        beneficiaryAccount: payoutAccount.trim(),
        beneficiaryName: payoutName.trim(),
        customerPhone: payoutPhone.trim() || undefined,
        customerEmail: payoutEmail.trim() || undefined,
        amount: Number(payoutAmount.trim()),
        description: payoutDescription.trim() || undefined,
      });
      setConfirmOpen(false);
      setAdminSuccess(
        res.replayed
          ? `Payout ${res.payout.reference} was already submitted (status: ${res.payout.status}).`
          : `Payout ${res.payout.reference} submitted (status: ${res.payout.status}). Wait for final confirmation.`
      );
      setPayoutAccount("");
      setPayoutAmount("");
      setPayoutDescription("");
      setPayoutName("");
      setPayoutPhone("");
      setPayoutEmail("");
      setSelectedRecipient(null);
      setRecipientResults([]);
      void loadBalances();
      void loadAdminOverview();
    } catch (err) {
      setConfirmOpen(false);
      setAdminError((err as Error).message);
      void loadAdminOverview();
    } finally {
      setSubmittingPayout(false);
    }
  };

  const handleRefreshPayout = async (reference: string) => {
    if (!token) return;
    setRefreshingRef(reference);
    setAdminError(null);
    try {
      const updated = await refreshAdminPayjnPayout(token, reference);
      setAdminPayouts((prev) => prev.map((p) => (p.reference === reference ? updated : p)));
    } catch (err) {
      setAdminError((err as Error).message);
    } finally {
      setRefreshingRef(null);
    }
  };

  const handleLoadReport = async () => {
    if (!token) return;
    setLoadingReport(true);
    setAdminError(null);
    try {
      const data = await fetchAdminPayjnDailyReport(token, reportMarket, reportDate);
      setReport(data);
    } catch (err) {
      setAdminError((err as Error).message);
    } finally {
      setLoadingReport(false);
    }
  };

  // --- Gate 1: Not signed in ---
  if (!session) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-8 backdrop-blur-xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center mb-4">
            <Wallet className="w-7 h-7 text-purple-300" />
          </div>
          <h2 className="text-xl font-bold text-white">Partner &amp; Admin Payment Portal</h2>
          <p className="text-sm text-zinc-400 mt-2">
            Sign in with your authorized Merchant, Coin Seller, or Admin Gappey account to continue.
          </p>
          <button
            type="button"
            onClick={() => openAuthModal("login")}
            className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-pink-500 text-black font-bold text-sm hover:opacity-95 transition-opacity"
          >
            <LogIn className="w-4 h-4" />
            Sign In
          </button>
        </div>
      </div>
    );
  }

  // --- Gate 2: Loading access from server ---
  if (loadingAccess) {
    return (
      <div className="flex items-center justify-center py-24 text-zinc-400 gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
        <span className="text-sm">Verifying portal access...</span>
      </div>
    );
  }

  // --- Gate 3: Error or unauthorized ---
  if (accessError || !access?.allowed) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center">
        <div className="rounded-3xl bg-zinc-900/70 border border-red-500/30 p-8 backdrop-blur-xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mb-4">
            <ShieldAlert className="w-7 h-7 text-red-400" />
          </div>
          <h2 className="text-xl font-bold text-white">Access Restricted</h2>
          <p className="text-sm text-zinc-400 mt-2">
            {accessError || "This portal is restricted to authorized Gappey Merchants, Coin Sellers, and Admins."}
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-6 px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-zinc-200"
          >
            Switch Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 pb-20 space-y-6">
      {/* Status Header */}
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <div className="text-sm font-bold text-white">
              {user?.displayName || user?.username || session.userId}
              <span className="ml-2 text-[11px] uppercase px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                {access.role?.replace("_", " ")}
              </span>
            </div>
            <div className="text-xs text-zinc-400">
              Region: {access.countryIso || "Unknown"} · Available markets:{" "}
              {access.allowedMarkets.length > 0 ? access.allowedMarkets.map((m) => m.toUpperCase()).join(", ") : "None"}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="text-xs px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300"
        >
          Sign Out
        </button>
      </div>

      {/* Config warning banner if PAYJN env vars are not live yet */}
      {!access.configured && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-start gap-3 text-amber-200 text-xs sm:text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
          <div>
            <div className="font-bold">PAYJN gateway is not active yet</div>
            <p className="text-amber-200/80 mt-0.5">
              Set <code className="font-mono">PAYJN_ENABLED=true</code>,{" "}
              <code className="font-mono">PAYJN_API_HOST</code>,{" "}
              <code className="font-mono">PAYJN_BD_MERCHANT_CODE</code> /{" "}
              <code className="font-mono">PAYJN_PK_MERCHANT_CODE</code>,{" "}
              <code className="font-mono">PAYJN_MERCHANT_PRIVATE_KEY</code>, and{" "}
              <code className="font-mono">PAYJN_PLATFORM_PUBLIC_KEY</code> on the backend.
            </p>
          </div>
        </div>
      )}

      {/* Navigation tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("payin")}
          className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
            activeTab === "payin"
              ? "bg-amber-400/20 text-amber-200 border-amber-400/40"
              : "bg-zinc-900/60 text-zinc-400 border-white/10 hover:text-white"
          }`}
        >
          Send Payment (Pay-In)
        </button>
        {access.canPayout && (
          <>
            <button
              type="button"
              onClick={() => setActiveTab("admin_payout")}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
                activeTab === "admin_payout"
                  ? "bg-pink-500/20 text-pink-200 border-pink-500/40"
                  : "bg-zinc-900/60 text-zinc-400 border-white/10 hover:text-white"
              }`}
            >
              Admin Payout
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("admin_orders")}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
                activeTab === "admin_orders"
                  ? "bg-purple-500/20 text-purple-200 border-purple-500/40"
                  : "bg-zinc-900/60 text-zinc-400 border-white/10 hover:text-white"
              }`}
            >
              All Pay-ins &amp; Payouts
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("admin_report")}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
                activeTab === "admin_report"
                  ? "bg-emerald-500/20 text-emerald-200 border-emerald-500/40"
                  : "bg-zinc-900/60 text-zinc-400 border-white/10 hover:text-white"
              }`}
            >
              Daily Reconciliation
            </button>
          </>
        )}
      </div>

      {/* TAB 1: Regional Pay-In */}
      {activeTab === "payin" && (
        <div className="space-y-6">
          {access.markets.length === 0 ? (
            <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-8 text-center">
              <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-3" />
              <h3 className="text-lg font-bold text-white">Region Not Available</h3>
              <p className="text-sm text-zinc-400 mt-1">
                PAYJN payments are currently enabled only for Pakistan (PKR) and Bangladesh (BDT) accounts.
                Your account region is set to <span className="text-white font-semibold">{access.countryIso || "Unset"}</span>.
              </p>
            </div>
          ) : (
            <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    {currentMarketInfo?.label} Payment ({currentMarketInfo?.currency})
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Payments are verified server-side. Credits are added manually by Gappey Admin after confirmation.
                  </p>
                </div>
                {access.markets.length > 1 && (
                  <div className="flex gap-2">
                    {access.markets.map((m) => (
                      <button
                        key={m.market}
                        type="button"
                        onClick={() => handleMarketSwitch(m.market)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                          selectedMarket === m.market
                            ? "bg-amber-400 text-black border-amber-400"
                            : "bg-black/40 text-zinc-300 border-white/10"
                        }`}
                      >
                        {m.label} ({m.currency})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {currentMarketInfo && (
                <form onSubmit={handleCreatePayin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-2">Choose Wallet</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {currentMarketInfo.payinChannels.map((c) => {
                        const selected = selectedChannel === c.channel;
                        const accent = getWalletMeta(c.channel)?.accent ?? "border-amber-400 bg-amber-400/15";
                        return (
                          <button
                            key={c.channel}
                            type="button"
                            disabled={!c.available}
                            onClick={() => setSelectedChannel(c.channel)}
                            className={`relative p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 ${
                              !c.available
                                ? "opacity-40 cursor-not-allowed bg-black/30 border-white/10"
                                : selected
                                  ? `${accent} ring-1 ring-white/20 text-white`
                                  : "bg-black/40 border-white/10 text-zinc-300 hover:border-white/25"
                            }`}
                          >
                            <WalletLogo channel={c.channel} size="lg" />
                            <div className="min-w-0">
                              <div className="font-bold text-sm truncate">{c.displayName}</div>
                              <div className="text-[11px] text-zinc-400 mt-0.5">
                                {c.available
                                  ? `${c.minAmount.toLocaleString()} – ${c.maxAmount.toLocaleString()} ${currentMarketInfo.currency}`
                                  : "Unavailable"}
                              </div>
                            </div>
                            {selected && c.available && (
                              <span className="absolute top-2 right-2 w-5 h-5 rounded-full bg-white text-black flex items-center justify-center">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                        Amount ({currentMarketInfo.currency})
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={currentMarketInfo.minAmount}
                        max={currentMarketInfo.maxAmount}
                        step={1}
                        required
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        placeholder={`e.g. 1500`}
                        className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                        Wallet Mobile Number *
                      </label>
                      <input
                        type="tel"
                        required
                        value={customerPhoneInput}
                        onChange={(e) => setCustomerPhoneInput(e.target.value)}
                        placeholder={currentMarketInfo.phoneHint}
                        className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={customerNameInput}
                        onChange={(e) => setCustomerNameInput(e.target.value)}
                        placeholder={user?.displayName || user?.username || "Account holder name"}
                        className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                        Email (uses account email if blank)
                      </label>
                      <input
                        type="email"
                        value={customerEmailInput}
                        onChange={(e) => setCustomerEmailInput(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                      Reference Note (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Optional message for admin"
                      className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {payinError && (
                    <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-300">
                      {payinError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={creatingPayin || !access.configured}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-400 to-pink-500 text-black font-bold text-sm disabled:opacity-40"
                  >
                    {creatingPayin ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUpRight className="w-4 h-4" />}
                    {creatingPayin ? "Creating Order..." : `Pay ${amountInput ? `${amountInput} ${currentMarketInfo.currency}` : "Now"}`}
                  </button>
                </form>
              )}

              {activeOrder && (
                <div className="rounded-2xl bg-black/50 border border-white/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
                      <span>{activeOrder.reference}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyRef(activeOrder.reference)}
                        className="text-zinc-400 hover:text-white"
                        title="Copy reference"
                      >
                        {copiedRef === activeOrder.reference ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <span className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${statusBadgeClass(activeOrder.status)}`}>
                      {activeOrder.status.replace("_", " ")}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <WalletLogo channel={activeOrder.channel} size="md" />
                    <div className="text-sm text-white font-bold">
                      {activeOrder.amount.toLocaleString()} {activeOrder.currency}
                      {activeOrder.channel ? ` via ${activeOrder.channel.toUpperCase()}` : ""}
                    </div>
                  </div>
                  {activeOrder.qrContent && (
                    <div className="text-xs text-zinc-400 break-all bg-zinc-900 p-2 rounded-lg font-mono">
                      QR Payload: {activeOrder.qrContent}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {activeOrder.checkoutUrl && activeOrder.status === "awaiting_payment" && (
                      <a
                        href={activeOrder.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-black text-xs font-bold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open Hosted Checkout
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleRefreshPayin(activeOrder.reference)}
                      disabled={refreshingRef === activeOrder.reference}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingRef === activeOrder.reference ? "animate-spin" : ""}`} />
                      Refresh Status
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* My order history */}
          <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                Your Payment History
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (!token) return;
                  setLoadingMyOrders(true);
                  fetchMyPayjnPayins(token)
                    .then((res) => setMyOrders(res.orders))
                    .catch((e) => setPayinError((e as Error).message))
                    .finally(() => setLoadingMyOrders(false));
                }}
                className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMyOrders ? "animate-spin" : ""}`} />
                Reload
              </button>
            </div>
            {myOrders.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">No payments yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-zinc-500 border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-3">Reference</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Channel</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Created</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-zinc-200">
                    {myOrders.map((o) => (
                      <tr key={o.reference}>
                        <td className="py-2.5 pr-3 font-mono">{o.reference}</td>
                        <td className="py-2.5 pr-3 font-bold">
                          {o.amount.toLocaleString()} {o.currency}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2">
                            <WalletLogo channel={o.channel} size="sm" />
                            <span className="uppercase">{o.channel || "Hosted"}</span>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClass(o.status)}`}>
                            {o.status.replace("_", " ")}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-zinc-400">{formatDate(o.createdAt)}</td>
                        <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                          {o.checkoutUrl && o.status === "awaiting_payment" && (
                            <a
                              href={o.checkoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-amber-400 hover:underline font-semibold"
                            >
                              Pay
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRefreshPayin(o.reference)}
                            disabled={refreshingRef === o.reference}
                            className="text-purple-300 hover:text-white font-semibold"
                          >
                            {refreshingRef === o.reference ? "Checking..." : "Refresh"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Admin Payout */}
      {activeTab === "admin_payout" && access.canPayout && (
        <div className="space-y-6">
          {/* Balances Strip */}
          <div className="grid sm:grid-cols-2 gap-4">
            {balances.length > 0 ? (
              balances.map((b) => (
                <div key={b.merchantCode} className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-zinc-400">
                      Available PAYJN {b.currency} · Merchant #{b.merchantCode}
                    </div>
                    <div className="text-xl font-black text-white mt-0.5">
                      {b.available.toLocaleString()} {b.currency}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Settling: {b.pending.toLocaleString()} · Frozen: {b.frozen.toLocaleString()} {b.currency}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadBalances()}
                    className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300"
                    title="Refresh balance"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingBalances ? "animate-spin" : ""}`} />
                  </button>
                </div>
              ))
            ) : (
              <div className="sm:col-span-2 rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex items-center justify-between text-xs text-zinc-400">
                <span>PAYJN balances will appear here once gateway credentials are active.</span>
                <button type="button" onClick={() => void loadBalances()} className="text-purple-300 hover:text-white">
                  Retry
                </button>
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Send className="w-5 h-5 text-pink-400" />
                Send Admin Payout
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                All payouts are audited and protected by an idempotency key. Never resend after a timeout — check status first.
              </p>
            </div>

            {/* Optional Gappey User Lookup */}
            <div className="space-y-2 p-4 rounded-2xl bg-black/40 border border-white/10">
              <label className="block text-xs font-semibold text-zinc-300">
                Link Gappey User (ID, Display ID, Custom ID, or Username)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={recipientQuery}
                  onChange={(e) => setRecipientQuery(e.target.value)}
                  placeholder="Enter user ID or username"
                  className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-sm text-white focus:outline-none focus:border-pink-400"
                />
                <button
                  type="button"
                  onClick={() => void handleSearchRecipient()}
                  disabled={searchingRecipient}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5"
                >
                  {searchingRecipient ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  Find
                </button>
              </div>
              {recipientResults.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {recipientResults.map((u) => (
                    <button
                      key={u.userId}
                      type="button"
                      onClick={() => {
                        setSelectedRecipient(u);
                        if (u.countryIso === "BD") handlePayoutMarketChange("bangladesh");
                        else if (u.countryIso === "PK") handlePayoutMarketChange("pakistan");
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between ${
                        selectedRecipient?.userId === u.userId
                          ? "bg-pink-500/15 border-pink-400 text-white"
                          : "bg-zinc-900/60 border-white/10 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      <span>
                        <strong className="text-white">{u.displayName}</strong> ({u.displayId || u.username}) · {u.role}
                      </span>
                      <span className="text-zinc-400">{u.countryIso || "—"}</span>
                    </button>
                  ))}
                </div>
              )}
              {selectedRecipient && (
                <div className="text-xs text-emerald-300 pt-1">
                  Linked user: <strong>{selectedRecipient.displayName}</strong> ({selectedRecipient.userId})
                </div>
              )}
            </div>

            <form onSubmit={handleOpenPayoutConfirm} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Market</label>
                  <select
                    value={payoutMarket}
                    onChange={(e) => handlePayoutMarketChange(e.target.value as PayjnMarket)}
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  >
                    <option value="pakistan">Pakistan (PKR)</option>
                    <option value="bangladesh">Bangladesh (BDT)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Destination Type</label>
                  <select
                    value={payoutType}
                    onChange={(e) => {
                      const next = e.target.value as "ewallet" | "bank_account";
                      setPayoutType(next);
                      if (next === "ewallet") {
                        setPayoutChannel(payoutMarketInfo?.payoutEwalletChannels[0]?.channel ?? "");
                      } else {
                        setPayoutChannel(payoutMarketInfo?.payoutBankChannels[0]?.channel ?? "");
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  >
                    <option value="ewallet">E-Wallet</option>
                    {payoutMarketInfo?.payoutBankSupported && <option value="bank_account">Bank Account</option>}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-2">
                  {payoutType === "ewallet" ? "Choose Destination Wallet" : "Choose Pakistani Bank"}
                </label>
                {payoutType === "ewallet" ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {(payoutMarketInfo?.payoutEwalletChannels ?? []).map((c) => {
                      const selected = payoutChannel === c.channel;
                      const accent = getWalletMeta(c.channel)?.accent ?? "border-pink-400 bg-pink-500/15";
                      return (
                        <button
                          key={c.channel}
                          type="button"
                          onClick={() => setPayoutChannel(c.channel)}
                          className={`relative p-3 rounded-xl border flex items-center gap-2.5 text-left transition-all ${
                            selected
                              ? `${accent} ring-1 ring-white/20 text-white`
                              : "bg-black/40 border-white/10 text-zinc-300 hover:border-white/25"
                          }`}
                        >
                          <WalletLogo channel={c.channel} size="md" />
                          <span className="text-xs font-bold truncate">{c.displayName}</span>
                          {selected && (
                            <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-white text-black flex items-center justify-center">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <select
                    value={payoutChannel}
                    onChange={(e) => setPayoutChannel(e.target.value)}
                    className="w-full sm:w-80 px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  >
                    {(payoutMarketInfo?.payoutBankChannels ?? []).map((c) => (
                      <option key={c.channel} value={c.channel}>
                        {c.displayName}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Wallet / Bank Account Number
                  </label>
                  <input
                    type="text"
                    required
                    value={payoutAccount}
                    onChange={(e) => setPayoutAccount(e.target.value)}
                    placeholder="e.g. 017xxxxxxxx or 0300xxxxxxx"
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Account Holder Name</label>
                  <input
                    type="text"
                    required
                    value={payoutName}
                    onChange={(e) => setPayoutName(e.target.value)}
                    placeholder="Full name registered on wallet/bank"
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Recipient Mobile (defaults to wallet no.)
                  </label>
                  <input
                    type="tel"
                    value={payoutPhone}
                    onChange={(e) => setPayoutPhone(e.target.value)}
                    placeholder={payoutMarketInfo?.phoneHint || "Mobile number"}
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Recipient Email (uses linked user/admin if blank)
                  </label>
                  <input
                    type="email"
                    value={payoutEmail}
                    onChange={(e) => setPayoutEmail(e.target.value)}
                    placeholder="recipient@example.com"
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Amount ({payoutMarketInfo?.currency})
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={payoutMarketInfo?.minAmount ?? 100}
                    max={payoutMarketInfo?.maxAmount ?? 500000}
                    step={1}
                    required
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    placeholder="e.g. 2000"
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Description (optional)</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={payoutDescription}
                    onChange={(e) => setPayoutDescription(e.target.value)}
                    placeholder="Settlement note"
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  />
                </div>
              </div>

              {adminError && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-300">
                  {adminError}
                </div>
              )}
              {adminSuccess && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{adminSuccess}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!access.configured}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white font-bold text-sm disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
                Review &amp; Send Payout
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: Admin All Pay-ins & Payouts */}
      {activeTab === "admin_orders" && access.canPayout && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={adminMarketFilter}
              onChange={(e) => setAdminMarketFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-xs text-white"
            >
              <option value="">All Markets</option>
              <option value="pakistan">Pakistan (PKR)</option>
              <option value="bangladesh">Bangladesh (BDT)</option>
            </select>
            <select
              value={adminStatusFilter}
              onChange={(e) => setAdminStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-xs text-white"
            >
              <option value="">All Statuses</option>
              <option value="awaiting_payment">Awaiting Payment</option>
              <option value="queued">Queued</option>
              <option value="in_transit">In Transit</option>
              <option value="succeeded">Succeeded</option>
              <option value="failed">Failed</option>
              <option value="expired">Expired</option>
              <option value="unknown">Unknown</option>
              <option value="needs_review">Needs Review</option>
            </select>
            <button
              type="button"
              onClick={() => void loadAdminOverview()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAdminLists ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {adminError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-300">
              {adminError}
            </div>
          )}

          {/* Pay-ins table */}
          <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6">
            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-amber-400" />
              All Pay-ins ({adminPayins.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-500 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">User ID</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Channel</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Note / Review</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-zinc-200">
                  {adminPayins.map((o) => (
                    <tr key={o.reference}>
                      <td className="py-2.5 pr-3 font-mono">{o.reference}</td>
                      <td className="py-2.5 pr-3 font-mono text-zinc-400">{o.userId}</td>
                      <td className="py-2.5 pr-3 font-bold">
                        {o.amount.toLocaleString()} {o.currency}
                      </td>
                      <td className="py-2.5 pr-3 uppercase">{o.channel || "Hosted"}</td>
                      <td className="py-2.5 pr-3">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClass(o.status)}`}>
                          {o.status.replace("_", " ")}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-400 max-w-[200px] truncate">
                        {o.reviewReason || o.note || "—"}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleRefreshPayin(o.reference, true)}
                          disabled={refreshingRef === o.reference}
                          className="text-purple-300 hover:text-white font-semibold"
                        >
                          {refreshingRef === o.reference ? "Checking..." : "Lookup"}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {adminPayins.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-zinc-500">
                        No pay-in orders found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payouts table */}
          <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6">
            <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
              <Send className="w-4 h-4 text-pink-400" />
              All Payouts ({adminPayouts.length})
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-500 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">Target User</th>
                    <th className="py-2 pr-3">Recipient</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-zinc-200">
                  {adminPayouts.map((p) => (
                    <tr key={p.reference}>
                      <td className="py-2.5 pr-3 font-mono">{p.reference}</td>
                      <td className="py-2.5 pr-3 font-mono text-zinc-400">{p.targetUserId || "—"}</td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <WalletLogo channel={p.beneficiaryChannel} size="sm" />
                          <div>
                            <div className="font-semibold text-white">{p.beneficiaryName}</div>
                            <div className="text-[11px] text-zinc-400 uppercase">
                              {p.beneficiaryChannel} · {p.beneficiaryAccountMasked}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-bold">
                        {p.amount.toLocaleString()} {p.currency}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClass(p.status)}`}>
                          {p.status.replace("_", " ")}
                        </span>
                        {p.failureReason && (
                          <div className="text-[10px] text-red-300 mt-0.5 max-w-[180px] truncate">{p.failureReason}</div>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => void handleRefreshPayout(p.reference)}
                          disabled={refreshingRef === p.reference}
                          className="text-purple-300 hover:text-white font-semibold"
                        >
                          {refreshingRef === p.reference ? "Checking..." : "Lookup"}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {adminPayouts.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-zinc-500">
                        No payout orders found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Daily Reconciliation */}
      {activeTab === "admin_report" && access.canPayout && (
        <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Market</label>
              <select
                value={reportMarket}
                onChange={(e) => setReportMarket(e.target.value as PayjnMarket)}
                className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
              >
                <option value="pakistan">Pakistan (PKR)</option>
                <option value="bangladesh">Bangladesh (BDT)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">UTC Date</label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleLoadReport()}
              disabled={loadingReport || !access.configured}
              className="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs font-bold disabled:opacity-40"
            >
              {loadingReport ? "Loading..." : "Load Successful Pay-ins"}
            </button>
          </div>
          {adminError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-300">
              {adminError}
            </div>
          )}
          {report && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-500 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Reference</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2 pr-3">Paid</th>
                    <th className="py-2 pr-3">Fee</th>
                    <th className="py-2">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-zinc-200">
                  {report.items.map((r) => (
                    <tr key={r.reference}>
                      <td className="py-2 pr-3 font-mono">{r.reference}</td>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2">
                          <WalletLogo channel={r.methodCode} size="sm" />
                          <span>{r.methodCode}</span>
                        </div>
                      </td>
                      <td className="py-2 pr-3 font-bold">{r.amount.toLocaleString()}</td>
                      <td className="py-2 pr-3">{r.paidAmount.toLocaleString()}</td>
                      <td className="py-2 pr-3 text-zinc-400">{r.fee.toLocaleString()}</td>
                      <td className="py-2 text-zinc-400">{r.completedAt || "—"}</td>
                    </tr>
                  ))}
                  {report.items.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-zinc-500">
                        No completed pay-ins reported for {reportDate}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Two-step payout confirmation modal (conditionally mounted) */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#11101d] border border-pink-500/40 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Confirm Payout</h3>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-2xl bg-black/50 border border-white/10 p-4 text-xs space-y-2 text-zinc-300">
              <div className="flex justify-between">
                <span className="text-zinc-500">Amount</span>
                <span className="text-white font-bold text-sm">
                  {Number(payoutAmount).toLocaleString()} {payoutMarketInfo?.currency}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Market / Type</span>
                <span className="uppercase">{payoutMarket} · {payoutType.replace("_", " ")}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-zinc-500">Channel</span>
                <div className="flex items-center gap-2">
                  <WalletLogo channel={payoutChannel} size="sm" />
                  <span className="uppercase">{payoutChannel}</span>
                </div>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Account / Wallet</span>
                <span className="font-mono text-white">{payoutAccount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Holder Name</span>
                <span className="text-white">{payoutName}</span>
              </div>
              {selectedRecipient && (
                <div className="flex justify-between">
                  <span className="text-zinc-500">Gappey User</span>
                  <span>{selectedRecipient.displayName}</span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-amber-300">
              Double-check the wallet/bank number and holder name. Payouts cannot be automatically reversed once delivered.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={submittingPayout}
                className="px-4 py-2.5 rounded-xl bg-white/10 text-xs font-semibold text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmPayout()}
                disabled={submittingPayout}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-pink-500 hover:bg-pink-400 text-white text-xs font-bold disabled:opacity-50"
              >
                {submittingPayout && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {submittingPayout ? "Sending..." : "Confirm & Send Payout"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

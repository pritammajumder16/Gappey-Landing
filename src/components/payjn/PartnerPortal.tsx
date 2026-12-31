"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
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
  CreditCard,
  ExternalLink,
  Loader2,
  LogIn,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { verifyCashfreePayment } from "@/lib/api";
import { initiateCashfreeCheckout } from "@/lib/cashfree";
import {
  createAdminPayjnPayout,
  createPublicSendMoneyOrder,
  fetchAdminPayjnBalances,
  fetchAdminPayjnDailyReport,
  fetchAdminPayjnPayouts,
  fetchAdminUnifiedTransactions,
  fetchMyPayjnPayins,
  fetchPayjnAccess,
  fetchPublicPayjnMarkets,
  lookupAdminPayjnRecipient,
  lookupPublicPayjnPayer,
  refreshAdminPayjnPayout,
  refreshPayjnPayin,
  type AdminUnifiedTransaction,
  type PayjnBalance,
  type PayjnDailyReport,
  type PayjnMarket,
  type PayjnMarketInfo,
  type PayjnPayerPreview,
  type PayjnPayinOrder,
  type PayjnPayoutOrder,
  type PayjnPortalAccess,
  type PayjnPublicMarketsResponse,
  type PayjnRecipientUser,
  type PayjnSendMoneyResponse,
} from "@/lib/payjn";

type TabKey = "send" | "admin_payout" | "admin_orders" | "admin_report";
type SendMarket = "india" | "bangladesh" | "pakistan";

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
    case "paid":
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
  const returnedOrderId = searchParams.get("order_id");
  const returnedMarket = searchParams.get("market");

  const token = session?.accessToken ?? null;

  // Public markets info (available without login)
  const [publicMarkets, setPublicMarkets] = useState<PayjnPublicMarketsResponse | null>(null);
  const [loadingMarkets, setLoadingMarkets] = useState(true);

  // Logged-in user access (for Admin tabs)
  const [access, setAccess] = useState<PayjnPortalAccess | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("send");

  // Send Money state (public: India, Bangladesh, Pakistan)
  const [sendMarket, setSendMarket] = useState<SendMarket>(() => {
    if (returnedMarket === "bangladesh" || returnedMarket === "pakistan" || returnedMarket === "india") {
      return returnedMarket;
    }
    return "india";
  });
  const [selectedChannel, setSelectedChannel] = useState<string>("");
  const [amountInput, setAmountInput] = useState<string>("");
  const [customerNameInput, setCustomerNameInput] = useState<string>("");
  const [customerPhoneInput, setCustomerPhoneInput] = useState<string>("");
  const [customerEmailInput, setCustomerEmailInput] = useState<string>("");
  const [noteInput, setNoteInput] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendResult, setSendResult] = useState<PayjnSendMoneyResponse | null>(null);
  const [cashfreeReturnMsg, setCashfreeReturnMsg] = useState<string | null>(null);

  // Unauthenticated merchant-style Gappey ID lookup + confirmation checkbox
  const [identityModalOpen, setIdentityModalOpen] = useState(false);
  const [gappeyIdInput, setGappeyIdInput] = useState("");
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [verifiedPayer, setVerifiedPayer] = useState<PayjnPayerPreview | null>(null);
  const [lookingUpPayer, setLookingUpPayer] = useState(false);
  const [payerLookupError, setPayerLookupError] = useState<string | null>(null);
  const [payerConfirmed, setPayerConfirmed] = useState(false);

  // Logged-in user's own order history
  const [myOrders, setMyOrders] = useState<PayjnPayinOrder[]>([]);
  const [loadingMyOrders, setLoadingMyOrders] = useState(false);
  const [refreshingRef, setRefreshingRef] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  // Admin-only state
  const [balances, setBalances] = useState<PayjnBalance[]>([]);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const [adminTransactions, setAdminTransactions] = useState<AdminUnifiedTransaction[]>([]);
  const [adminPayouts, setAdminPayouts] = useState<PayjnPayoutOrder[]>([]);
  const [adminOrderSubTab, setAdminOrderSubTab] = useState<"send_money" | "recharge" | "payouts">("send_money");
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

  const isAdmin = Boolean(access?.isAdmin && access?.canPayout);
  const allMarkets: PayjnMarketInfo[] = useMemo(
    () => (access?.markets?.length ? access.markets : publicMarkets?.markets ?? []),
    [access, publicMarkets]
  );
  const payjnConfigured = Boolean(access?.configured ?? publicMarkets?.configured);

  const currentPayjnMarketInfo = useMemo(
    () => (sendMarket === "india" ? null : allMarkets.find((m) => m.market === sendMarket) ?? null),
    [allMarkets, sendMarket]
  );

  const payoutMarketInfo = useMemo(
    () => allMarkets.find((m) => m.market === payoutMarket) ?? null,
    [allMarkets, payoutMarket]
  );

  // Pre-fill name when logged in
  useEffect(() => {
    if (user && !customerNameInput) {
      setCustomerNameInput(user.displayName || user.username || "");
    }
  }, [user, customerNameInput]);

  // 1. Load public market info (no login required)
  useEffect(() => {
    let alive = true;
    setLoadingMarkets(true);
    fetchPublicPayjnMarkets()
      .then((data) => {
        if (!alive) return;
        setPublicMarkets(data);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoadingMarkets(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // 2. When signed in, check admin access + load user's own order history
  const loadSignedInState = useCallback(async () => {
    if (!token) {
      setAccess(null);
      setMyOrders([]);
      setActiveTab("send");
      return;
    }
    try {
      const data = await fetchPayjnAccess(token);
      setAccess(data);
      if (!data.isAdmin) {
        setActiveTab("send");
      }
    } catch {
      setAccess(null);
    }
    setLoadingMyOrders(true);
    try {
      const hist = await fetchMyPayjnPayins(token);
      setMyOrders(hist.orders);
    } catch {
      // ignore if user has no orders yet
    } finally {
      setLoadingMyOrders(false);
    }
  }, [token]);

  useEffect(() => {
    void loadSignedInState();
  }, [loadSignedInState]);

  // Keep selected wallet valid when switching BD/PK market
  useEffect(() => {
    if (sendMarket === "india" || !currentPayjnMarketInfo) return;
    const valid = currentPayjnMarketInfo.payinChannels.some(
      (c) => c.channel === selectedChannel && c.available
    );
    if (!valid) {
      const firstAvail =
        currentPayjnMarketInfo.payinChannels.find((c) => c.available)?.channel ??
        currentPayjnMarketInfo.payinChannels[0]?.channel ??
        "";
      setSelectedChannel(firstAvail);
    }
  }, [sendMarket, currentPayjnMarketInfo, selectedChannel]);

  // Handle return from PAYJN hosted checkout
  useEffect(() => {
    if (!token || !returnedRef) return;
    let ignore = false;
    refreshPayjnPayin(token, returnedRef)
      .then((order) => {
        if (ignore) return;
        setSendResult({
          market: order.market,
          currency: order.currency,
          purpose: "offline_send",
          reference: order.reference,
          amount: order.amount,
          status: order.status,
          checkoutUrl: order.checkoutUrl,
        });
        setMyOrders((prev) => [order, ...prev.filter((o) => o.reference !== order.reference)]);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [token, returnedRef]);

  // Handle return from India Cashfree checkout
  useEffect(() => {
    if (!returnedOrderId) return;
    if (!token) {
      setCashfreeReturnMsg(
        `Order ${returnedOrderId} submitted! Cashfree confirms payment automatically via webhook.`
      );
      return;
    }
    let ignore = false;
    verifyCashfreePayment(returnedOrderId, token)
      .then((res) => {
        if (ignore) return;
        if (res.success) {
          setCashfreeReturnMsg(`Payment confirmed for India order ${returnedOrderId}. Thank you!`);
        }
      })
      .catch(() => {
        if (!ignore) {
          setCashfreeReturnMsg(`Order ${returnedOrderId} is being confirmed by Cashfree.`);
        }
      });
    return () => {
      ignore = true;
    };
  }, [returnedOrderId, token]);

  const handleCopyRef = (reference: string) => {
    try {
      void navigator.clipboard.writeText(reference);
      setCopiedRef(reference);
      setTimeout(() => setCopiedRef((cur) => (cur === reference ? null : cur)), 1500);
    } catch {}
  };

  const executeSendMoney = async (overrideGappeyId?: string) => {
    setSendError(null);
    setIdentityError(null);

    const amountNum = Number(amountInput.trim());
    if (!Number.isSafeInteger(amountNum) || amountNum <= 0) {
      setSendError("Please enter a valid whole number amount.");
      return;
    }

    if (sendMarket !== "india" && !selectedChannel) {
      setSendError("Please select a payment wallet.");
      return;
    }

    setSending(true);
    try {
      const res = await createPublicSendMoneyOrder(
        {
          market: sendMarket,
          gappeyId: overrideGappeyId || undefined,
          channel: sendMarket === "india" ? undefined : selectedChannel,
          amount: amountNum,
          customerName: (customerNameInput.trim() || user?.displayName || user?.username || "").trim() || undefined,
          customerPhone: customerPhoneInput.trim() || undefined,
          customerEmail: customerEmailInput.trim() || undefined,
          note: noteInput.trim() || undefined,
        },
        token
      );

      setIdentityModalOpen(false);
      setGappeyIdInput("");
      setSendResult(res);
      setAmountInput("");
      setNoteInput("");

      if (token && res.market !== "india") {
        fetchMyPayjnPayins(token)
          .then((hist) => setMyOrders(hist.orders))
          .catch(() => {});
      }

      if (res.market === "india" && res.paymentSessionId) {
        const checkout = await initiateCashfreeCheckout(res.paymentSessionId);
        if (checkout.success && token) {
          try {
            const v = await verifyCashfreePayment(res.reference, token);
            if (v.success) {
              setSendResult((prev) => (prev ? { ...prev, status: "paid" } : prev));
              setCashfreeReturnMsg(`Payment confirmed for India order ${res.reference}. Thank you!`);
            }
          } catch {
            // Webhook will confirm automatically
          }
        } else if (checkout.error && !/cancel|closed/i.test(checkout.error)) {
          setSendError(checkout.error);
        }
      } else if (res.checkoutUrl) {
        window.open(res.checkoutUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create payment order.";
      if (identityModalOpen) setIdentityError(msg);
      else setSendError(msg);
      if (token) {
        fetchMyPayjnPayins(token)
          .then((hist) => setMyOrders(hist.orders))
          .catch(() => {});
      }
    } finally {
      setSending(false);
    }
  };

  const handleLookupPayer = async () => {
    const cleaned = gappeyIdInput.trim();
    if (cleaned.length < 2) {
      setPayerLookupError("Enter your Gappey ID (at least 2 characters).");
      return;
    }
    setLookingUpPayer(true);
    setPayerLookupError(null);
    setVerifiedPayer(null);
    setPayerConfirmed(false);
    try {
      const preview = await lookupPublicPayjnPayer(cleaned);
      setVerifiedPayer(preview);
    } catch (err) {
      setPayerLookupError(err instanceof Error ? err.message : "Could not find an account with that ID.");
    } finally {
      setLookingUpPayer(false);
    }
  };

  const handleSendFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSendError(null);
    const amountNum = Number(amountInput.trim());
    if (!Number.isSafeInteger(amountNum) || amountNum <= 0) {
      setSendError("Please enter a valid whole number amount.");
      return;
    }
    if (sendMarket === "india" && (amountNum < 10 || amountNum > 500000)) {
      setSendError("India transfer amount must be between ₹10 and ₹5,00,000.");
      return;
    }
    if (sendMarket !== "india" && currentPayjnMarketInfo) {
      const ch = currentPayjnMarketInfo.payinChannels.find((c) => c.channel === selectedChannel);
      if (ch && (amountNum < ch.minAmount || amountNum > ch.maxAmount)) {
        setSendError(
          `${ch.displayName} accepts ${ch.minAmount.toLocaleString()}–${ch.maxAmount.toLocaleString()} ${currentPayjnMarketInfo.currency}.`
        );
        return;
      }
    }
    if (!token) {
      if (!verifiedPayer) {
        setPayerLookupError("Please find and confirm your Gappey account first, or log in.");
        return;
      }
      if (!payerConfirmed) {
        setSendError("Please tick the checkbox to confirm you are using this Gappey ID.");
        return;
      }
      void executeSendMoney(verifiedPayer.matchedId);
      return;
    }
    void executeSendMoney();
  };

  const handleIdentityModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = gappeyIdInput.trim();
    if (!cleaned) {
      setIdentityError("Please paste your Gappey ID or sign in.");
      return;
    }
    void executeSendMoney(cleaned);
  };

  const handleRefreshPayin = async (reference: string, adminView = false) => {
    if (!token) return;
    setRefreshingRef(reference);
    setSendError(null);
    setAdminError(null);
    try {
      const updated = await refreshPayjnPayin(token, reference);
      if (sendResult?.reference === reference) {
        setSendResult((prev) => (prev ? { ...prev, status: updated.status } : prev));
      }
      setMyOrders((prev) => prev.map((o) => (o.reference === reference ? updated : o)));
      if (adminView) {
        setAdminTransactions((prev) =>
          prev.map((t) =>
            t.reference === reference
              ? { ...t, status: updated.status, amountReceived: updated.amountReceived, reviewReason: updated.reviewReason }
              : t
          )
        );
      }
    } catch (err) {
      const msg = (err as Error).message;
      if (adminView) setAdminError(msg);
      else setSendError(msg);
    } finally {
      setRefreshingRef(null);
    }
  };

  // --- Admin loaders & actions ---
  const loadAdminOverview = useCallback(async () => {
    if (!token || !isAdmin) return;
    setAdminError(null);
    setLoadingAdminLists(true);
    try {
      const [txRes, payoutsRes] = await Promise.all([
        fetchAdminUnifiedTransactions(token, {
          market: adminMarketFilter || undefined,
          status: adminStatusFilter || undefined,
          limit: 150,
        }),
        fetchAdminPayjnPayouts(token, {
          market: adminMarketFilter === "pakistan" || adminMarketFilter === "bangladesh" ? adminMarketFilter : undefined,
          status: adminStatusFilter || undefined,
        }),
      ]);
      setAdminTransactions(txRes.transactions);
      setAdminPayouts(payoutsRes.payouts);
    } catch (err) {
      setAdminError((err as Error).message);
    } finally {
      setLoadingAdminLists(false);
    }
  }, [token, isAdmin, adminMarketFilter, adminStatusFilter]);

  const loadBalances = useCallback(async () => {
    if (!token || !isAdmin || !payjnConfigured) return;
    setLoadingBalances(true);
    try {
      const res = await fetchAdminPayjnBalances(token);
      setBalances(res.balances);
    } catch (err) {
      setAdminError((err as Error).message);
    } finally {
      setLoadingBalances(false);
    }
  }, [token, isAdmin, payjnConfigured]);

  useEffect(() => {
    let ignore = false;
    Promise.resolve().then(() => {
      if (ignore) return;
      if (activeTab === "admin_orders" && isAdmin) {
        void loadAdminOverview();
        void loadBalances();
      } else if (activeTab === "admin_payout" && isAdmin && payjnConfigured) {
        void loadBalances();
      }
    });
    return () => {
      ignore = true;
    };
  }, [activeTab, isAdmin, payjnConfigured, loadAdminOverview, loadBalances]);

  const handlePayoutMarketChange = (m: PayjnMarket) => {
    setPayoutMarket(m);
    const info = allMarkets.find((x) => x.market === m);
    if (!info?.payoutBankSupported) setPayoutType("ewallet");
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

  const sendCurrency =
    sendMarket === "india" ? "INR" : sendMarket === "pakistan" ? "PKR" : "BDT";
  const selectedChannelMeta = currentPayjnMarketInfo?.payinChannels.find(
    (c) => c.channel === selectedChannel
  );

  return (
    <div className="max-w-5xl mx-auto px-4 pb-20 space-y-6">
      {/* Account Status Bar */}
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
        {session && user ? (
          <>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <div className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                  <span>{user.displayName || user.username}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    ID: {user.displayId || user.userId.slice(-6).toUpperCase()}
                  </span>
                  {isAdmin && (
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/30">
                      Admin
                    </span>
                  )}
                </div>
                <div className="text-xs text-zinc-400">
                  Signed in — payments will be linked directly to your account.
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
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                <Wallet className="w-5 h-5 text-amber-300" />
              </div>
              <div>
                <div className="text-sm font-bold text-white">No login required to send money</div>
                <div className="text-xs text-zinc-400">
                  Enter any amount below — when you click Send, sign in or paste your Gappey ID.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openAuthModal("login")}
              className="inline-flex items-center gap-1.5 text-xs px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </button>
          </>
        )}
      </div>

      {/* Top Navigation Tabs — Payout / Orders / Report STRICTLY Admin-only */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("send")}
          className={`px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
            activeTab === "send"
              ? "bg-amber-400/20 text-amber-200 border-amber-400/40"
              : "bg-zinc-900/60 text-zinc-400 border-white/10 hover:text-white"
          }`}
        >
          Send Money
        </button>
        {isAdmin && (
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
              Payout (Admin)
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
              Orders &amp; Balances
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
              Daily Report
            </button>
          </>
        )}
      </div>

      {/* TAB 1: Public Send Money (India, Bangladesh, Pakistan) */}
      {activeTab === "send" && (
        <div className="space-y-6">
          {/* Note pointing regular coin buyers to /recharge */}
          <div className="rounded-2xl bg-purple-500/10 border border-purple-400/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-purple-100">
            <span>
              <strong>Offline / custom transfers only.</strong> This form does not auto-credit coins. Want instant coin recharge?
            </span>
            <Link
              href={sendMarket === "india" ? "/recharge" : `/recharge?market=${sendMarket}`}
              className="inline-flex items-center gap-1 font-bold text-amber-300 hover:underline"
            >
              Go to Coin Top-Up <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {cashfreeReturnMsg && (
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 text-xs sm:text-sm text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{cashfreeReturnMsg}</span>
            </div>
          )}

          {/* 3 Region Tabs: India, Bangladesh, Pakistan */}
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-[#0d0919] p-1.5">
            {([
              { key: "india", label: "India", sub: "INR · UPI / Cards", active: "bg-gradient-to-r from-amber-400 to-amber-500 text-zinc-950" },
              { key: "bangladesh", label: "Bangladesh", sub: "BDT · bKash / Nagad", active: "bg-gradient-to-r from-pink-500 to-fuchsia-500 text-white" },
              { key: "pakistan", label: "Pakistan", sub: "PKR · JazzCash / Easypaisa", active: "bg-gradient-to-r from-emerald-400 to-teal-500 text-zinc-950" },
            ] as const).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSendMarket(tab.key);
                  setSendError(null);
                }}
                aria-pressed={sendMarket === tab.key}
                className={`rounded-xl px-3 py-3 text-center transition-all ${
                  sendMarket === tab.key ? `${tab.active} shadow-lg` : "text-zinc-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <div className="text-xs sm:text-sm font-black">{tab.label}</div>
                <div className={`text-[10px] sm:text-[11px] font-semibold mt-0.5 ${sendMarket === tab.key ? "opacity-85" : "text-zinc-400"}`}>
                  {tab.sub}
                </div>
              </button>
            ))}
          </div>

          {/* Send Money Card */}
          <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-white">
                Send Money from{" "}
                {sendMarket === "india" ? "India (INR)" : sendMarket === "bangladesh" ? "Bangladesh (BDT)" : "Pakistan (PKR)"}
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Enter the exact amount you want to send to Gappey for offline recharge or user transactions.
              </p>
            </div>

            {sendMarket !== "india" && !loadingMarkets && !payjnConfigured && (
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>PAYJN gateway is currently unavailable. Please try again shortly.</span>
              </div>
            )}

            <form onSubmit={handleSendFormSubmit} className="space-y-4">
              {/* Sender Identity — mandatory: either logged in OR Gappey ID */}
              {session && user ? (
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-200">
                    <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Sending as</span>
                    <strong className="text-white">{user.displayName || user.username}</strong>
                    <span className="font-mono px-2 py-0.5 rounded-full bg-black/30 border border-emerald-400/30 text-emerald-300">
                      ID: {user.displayId || user.userId.slice(-6).toUpperCase()}
                    </span>
                  </div>
                  <span className="text-emerald-300/80 font-semibold">Verified</span>
                </div>
              ) : (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-amber-300" />
                      Your Gappey ID <span className="text-red-400">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => openAuthModal("login")}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-300 hover:text-white transition-colors"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      Log In instead
                    </button>
                  </div>

                  {!verifiedPayer ? (
                    <>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={gappeyIdInput}
                          onChange={(e) => {
                            setGappeyIdInput(e.target.value);
                            setPayerLookupError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleLookupPayer();
                            }
                          }}
                          placeholder="Enter your Gappey ID (e.g. 964051)"
                          className="flex-1 px-4 py-3 rounded-xl bg-black/50 border border-amber-400/40 text-white text-sm focus:outline-none focus:border-amber-300"
                        />
                        <button
                          type="button"
                          onClick={() => void handleLookupPayer()}
                          disabled={lookingUpPayer}
                          className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-xs sm:text-sm disabled:opacity-50 shrink-0"
                        >
                          {lookingUpPayer ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Search className="w-4 h-4" />
                          )}
                          Find
                        </button>
                      </div>
                      {payerLookupError && (
                        <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-red-200">
                          {payerLookupError}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="space-y-3">
                      <div className="rounded-xl bg-black/50 border border-emerald-500/40 p-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl overflow-hidden bg-purple-600/30 border border-emerald-400/40 flex items-center justify-center shrink-0 font-black text-white">
                            {verifiedPayer.avatarUrl ? (
                              <Image
                                src={verifiedPayer.avatarUrl}
                                alt={verifiedPayer.displayName}
                                width={44}
                                height={44}
                                unoptimized
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              verifiedPayer.displayName.charAt(0).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-black text-white truncate">
                              {verifiedPayer.displayName}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-emerald-300 mt-0.5">
                              <span>ID: {verifiedPayer.displayId || verifiedPayer.shortId}</span>
                              {verifiedPayer.customId && (
                                <span className="px-1.5 py-0.2 rounded bg-purple-500/20 border border-purple-400/30 text-purple-200">
                                  Custom: {verifiedPayer.customId}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setVerifiedPayer(null);
                            setPayerConfirmed(false);
                          }}
                          className="text-xs font-semibold text-zinc-400 hover:text-white px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 shrink-0"
                        >
                          Change
                        </button>
                      </div>

                      <label className="flex items-start gap-2.5 cursor-pointer select-none rounded-xl bg-black/30 border border-white/10 px-3 py-2.5 hover:border-amber-400/40 transition-colors">
                        <input
                          type="checkbox"
                          checked={payerConfirmed}
                          onChange={(e) => setPayerConfirmed(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-amber-400 shrink-0"
                        />
                        <span className="text-xs text-zinc-200 leading-snug">
                          Yes, <strong className="text-white">{verifiedPayer.displayName}</strong> is my account and I am using this ID to send money.
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {sendMarket === "india" ? (
                <div className="rounded-2xl bg-black/40 border border-white/10 p-4 flex flex-wrap items-center gap-3 text-xs text-zinc-300">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/5">
                    <QrCode className="w-4 h-4 text-emerald-400" /> UPI (GPay / PhonePe / Paytm)
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/5">
                    <CreditCard className="w-4 h-4 text-purple-400" /> Cards &amp; NetBanking
                  </span>
                  <span className="text-zinc-500 ml-auto">Powered by Cashfree · ₹10 – ₹5,00,000</span>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-2">Choose Wallet</label>
                  {loadingMarkets ? (
                    <div className="flex items-center gap-2 text-xs text-zinc-400 py-4">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading wallets...
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {(currentPayjnMarketInfo?.payinChannels ?? []).filter((c) => c.available).map((c) => {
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
                                  ? `${c.minAmount.toLocaleString()} – ${c.maxAmount.toLocaleString()} ${sendCurrency}`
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
                  )}
                </div>
              )}

              <div className={sendMarket === "india" ? "grid sm:grid-cols-1 gap-4" : "grid sm:grid-cols-2 gap-4"}>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Amount to Send ({sendCurrency}) *
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={sendMarket === "india" ? 10 : selectedChannelMeta?.minAmount ?? 1}
                    max={sendMarket === "india" ? 500000 : selectedChannelMeta?.maxAmount ?? 500000}
                    step={1}
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder={sendMarket === "india" ? "e.g. 1000" : sendMarket === "pakistan" ? "e.g. 2000" : "e.g. 1500"}
                    className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                  />
                </div>
                {sendMarket !== "india" && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                        Wallet Mobile Number *
                      </label>
                      <input
                        type="tel"
                        required
                        value={customerPhoneInput}
                        onChange={(e) => setCustomerPhoneInput(e.target.value)}
                        placeholder={
                          currentPayjnMarketInfo?.phoneHint ?? (sendMarket === "pakistan" ? "03XXXXXXXXX" : "01XXXXXXXXX")
                        }
                        className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                        Your Name *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={customerNameInput}
                        onChange={(e) => setCustomerNameInput(e.target.value)}
                        placeholder={user?.displayName || user?.username || "Full name"}
                        className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </>
                )}
              </div>

              {sendError && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-300">
                  {sendError}
                </div>
              )}

              <button
                type="submit"
                disabled={
                  sending ||
                  (sendMarket !== "india" && !payjnConfigured) ||
                  (!token && (!verifiedPayer || !payerConfirmed))
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-gradient-to-r from-amber-400 to-pink-500 text-black font-bold text-sm disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {sending
                  ? "Creating Payment..."
                  : amountInput
                    ? `Send ${Number(amountInput).toLocaleString()} ${sendCurrency}`
                    : `Send Money (${sendCurrency})`}
              </button>
            </form>

            {sendResult && (
              <div className="rounded-2xl bg-black/50 border border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
                    <span>{sendResult.reference}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyRef(sendResult.reference)}
                      className="text-zinc-400 hover:text-white"
                      title="Copy reference"
                    >
                      {copiedRef === sendResult.reference ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <span className={`text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${statusBadgeClass(sendResult.status)}`}>
                    {sendResult.status.replace("_", " ")}
                  </span>
                </div>
                <div className="text-sm text-white font-bold">
                  {sendResult.amount.toLocaleString()} {sendResult.currency} · {sendResult.market.toUpperCase()}
                </div>
                <div className="flex flex-wrap gap-2">
                  {sendResult.checkoutUrl && sendResult.status === "awaiting_payment" && (
                    <a
                      href={sendResult.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-black text-xs font-bold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Payment Page
                    </a>
                  )}
                  {token && sendResult.market !== "india" && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshPayin(sendResult.reference)}
                      disabled={refreshingRef === sendResult.reference}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingRef === sendResult.reference ? "animate-spin" : ""}`} />
                      Refresh Status
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User's own recent orders (shown when logged in) */}
          {token && (
            <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-400" />
                  Your Recent Payments
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setLoadingMyOrders(true);
                    fetchMyPayjnPayins(token)
                      .then((res) => setMyOrders(res.orders))
                      .catch((e) => setSendError((e as Error).message))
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
                        <th className="py-2 pr-3">Type</th>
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
                          <td className="py-2.5 pr-3 uppercase text-[10px] text-zinc-400">
                            {o.purpose === "coin_topup" ? "Coin Top-Up" : "Send Money"}
                          </td>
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
          )}
        </div>
      )}

      {/* TAB 2: Admin Payout (Strictly Admin-only) */}
      {activeTab === "admin_payout" && isAdmin && (
        <div className="space-y-6">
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
                <span>PAYJN balances will appear here once loaded.</span>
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
                      setPayoutChannel(
                        next === "ewallet"
                          ? payoutMarketInfo?.payoutEwalletChannels[0]?.channel ?? ""
                          : payoutMarketInfo?.payoutBankChannels[0]?.channel ?? ""
                      );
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
                    {payoutType === "ewallet" ? "Wallet Number *" : "Bank Account Number *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={payoutAccount}
                    onChange={(e) => setPayoutAccount(e.target.value)}
                    placeholder={payoutMarket === "bangladesh" ? "e.g. 017xxxxxxxx" : "e.g. 0300xxxxxxx"}
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Account Holder Name *</label>
                  <input
                    type="text"
                    required
                    value={payoutName}
                    onChange={(e) => setPayoutName(e.target.value)}
                    placeholder="Full name registered on account"
                    className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                  />
                </div>
              </div>

              <div className={payoutType === "bank_account" ? "grid sm:grid-cols-2 gap-4" : "grid sm:grid-cols-1 gap-4"}>
                {payoutType === "bank_account" && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                      Recipient Mobile *
                    </label>
                    <input
                      type="tel"
                      required
                      value={payoutPhone}
                      onChange={(e) => setPayoutPhone(e.target.value)}
                      placeholder={payoutMarketInfo?.phoneHint || "03XXXXXXXXX"}
                      className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Amount ({payoutMarketInfo?.currency}) *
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
                disabled={!payjnConfigured}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-pink-500 to-purple-600 text-white font-bold text-sm disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
                Review &amp; Send Payout
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: Admin All Transactions (Send Money / Coin Recharges / Payouts) */}
      {activeTab === "admin_orders" && isAdmin && (
        <div className="space-y-6">
          {/* Live PAYJN balances strip */}
          {balances.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-3">
              {balances.map((b) => (
                <div key={b.merchantCode} className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-zinc-400">
                      Available PAYJN {b.currency} · #{b.merchantCode}
                    </div>
                    <div className="text-xl font-black text-white mt-0.5">
                      {b.available.toLocaleString()} {b.currency}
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
              ))}
            </div>
          )}

          {/* Sub-tabs: Send Money | Coin Recharges | Payouts */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-white/10 bg-[#0d0919] p-1">
              {([
                {
                  key: "send_money" as const,
                  label: `Send Money (${adminTransactions.filter((t) => t.kind === "send_money").length})`,
                  active: "bg-amber-400 text-zinc-950",
                },
                {
                  key: "recharge" as const,
                  label: `Coin Recharges (${adminTransactions.filter((t) => t.kind === "recharge").length})`,
                  active: "bg-purple-500 text-white",
                },
                {
                  key: "payouts" as const,
                  label: `Payouts (${adminPayouts.length})`,
                  active: "bg-pink-500 text-white",
                },
              ]).map((sub) => (
                <button
                  key={sub.key}
                  type="button"
                  onClick={() => setAdminOrderSubTab(sub.key)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                    adminOrderSubTab === sub.key ? sub.active : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={adminMarketFilter}
                onChange={(e) => setAdminMarketFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-xs text-white"
              >
                <option value="">All Countries</option>
                <option value="india">India (INR)</option>
                <option value="pakistan">Pakistan (PKR)</option>
                <option value="bangladesh">Bangladesh (BDT)</option>
              </select>
              <select
                value={adminStatusFilter}
                onChange={(e) => setAdminStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/15 text-xs text-white"
              >
                <option value="">All Statuses</option>
                <option value="succeeded">Succeeded</option>
                <option value="paid">Paid (Cashfree)</option>
                <option value="awaiting_payment">Awaiting Payment</option>
                <option value="created">Created</option>
                <option value="queued">Queued</option>
                <option value="failed">Failed</option>
                <option value="needs_review">Needs Review</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  void loadAdminOverview();
                  void loadBalances();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAdminLists ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
          </div>

          {adminError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-300">
              {adminError}
            </div>
          )}

          {(adminOrderSubTab === "send_money" || adminOrderSubTab === "recharge") && (
            <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6">
              <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-amber-400" />
                {adminOrderSubTab === "send_money"
                  ? "Send Money Transfers (India, Bangladesh, Pakistan)"
                  : "Coin Recharges (India, Bangladesh, Pakistan)"}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-zinc-500 border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-3">Who Paid</th>
                      <th className="py-2 pr-3">Country / Method</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">{adminOrderSubTab === "recharge" ? "Pack" : "Reference"}</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-zinc-200">
                    {adminTransactions
                      .filter((t) => t.kind === adminOrderSubTab)
                      .map((t) => (
                        <tr key={`${t.provider}-${t.reference}`}>
                          <td className="py-2.5 pr-3">
                            <div className="font-bold text-white">{t.senderName || "Unknown User"}</div>
                            <div className="text-[11px] font-mono text-zinc-400">
                              ID: {t.senderDisplayId || t.userId.slice(-6).toUpperCase()}
                              {t.payerIdInput && t.payerIdInput !== t.senderDisplayId ? (
                                <span className="ml-1.5 text-amber-300">(typed: {t.payerIdInput})</span>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="uppercase font-semibold text-white">{t.market}</div>
                            <div className="text-[11px] text-zinc-400">{t.channel || t.provider.toUpperCase()}</div>
                          </td>
                          <td className="py-2.5 pr-3 font-black text-white">
                            {t.amount.toLocaleString()} {t.currency}
                            {t.amountReceived !== null && t.amountReceived !== t.amount && (
                              <div className="text-[10px] text-orange-300">Paid: {t.amountReceived.toLocaleString()}</div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-zinc-300">
                            {adminOrderSubTab === "recharge" ? (t.tierId || t.reference) : t.reference}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${statusBadgeClass(t.status)}`}>
                              {t.status.replace("_", " ")}
                            </span>
                            {t.reviewReason && (
                              <div className="text-[10px] text-orange-300 mt-0.5 max-w-[180px] truncate">{t.reviewReason}</div>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-zinc-400 whitespace-nowrap">{formatDate(t.createdAt)}</td>
                          <td className="py-2.5 text-right">
                            {t.provider === "payjn" ? (
                              <button
                                type="button"
                                onClick={() => void handleRefreshPayin(t.reference, true)}
                                disabled={refreshingRef === t.reference}
                                className="text-purple-300 hover:text-white font-semibold"
                              >
                                {refreshingRef === t.reference ? "Checking..." : "Lookup"}
                              </button>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    {adminTransactions.filter((t) => t.kind === adminOrderSubTab).length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-zinc-500">
                          No {adminOrderSubTab === "send_money" ? "Send Money transfers" : "coin recharges"} found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {adminOrderSubTab === "payouts" && (
            <div className="rounded-3xl bg-zinc-900/70 border border-white/10 p-6">
              <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
                <Send className="w-4 h-4 text-pink-400" />
                Admin Payouts ({adminPayouts.length})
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
          )}
        </div>
      )}

      {/* TAB 4: Daily Reconciliation */}
      {activeTab === "admin_report" && isAdmin && (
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
              disabled={loadingReport || !payjnConfigured}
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

      {/* Logged-out Identity Modal: Log in OR Paste Gappey ID */}
      {identityModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#11101d] border border-amber-400/40 p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-amber-300" />
                <h3 className="text-lg font-bold text-white">Who is sending this payment?</h3>
              </div>
              <button
                type="button"
                onClick={() => setIdentityModalOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-zinc-300">
              Sending <strong className="text-white">{Number(amountInput || 0).toLocaleString()} {sendCurrency}</strong> via{" "}
              <strong className="text-white">{sendMarket.toUpperCase()}</strong>. Sign in to your Gappey account OR paste your Gappey ID so we know who sent it.
            </p>

            <button
              type="button"
              onClick={() => {
                setIdentityModalOpen(false);
                openAuthModal("login");
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold text-sm"
            >
              <LogIn className="w-4 h-4" />
              Log In to Gappey
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-white/10 w-full" />
              <span className="absolute bg-[#11101d] px-3 text-[11px] font-bold uppercase text-zinc-500">OR</span>
            </div>

            <form onSubmit={handleIdentityModalSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Paste your Gappey ID (Display ID, Custom ID, or Username)
                </label>
                <input
                  type="text"
                  autoFocus
                  value={gappeyIdInput}
                  onChange={(e) => setGappeyIdInput(e.target.value)}
                  placeholder="e.g. 964051 or username"
                  className="w-full px-4 py-3 rounded-xl bg-black/50 border border-white/15 text-white text-sm focus:outline-none focus:border-amber-400"
                />
              </div>

              {identityError && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
                  {identityError}
                </div>
              )}

              <div className="flex gap-2 justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setIdentityModalOpen(false)}
                  disabled={sending}
                  className="px-4 py-2.5 rounded-xl bg-white/10 text-xs font-semibold text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-black disabled:opacity-50"
                >
                  {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {sending ? "Verifying ID..." : "Continue & Send"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Two-step admin payout confirmation modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#11101d] border border-pink-500/40 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Confirm Payout</h3>
              <button type="button" onClick={() => setConfirmOpen(false)} className="text-zinc-400 hover:text-white">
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

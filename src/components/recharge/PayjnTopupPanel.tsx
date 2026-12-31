"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Flame,
  Gift,
  Loader2,
  LogIn,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
  Zap,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  createPayjnTopupOrder,
  fetchPayjnTopupPacks,
  refreshPayjnPayin,
  type PayjnMarket,
  type PayjnPayinOrder,
  type PayjnTopupPack,
  type PayjnTopupPacksResponse,
} from "@/lib/payjn";

const WALLET_LOGOS: Record<string, { src: string; alt: string; accent: string }> = {
  jazzcash: { src: "/payments/jazzcash.png", alt: "JazzCash", accent: "border-red-500/70 bg-red-500/10" },
  jazzbusiness: { src: "/payments/jazzcash.png", alt: "JazzCash Business", accent: "border-red-500/70 bg-red-500/10" },
  easypaisa: { src: "/payments/easypaisa.png", alt: "Easypaisa", accent: "border-emerald-500/70 bg-emerald-500/10" },
  "easypaisa-personnal": { src: "/payments/easypaisa.png", alt: "Easypaisa Personal", accent: "border-emerald-500/70 bg-emerald-500/10" },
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

function WalletLogo({ channel }: { channel: string }) {
  const meta = getWalletMeta(channel);
  if (!meta) {
    return (
      <span className="inline-flex h-9 w-16 items-center justify-center rounded-lg border border-white/10 bg-zinc-800 text-zinc-200">
        <Wallet className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span className="inline-flex h-9 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white px-1.5 py-1 shadow-sm">
      <Image
        src={meta.src}
        alt={meta.alt}
        width={120}
        height={48}
        unoptimized
        className="max-h-full max-w-full h-auto w-auto object-contain"
      />
    </span>
  );
}

const FIRST_RECHARGE_BONUS_GOLD: Record<"A" | "B" | "C", { target: number; fun: number; label: string }> = {
  A: { target: 250_000, fun: 1_000_000, label: "Frame + Ride + Bubble" },
  B: { target: 2_000_000, fun: 8_000_000, label: "60d Frame/Ride + VIP" },
  C: { target: 25_000_000, fun: 100_000_000, label: "Perm 4-Char ID + Sovereign Set" },
};

export default function PayjnTopupPanel({ market }: { market: PayjnMarket }) {
  const searchParams = useSearchParams();
  const { session, user, wallet, openAuthModal, refreshWallet } = useAuth();

  const [catalog, setCatalog] = useState<PayjnTopupPacksResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [packVersionFilter, setPackVersionFilter] = useState<"target" | "fun">("target");
  const [selectedPackId, setSelectedPackId] = useState<string>("");
  const [selectedChannel, setSelectedChannel] = useState<string>("");

  const [customerName, setCustomerName] = useState<string>("");
  const [customerPhone, setCustomerPhone] = useState<string>("");
  const [customerEmail, setCustomerEmail] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<PayjnPayinOrder | null>(null);
  const [checkingRef, setCheckingRef] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (user && !customerName) {
      setCustomerName(user.displayName || user.username || "");
    }
  }, [user, customerName]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setLoadingCatalog(true);
    setCatalogError(null);
    setActionError(null);

    fetchPayjnTopupPacks(market)
      .then((data) => {
        if (!alive) return;
        setCatalog(data);
        const availTarget = data.packs.filter(
          (p) => p.available && (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "target"
        );
        const preferred =
          availTarget.find((p) => p.id === "topup_579") ??
          availTarget.find((p) => p.id === "topup_119") ??
          availTarget[0] ??
          data.packs.find((p) => p.available);
        if (preferred) {
          setPackVersionFilter(preferred.version ?? (preferred.id.endsWith("_fun") ? "fun" : "target"));
          setSelectedPackId(preferred.id);
          const firstAvailCh = preferred.channels.find((c) => c.available)?.channel ?? "";
          setSelectedChannel(firstAvailCh);
        }
      })
      .catch((err) => {
        if (!alive) return;
        setCatalogError(err instanceof Error ? err.message : "Failed to load recharge packs.");
      })
      .finally(() => {
        if (alive) setLoadingCatalog(false);
      });

    return () => {
      alive = false;
    };
  }, [market]);

  const isTierClaimed = useCallback(
    (tierKey: "A" | "B" | "C") => {
      if (!wallet?.firstRechargeClaimed) return false;
      if (Array.isArray(wallet.firstRechargeClaimed)) {
        return wallet.firstRechargeClaimed.includes(tierKey);
      }
      return Boolean((wallet.firstRechargeClaimed as Record<string, boolean>)[tierKey]);
    },
    [wallet]
  );

  // Only show available packs (never display disabled packs below the channel minimum).
  const availablePacks = useMemo(() => {
    if (!catalog) return [];
    return catalog.packs.filter((p) => p.available);
  }, [catalog]);

  const hasFunPacks = useMemo(
    () => availablePacks.some((p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "fun"),
    [availablePacks]
  );

  const visiblePacks = useMemo(() => {
    if (!hasFunPacks) return availablePacks;
    return availablePacks.filter(
      (p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === packVersionFilter
    );
  }, [availablePacks, hasFunPacks, packVersionFilter]);

  const selectedPack: PayjnTopupPack | undefined = useMemo(
    () => visiblePacks.find((p) => p.id === selectedPackId) ?? visiblePacks[0],
    [visiblePacks, selectedPackId]
  );

  // Only show channels available for the selected pack.
  const availableChannels = useMemo(
    () => (selectedPack?.channels ?? []).filter((c) => c.available),
    [selectedPack]
  );

  // Keep selected channel valid for the chosen pack
  useEffect(() => {
    if (availableChannels.length === 0) return;
    if (!availableChannels.some((c) => c.channel === selectedChannel)) {
      setSelectedChannel(availableChannels[0].channel);
    }
  }, [availableChannels, selectedChannel]);

  const pollPayjnOrder = useCallback(
    async (ref: string, token: string) => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      setCheckingRef(true);
      let attempts = 0;
      const MAX_ATTEMPTS = 8;

      const checkOnce = async () => {
        attempts += 1;
        try {
          const order = await refreshPayjnPayin(token, ref);
          setActiveOrder(order);
          if (order.status === "succeeded" || order.creditedAt) {
            if (pollTimerRef.current) clearInterval(pollTimerRef.current);
            setCheckingRef(false);
            await refreshWallet();
            return;
          }
          if (order.status === "failed" || order.status === "expired" || order.status === "needs_review") {
            if (pollTimerRef.current) clearInterval(pollTimerRef.current);
            setCheckingRef(false);
            return;
          }
        } catch {
          // retry until bounded max attempts
        }
        if (attempts >= MAX_ATTEMPTS) {
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
          setCheckingRef(false);
        }
      };

      await checkOnce();
      if (attempts < MAX_ATTEMPTS) {
        pollTimerRef.current = setInterval(() => {
          void checkOnce();
        }, 3000);
      }
    },
    [refreshWallet]
  );

  useEffect(() => {
    const refParam = searchParams.get("payjn_ref");
    const marketParam = searchParams.get("market");
    if (!refParam || !session?.accessToken) return;
    if (marketParam && marketParam !== market) return;
    void pollPayjnOrder(refParam, session.accessToken);
  }, [searchParams, session?.accessToken, market, pollPayjnOrder]);

  const handleManualCheck = async () => {
    if (!session?.accessToken || !activeOrder) return;
    setCheckingRef(true);
    setActionError(null);
    try {
      const updated = await refreshPayjnPayin(session.accessToken, activeOrder.reference);
      setActiveOrder(updated);
      if (updated.status === "succeeded" || updated.creditedAt) {
        await refreshWallet();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to check order status.");
    } finally {
      setCheckingRef(false);
    }
  };

  const handleSubmitTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.accessToken) {
      openAuthModal("login");
      return;
    }
    if (!selectedPack || !selectedChannel) {
      setActionError("Please select a coin package and wallet first.");
      return;
    }

    setActionError(null);
    setSubmitting(true);
    try {
      const order = await createPayjnTopupOrder(session.accessToken, {
        market,
        tierId: selectedPack.id,
        channel: selectedChannel,
        customerName: (customerName.trim() || user?.displayName || user?.username || "").trim() || undefined,
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
      });
      setActiveOrder(order);
      if (order.checkoutUrl) {
        window.location.href = order.checkoutUrl;
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to start payment. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const currencyLabel = catalog?.currency ?? (market === "pakistan" ? "PKR" : "BDT");
  const marketLabel = catalog?.label ?? (market === "pakistan" ? "Pakistan" : "Bangladesh");

  // Unclaimed first-recharge packs available in current version tab
  const firstBonusPacks = useMemo(
    () =>
      visiblePacks.filter(
        (p) => p.firstRechargeTier && !isTierClaimed(p.firstRechargeTier as "A" | "B" | "C")
      ),
    [visiblePacks, isTierClaimed]
  );

  return (
    <div className="space-y-6">
      {/* Active / Returned Order Status */}
      {activeOrder && (
        <div
          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            activeOrder.status === "succeeded" || activeOrder.creditedAt
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100"
              : activeOrder.status === "failed" || activeOrder.status === "expired"
              ? "border-red-500/40 bg-red-500/10 text-red-100"
              : "border-amber-400/40 bg-amber-500/10 text-amber-100"
          }`}
        >
          <div className="flex items-start gap-3">
            {activeOrder.status === "succeeded" || activeOrder.creditedAt ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            ) : checkingRef ? (
              <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-amber-400" />
            ) : (
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            )}
            <div>
              <p className="text-sm font-black text-white">
                {activeOrder.status === "succeeded" || activeOrder.creditedAt
                  ? "Payment Successful — Coins Credited!"
                  : activeOrder.status === "failed" || activeOrder.status === "expired"
                  ? `Payment ${activeOrder.status}`
                  : "Waiting for Payment Confirmation"}
              </p>
              <p className="mt-0.5 text-xs text-zinc-200/90">
                Ref <code className="font-mono text-amber-200">{activeOrder.reference}</code> ·{" "}
                {activeOrder.amount.toLocaleString()} {activeOrder.currency}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeOrder.checkoutUrl && activeOrder.status === "awaiting_payment" && (
              <a
                href={activeOrder.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-zinc-950"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Checkout
              </a>
            )}
            {session?.accessToken && (
              <button
                type="button"
                disabled={checkingRef}
                onClick={() => void handleManualCheck()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checkingRef ? "animate-spin" : ""}`} />
                {checkingRef ? "Checking..." : "Check Status"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Compact Target / Fun Toggle + Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-black text-white">
            <Coins className="h-5 w-5 text-amber-400" />
            <span>Choose a Pack</span>
          </h3>
          <p className="text-xs text-zinc-400">
            Instant auto-credit via {market === "pakistan" ? "JazzCash & Easypaisa" : "bKash & Nagad"}.
          </p>
        </div>

        {hasFunPacks && (
          <div className="inline-flex rounded-xl border border-white/10 bg-[#0d0919] p-1">
            <button
              type="button"
              onClick={() => {
                setPackVersionFilter("target");
                const first = availablePacks.find(
                  (p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "target"
                );
                if (first) setSelectedPackId(first.id);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
                packVersionFilter === "target"
                  ? "bg-gradient-to-r from-amber-300 to-amber-500 text-zinc-950 shadow-md"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Target (Gold + SC)
            </button>
            <button
              type="button"
              onClick={() => {
                setPackVersionFilter("fun");
                const first = availablePacks.find(
                  (p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "fun"
                );
                if (first) setSelectedPackId(first.id);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
                packVersionFilter === "fun"
                  ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-md"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Coins className="h-3.5 w-3.5" />
              Fun (4× Gold)
            </button>
          </div>
        )}
      </div>

      {/* Compact First Recharge Bonus Strip (only shown when unclaimed packs exist) */}
      {firstBonusPacks.length > 0 && (
        <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/10 via-fuchsia-500/10 to-purple-500/10 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300 mr-1">
              <Gift className="h-3.5 w-3.5" /> First Recharge Bonus:
            </span>
            {firstBonusPacks.map((p) => {
              const t = p.firstRechargeTier as "A" | "B" | "C";
              const info = FIRST_RECHARGE_BONUS_GOLD[t];
              const bonusGold = packVersionFilter === "fun" ? info.fun : info.target;
              const isSelected = selectedPack?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPackId(p.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition-all ${
                    isSelected
                      ? "border-amber-300 bg-amber-400 text-zinc-950"
                      : "border-amber-400/30 bg-black/30 text-amber-100 hover:border-amber-300/60"
                  }`}
                >
                  <span>{p.localAmount.toLocaleString()} {currencyLabel}:</span>
                  <span className="font-black">+{bonusGold.toLocaleString("en-IN")}</span>
                  <span className={isSelected ? "text-zinc-900/80" : "text-amber-300/80"}>+ {info.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Clean, Compact, Premium Cards */}
      {loadingCatalog ? (
        <div className="flex flex-col items-center justify-center gap-3 py-14">
          <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
          <p className="text-xs text-zinc-400">Loading {marketLabel} packs...</p>
        </div>
      ) : catalogError ? (
        <div className="flex items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{catalogError}</span>
        </div>
      ) : visiblePacks.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-8 text-center text-sm text-zinc-400">
          No packs are currently available for {marketLabel}.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {visiblePacks.map((pack) => {
            const isSelected = pack.id === selectedPack?.id;
            const firstTier =
              pack.firstRechargeTier && !isTierClaimed(pack.firstRechargeTier as "A" | "B" | "C")
                ? (pack.firstRechargeTier as "A" | "B" | "C")
                : null;
            const firstInfo = firstTier ? FIRST_RECHARGE_BONUS_GOLD[firstTier] : null;
            const firstBonusGold = firstInfo
              ? packVersionFilter === "fun"
                ? firstInfo.fun
                : firstInfo.target
              : 0;

            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => setSelectedPackId(pack.id)}
                aria-pressed={isSelected}
                className={`group relative flex flex-col items-center rounded-2xl px-3 pt-5 pb-3.5 text-center transition-all duration-200 ${
                  isSelected
                    ? "bg-gradient-to-b from-[#302060] via-[#1c133a] to-[#120c26] border-2 border-amber-400 shadow-[0_10px_35px_rgba(251,191,36,0.28)] -translate-y-0.5"
                    : "bg-gradient-to-b from-[#17112c] to-[#0d091c] border border-white/10 hover:border-amber-400/40 hover:-translate-y-0.5"
                }`}
              >
                {(pack.isPopular || pack.isBestValue || firstTier) && (
                  <span
                    className={`absolute -top-2.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider shadow ${
                      pack.isPopular
                        ? "bg-gradient-to-r from-pink-500 to-purple-500 text-white"
                        : pack.isBestValue
                        ? "bg-gradient-to-r from-amber-300 to-yellow-400 text-zinc-950"
                        : "bg-amber-400/20 border border-amber-400/70 text-amber-200"
                    }`}
                  >
                    {pack.isPopular ? (
                      <Flame className="h-3 w-3" />
                    ) : pack.isBestValue ? (
                      <Star className="h-3 w-3" />
                    ) : (
                      <Gift className="h-3 w-3" />
                    )}
                    {pack.isPopular ? "Popular" : pack.isBestValue ? "Best Value" : "First Gift"}
                  </span>
                )}

                <div
                  className={`mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl border transition-transform duration-200 group-hover:scale-105 ${
                    isSelected
                      ? "bg-gradient-to-br from-amber-300/35 to-amber-500/15 border-amber-300/60 shadow-[0_0_20px_rgba(251,191,36,0.25)]"
                      : "bg-gradient-to-br from-amber-300/20 to-amber-600/5 border-amber-400/25"
                  }`}
                >
                  <Coins className="h-6 w-6 text-amber-300" />
                </div>

                <div className="text-lg sm:text-xl font-black leading-none tracking-tight text-white">
                  {pack.totalGold.toLocaleString("en-IN")}
                </div>
                <div className="mt-1 text-[10px] font-bold uppercase tracking-widest text-amber-300/80">
                  Gold Coins
                </div>

                {firstBonusGold > 0 && (
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <Gift className="h-2.5 w-2.5" />+{firstBonusGold.toLocaleString("en-IN")} 1st time
                  </div>
                )}

                <div
                  className={`mt-3.5 w-full rounded-xl py-2 text-center text-sm sm:text-[15px] font-black tracking-tight transition-colors ${
                    isSelected
                      ? "bg-gradient-to-r from-amber-300 to-amber-500 text-zinc-950 shadow-md"
                      : "bg-white/[0.07] text-white group-hover:bg-white/[0.13]"
                  }`}
                >
                  {pack.localAmount.toLocaleString()} {currencyLabel}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Checkout Card */}
      {selectedPack && !loadingCatalog && !catalogError && (
        <form
          id="payjn-checkout"
          onSubmit={handleSubmitTopup}
          className="scroll-mt-24 space-y-5 rounded-3xl border border-purple-500/20 bg-gradient-to-r from-[#17122b] via-[#110d21] to-[#0d0918] p-5 sm:p-6 shadow-2xl"
        >
          {/* Wallet selector (only available wallets) */}
          {availableChannels.length > 0 && (
            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-zinc-300">
                Select Wallet
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {availableChannels.map((ch) => {
                  const isSelected = selectedChannel === ch.channel;
                  const accent = getWalletMeta(ch.channel)?.accent ?? "border-amber-400 bg-amber-400/15";
                  return (
                    <button
                      key={ch.channel}
                      type="button"
                      onClick={() => setSelectedChannel(ch.channel)}
                      className={`relative flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-all ${
                        isSelected
                          ? `${accent} ring-1 ring-white/20 text-white`
                          : "border-white/10 bg-black/40 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      <WalletLogo channel={ch.channel} />
                      <span className="truncate text-xs font-bold">{ch.displayName}</span>
                      {isSelected && (
                        <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-black">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Customer fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-300">Full Name *</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={user?.displayName || user?.username || "Account holder name"}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-300">Wallet Mobile Number *</label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={catalog?.phoneHint || (market === "pakistan" ? "03XXXXXXXXX" : "01XXXXXXXXX")}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-300">Email (optional)</label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          {actionError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Clean Total + Submit */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/10 pt-4">
            <div>
              {session && user ? (
                <div className="mb-1.5 flex items-center gap-2 text-xs text-zinc-300">
                  <span className="text-zinc-400">Account:</span>
                  <strong className="text-white">{user.displayName || user.username}</strong>
                  <span className="rounded border border-purple-500/20 bg-purple-500/10 px-1.5 py-0.5 font-mono text-purple-300">
                    ID: {user.displayId || user.userId.slice(-6).toUpperCase()}
                  </span>
                </div>
              ) : (
                <div className="mb-1.5 text-xs font-medium text-amber-300">
                  Please sign in to credit coins to your Gappey account.
                </div>
              )}

              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-3xl font-black text-white">
                  {selectedPack.localAmount.toLocaleString()} {currencyLabel}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300">
                  <Coins className="h-3.5 w-3.5" />
                  {selectedPack.totalGold.toLocaleString("en-IN")} Gold
                  {selectedPack.superCoins > 0 ? ` + ${selectedPack.superCoins.toLocaleString("en-IN")} SC` : ""}
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-3 text-xs text-zinc-400">
                <span className="flex items-center gap-1 text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" /> Verified Checkout
                </span>
                <span>•</span>
                <span className="flex items-center gap-1 text-purple-300">
                  <Zap className="h-3.5 w-3.5" /> Instant Delivery
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !catalog?.configured || !selectedChannel}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-pink-500 px-8 py-3.5 text-sm sm:text-base font-black text-zinc-950 shadow-[0_0_25px_rgba(251,191,36,0.28)] transition-all hover:scale-[1.02] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
            >
              {submitting ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : session ? (
                <>
                  <Coins className="h-5 w-5" />
                  <span>
                    Pay {selectedPack.localAmount.toLocaleString()} {currencyLabel}
                  </span>
                </>
              ) : (
                <>
                  <LogIn className="h-5 w-5" />
                  <span>Sign In to Pay {selectedPack.localAmount.toLocaleString()} {currencyLabel}</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

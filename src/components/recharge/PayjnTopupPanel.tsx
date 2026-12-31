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
  Crown,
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
      <span className="inline-flex h-10 w-20 items-center justify-center rounded-lg border border-white/10 bg-zinc-800 text-zinc-200">
        <Wallet className="h-5 w-5" />
      </span>
    );
  }
  return (
    <span className="inline-flex h-10 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white px-1.5 py-1 shadow-sm">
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
        const visible = data.packs.filter((p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "target");
        const preferred =
          visible.find((p) => p.available && p.id === "topup_579") ??
          visible.find((p) => p.available && p.id === "topup_119") ??
          visible.find((p) => p.available) ??
          visible[0] ??
          data.packs[0];
        if (preferred) {
          setPackVersionFilter(preferred.version ?? (preferred.id.endsWith("_fun") ? "fun" : "target"));
          setSelectedPackId(preferred.id);
          const firstAvailCh = preferred.channels.find((c) => c.available)?.channel ?? data.payinChannels[0]?.channel ?? "";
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

  const visiblePacks = useMemo(() => {
    if (!catalog) return [];
    const hasFun = catalog.packs.some((p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "fun");
    if (!hasFun) return catalog.packs;
    return catalog.packs.filter((p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === packVersionFilter);
  }, [catalog, packVersionFilter]);

  const hasFunPacks = useMemo(
    () => Boolean(catalog?.packs.some((p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "fun")),
    [catalog]
  );

  const selectedPack: PayjnTopupPack | undefined = useMemo(
    () => catalog?.packs.find((p) => p.id === selectedPackId) ?? visiblePacks[0],
    [catalog, selectedPackId, visiblePacks]
  );

  // Keep selected channel valid for the chosen pack
  useEffect(() => {
    if (!selectedPack) return;
    const match = selectedPack.channels.find((c) => c.channel === selectedChannel);
    if (!match || !match.available) {
      const next = selectedPack.channels.find((c) => c.available);
      if (next) setSelectedChannel(next.channel);
    }
  }, [selectedPack, selectedChannel]);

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

  // Handle redirect back from PAYJN checkout: /recharge?market=pakistan|bangladesh&payjn_ref=...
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
    if (!selectedPack) {
      setActionError("Please select a coin package first.");
      return;
    }
    const chosenCh = selectedPack.channels.find((c) => c.channel === selectedChannel);
    if (!chosenCh || !chosenCh.available) {
      setActionError("Selected wallet does not support this pack amount. Please choose another pack or wallet.");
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
  const feePct = catalog?.feePercent ?? (market === "pakistan" ? 10 : 8.5);
  const marketLabel = catalog?.label ?? (market === "pakistan" ? "Pakistan" : "Bangladesh");
  const selectedChannelMeta = selectedPack?.channels.find((c) => c.channel === selectedChannel);

  return (
    <div className="space-y-8">
      {/* Fee / FX transparency banner */}
      <div className="rounded-2xl border border-amber-400/25 bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-emerald-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <span>{market === "pakistan" ? "Top Up from Pakistan (PKR)" : "Top Up from Bangladesh (BDT)"}</span>
            <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-300">
              +{feePct}% gateway fee included
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-300">
            Prices are converted from net INR{" "}
            {catalog ? `(₹1 = ${catalog.fxRate} ${currencyLabel})` : ""} and include the{" "}
            <strong className="text-amber-300">{feePct}%</strong> local wallet processing fee charged by PAYJN. Coins credit automatically once payment succeeds.
          </p>
        </div>
        <div className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300">
          <ShieldCheck className="h-4 w-4" />
          <span>Auto-credit via PAYJN</span>
        </div>
      </div>

      {/* Active / Returned Order Status */}
      {activeOrder && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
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
                  : "Waiting for PAYJN Confirmation"}
              </p>
              <p className="mt-0.5 text-xs text-zinc-200/90">
                Ref <code className="font-mono text-amber-200">{activeOrder.reference}</code> ·{" "}
                {activeOrder.amount.toLocaleString()} {activeOrder.currency}
                {activeOrder.channel ? ` via ${activeOrder.channel.toUpperCase()}` : ""}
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

      {/* Pack list */}
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-lg sm:text-xl font-black text-white">
              <Coins className="h-5 w-5 text-amber-400" />
              <span>Select Coin Package ({currencyLabel})</span>
            </h3>
            <p className="text-xs text-zinc-400">
              All amounts include the {feePct}% {marketLabel} pay-in processing fee.
            </p>
          </div>

          {hasFunPacks && (
            <div className="inline-flex rounded-xl border border-white/10 bg-black/40 p-1">
              <button
                type="button"
                onClick={() => {
                  setPackVersionFilter("target");
                  const first = catalog?.packs.find(
                    (p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "target" && p.available
                  );
                  if (first) setSelectedPackId(first.id);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  packVersionFilter === "target"
                    ? "bg-gradient-to-r from-amber-400 to-amber-500 text-zinc-950"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Gold + Super Coins
              </button>
              <button
                type="button"
                onClick={() => {
                  setPackVersionFilter("fun");
                  const first = catalog?.packs.find(
                    (p) => (p.version ?? (p.id.endsWith("_fun") ? "fun" : "target")) === "fun" && p.available
                  );
                  if (first) setSelectedPackId(first.id);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  packVersionFilter === "fun"
                    ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Fun (4× Gold Only)
              </button>
            </div>
          )}
        </div>

        {loadingCatalog ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16">
            <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
            <p className="text-xs text-zinc-400">Loading live {marketLabel} recharge prices...</p>
          </div>
        ) : catalogError ? (
          <div className="flex items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <span>{catalogError}</span>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            {visiblePacks.map((pack) => {
              const isSelected = pack.id === selectedPack?.id;
              const isFirstTier =
                Boolean(pack.firstRechargeTier) && !isTierClaimed(pack.firstRechargeTier as "A" | "B" | "C");
              const minChannelLimit = Math.min(...pack.channels.map((c) => c.minAmount));

              return (
                <button
                  key={pack.id}
                  type="button"
                  disabled={!pack.available}
                  onClick={() => setSelectedPackId(pack.id)}
                  aria-pressed={isSelected}
                  className={`group relative flex flex-col rounded-2xl p-3 sm:p-4 text-left transition-all duration-200 ${
                    !pack.available
                      ? "cursor-not-allowed border border-white/5 bg-[#0e0a1d]/50 opacity-45"
                      : isSelected
                      ? "scale-[1.02] border-2 border-amber-400 bg-gradient-to-b from-[#2b1d57] to-[#150f2e] shadow-[0_10px_40px_rgba(251,191,36,0.25)]"
                      : "border border-white/10 bg-gradient-to-b from-[#16102b] to-[#0e0a1d] hover:border-purple-400/50"
                  }`}
                >
                  {(pack.isPopular || pack.isBestValue || isFirstTier || pack.bonusGold > 0) && (
                    <span
                      className={`absolute -top-2.5 left-3 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-md ${
                        pack.isPopular
                          ? "bg-gradient-to-r from-pink-600 to-purple-600 text-white"
                          : pack.isBestValue
                          ? "bg-gradient-to-r from-amber-400 to-yellow-300 text-zinc-950"
                          : isFirstTier
                          ? "border border-amber-400 bg-amber-400/20 text-amber-300"
                          : "border border-purple-400/60 bg-purple-500/25 text-purple-200"
                      }`}
                    >
                      {pack.isPopular ? (
                        <Flame className="h-3 w-3" />
                      ) : pack.isBestValue ? (
                        <Star className="h-3 w-3" />
                      ) : (
                        <Gift className="h-3 w-3" />
                      )}
                      {pack.isPopular
                        ? "Popular"
                        : pack.isBestValue
                        ? "Best value"
                        : isFirstTier
                        ? "First gift"
                        : `+${pack.bonusPercent}% Gold`}
                    </span>
                  )}

                  <div className="mt-1 flex items-center gap-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-300/25 to-amber-600/10">
                      <Coins className="h-5 w-5 text-amber-300" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[17px] sm:text-lg font-black leading-tight tracking-tight text-white">
                        {pack.totalGold.toLocaleString("en-IN")}
                      </div>
                      <div className="text-[10px] font-bold uppercase text-amber-300/80">Gold Coins</div>
                    </div>
                  </div>

                  {pack.bonusGold > 0 ? (
                    <div className="mt-2.5 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-2 py-1 text-[11px] font-bold text-emerald-300">
                      {pack.baseGold.toLocaleString("en-IN")} + {pack.bonusGold.toLocaleString("en-IN")} bonus
                    </div>
                  ) : (
                    <div className="mt-2.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-semibold text-zinc-400">
                      {pack.baseGold.toLocaleString("en-IN")} base Gold
                    </div>
                  )}

                  <div className="mt-2 space-y-1.5">
                    {pack.superCoins > 0 ? (
                      <div className="flex items-center gap-1.5 text-[11px] font-black text-purple-200">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-purple-300" />
                        <span className="leading-tight">{pack.superCoins.toLocaleString("en-IN")} Super Coins</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        <span>Gold-only Fun pack</span>
                      </div>
                    )}
                    {pack.exp > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px] font-black text-pink-200">
                        <Crown className="h-3.5 w-3.5 shrink-0 text-pink-300" />
                        <span>+{pack.exp.toLocaleString("en-IN")} SVIP EXP</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-auto pt-3">
                    <div className="mb-1.5 flex items-baseline justify-between gap-1 text-[10px] text-zinc-400">
                      <span>₹{pack.netInr.toLocaleString("en-IN")} base</span>
                      <span className="font-bold text-amber-300">+{pack.feePercent}% fee</span>
                    </div>
                    <div
                      className={`w-full rounded-xl py-2 text-center text-sm sm:text-base font-black tracking-tight transition-colors ${
                        !pack.available
                          ? "bg-white/[0.04] text-zinc-500"
                          : isSelected
                          ? "bg-gradient-to-r from-amber-300 to-amber-500 text-zinc-950 shadow-md"
                          : "bg-white/[0.07] text-white group-hover:bg-white/[0.12]"
                      }`}
                    >
                      {pack.localAmount.toLocaleString()} {currencyLabel}
                    </div>
                    {!pack.available && Number.isFinite(minChannelLimit) && (
                      <p className="mt-1 text-center text-[10px] text-zinc-500">
                        Min {minChannelLimit.toLocaleString()} {currencyLabel}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Wallet & Checkout Form */}
      {selectedPack && !loadingCatalog && !catalogError && (
        <form
          id="payjn-checkout"
          onSubmit={handleSubmitTopup}
          className="scroll-mt-24 space-y-6 rounded-3xl border border-purple-500/20 bg-gradient-to-r from-[#17122b] via-[#110d21] to-[#0d0918] p-5 sm:p-6 shadow-2xl"
        >
          {/* Wallet selector */}
          <div>
            <label className="mb-2.5 block text-xs font-bold uppercase tracking-wider text-zinc-300">
              Select {marketLabel} Wallet
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {selectedPack.channels.map((ch) => {
                const isSelected = selectedChannel === ch.channel;
                const accent = getWalletMeta(ch.channel)?.accent ?? "border-amber-400 bg-amber-400/15";
                const tooLow = selectedPack.localAmount < ch.minAmount;
                const tooHigh = selectedPack.localAmount > ch.maxAmount;
                return (
                  <button
                    key={ch.channel}
                    type="button"
                    disabled={!ch.available}
                    onClick={() => setSelectedChannel(ch.channel)}
                    className={`relative flex items-center gap-3 rounded-2xl border p-3 text-left transition-all ${
                      !ch.available
                        ? "cursor-not-allowed border-white/10 bg-black/30 opacity-45"
                        : isSelected
                        ? `${accent} ring-1 ring-white/20 text-white`
                        : "border-white/10 bg-black/40 text-zinc-300 hover:border-white/25"
                    }`}
                  >
                    <WalletLogo channel={ch.channel} />
                    <div className="min-w-0">
                      <div className="truncate text-xs sm:text-sm font-bold">{ch.displayName}</div>
                      <div className="mt-0.5 text-[10px] text-zinc-400">
                        {ch.available
                          ? `${ch.minAmount.toLocaleString()}–${ch.maxAmount.toLocaleString()} ${currencyLabel}`
                          : tooLow
                          ? `Min ${ch.minAmount.toLocaleString()} ${currencyLabel}`
                          : tooHigh
                          ? `Max ${ch.maxAmount.toLocaleString()} ${currencyLabel}`
                          : "Unavailable"}
                      </div>
                    </div>
                    {isSelected && ch.available && (
                      <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-white text-black">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Customer fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                Full Name *
              </label>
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
              <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                Wallet Mobile Number *
              </label>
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
              <label className="mb-1.5 block text-xs font-semibold text-zinc-300">
                Email (optional if signed in)
              </label>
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

          {/* Price breakdown + Submit */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 border-t border-white/10 pt-5">
            <div>
              {session && user ? (
                <div className="mb-2 flex items-center gap-2 text-xs text-zinc-300">
                  <span className="text-zinc-400">Recharging account:</span>
                  <strong className="text-white">{user.displayName || user.username}</strong>
                  <span className="rounded border border-purple-500/20 bg-purple-500/10 px-1.5 py-0.5 font-mono text-purple-300">
                    ID: {user.displayId || user.userId.slice(-6).toUpperCase()}
                  </span>
                </div>
              ) : (
                <div className="mb-2 text-xs font-medium text-amber-300">
                  Please sign in to credit this top-up to your Gappey account.
                </div>
              )}

              <div className="text-xs font-bold uppercase text-zinc-400">Total Payable Amount</div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                <span className="text-3xl font-black text-white">
                  {selectedPack.localAmount.toLocaleString()} {currencyLabel}
                </span>
                <span className="text-xs text-zinc-400">
                  (₹{selectedPack.netInr.toLocaleString("en-IN")} × {selectedPack.fxRate} = {selectedPack.baseLocalAmount.toLocaleString()} + {selectedPack.feePercent}% fee {selectedPack.feeLocalAmount.toLocaleString()})
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                <span className="flex items-center gap-1 text-amber-300 font-semibold">
                  <Coins className="h-3.5 w-3.5" /> {selectedPack.totalGold.toLocaleString("en-IN")} Gold
                  {selectedPack.superCoins > 0 ? ` + ${selectedPack.superCoins.toLocaleString("en-IN")} SC` : ""}
                </span>
                <span>•</span>
                <span className="flex items-center gap-1 text-emerald-400">
                  <Zap className="h-3.5 w-3.5" /> Instant Auto-Credit
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !catalog?.configured || !selectedPack.available || !selectedChannelMeta?.available}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-pink-500 to-purple-600 px-8 py-3.5 text-sm sm:text-base font-black text-zinc-950 shadow-[0_0_30px_rgba(255,215,0,0.3)] transition-all hover:scale-[1.02] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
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

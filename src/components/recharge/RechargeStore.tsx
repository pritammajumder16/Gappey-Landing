"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Coins,
  Sparkles,
  ShieldCheck,
  Zap,
  Gift,
  AlertCircle,
  Loader2,
  LogIn,
  LogOut,
  ChevronDown,
  HelpCircle,
  CreditCard,
  QrCode,
  Flame,
  Star,
  Clock,
  RefreshCw,
  ArrowUpRight,
  Send,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  CashfreeTier,
  CashfreeVerifyResponse,
  fetchCashfreeTiers,
  createCashfreeOrder,
  verifyCashfreePayment,
} from "@/lib/api";
import { initiateCashfreeCheckout } from "@/lib/cashfree";
import PaymentCelebrationModal from "./PaymentCelebrationModal";
import PayjnTopupPanel from "./PayjnTopupPanel";

const FIRST_RECHARGE_BONUS_INFO: Record<
  "A" | "B" | "C",
  { netInr: number; packId: string; targetBonus: number; funBonus: number; perk: string }
> = {
  A: {
    netInr: 50,
    packId: "topup_59",
    targetBonus: 250_000,
    funBonus: 1_000_000,
    perk: "Frame + Ride + Bubble",
  },
  B: {
    netInr: 500,
    packId: "topup_579",
    targetBonus: 2_000_000,
    funBonus: 8_000_000,
    perk: "60d Frame/Ride + VIP",
  },
  C: {
    netInr: 5000,
    packId: "topup_5799",
    targetBonus: 25_000_000,
    funBonus: 100_000_000,
    perk: "Perm 4-Char ID + Sovereign Set",
  },
};

export default function RechargeStore() {
  const searchParams = useSearchParams();
  const { session, user, wallet, openAuthModal, logout, refreshWallet } = useAuth();

  const [tiers, setTiers] = useState<CashfreeTier[]>([]);
  const [tiersLoading, setTiersLoading] = useState(true);
  const [packVersion, setPackVersion] = useState<"fun" | "target">("fun");
  const [selectedTierId, setSelectedTierId] = useState<string>("topup_119_fun");
  const [loading, setLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null);
  const [isPollingPending, setIsPollingPending] = useState(false);
  const [celebrationReceipt, setCelebrationReceipt] = useState<CashfreeVerifyResponse | null>(null);
  const [faqOpenIndex, setFaqOpenIndex] = useState<number | null>(null);
  const [regionTab, setRegionTab] = useState<"india" | "pakistan" | "bangladesh">(() => {
    const m = searchParams.get("market");
    return m === "pakistan" || m === "bangladesh" ? m : "india";
  });

  useEffect(() => {
    const m = searchParams.get("market");
    if (m === "pakistan" || m === "bangladesh") {
      setRegionTab(m);
    }
  }, [searchParams]);

  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Load tiers dynamically from backend extended tiers endpoint
  useEffect(() => {
    let alive = true;

    fetchCashfreeTiers()
      .then((data) => {
        if (!alive) return;
        if (data && data.length > 0) {
          const sorted = [...data].sort(
            (a, b) => (a.webPrice || a.netInr || a.inrPrice) - (b.webPrice || b.netInr || b.inrPrice)
          );
          setTiers(sorted);
          if (sorted.some((t) => t.id === "topup_119")) {
            setSelectedTierId("topup_119");
          } else {
            setSelectedTierId(sorted[0].id);
          }
        }
      })
      .catch((err) => {
        console.warn("Failed to fetch backend packs:", err);
        setActionError("Unable to load latest coin catalog. Please check your connection and refresh.");
      })
      .finally(() => {
        if (alive) setTiersLoading(false);
      });

    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  // Bounded polling for pending orders (up to 8 attempts, 2.5s apart = ~20 seconds max)
  const pollOrderVerification = useCallback(
    async (orderId: string, token: string) => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }

      setIsPollingPending(true);
      setPendingOrderId(orderId);
      let attempts = 0;
      const MAX_ATTEMPTS = 8;

      const runCheck = async () => {
        attempts += 1;
        try {
          const res = await verifyCashfreePayment(orderId, token);
          if (res.success) {
            if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
            setIsPollingPending(false);
            setPendingOrderId(null);
            setCelebrationReceipt(res);
            await refreshWallet();
            return;
          }
        } catch {
          // keep polling until max attempts
        }

        if (attempts >= MAX_ATTEMPTS) {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsPollingPending(false);
        }
      };

      await runCheck();
      pollIntervalRef.current = setInterval(() => {
        void runCheck();
      }, 2500);
    },
    [refreshWallet]
  );

  const handleVerifyOrder = useCallback(
    async (orderId: string, token: string) => {
      try {
        setLoading(true);
        setActionError(null);
        const res = await verifyCashfreePayment(orderId, token);
        if (res.success) {
          setCelebrationReceipt(res);
          await refreshWallet();
        } else {
          await pollOrderVerification(orderId, token);
        }
      } catch (err: unknown) {
        console.warn("Verify order error:", err);
        await pollOrderVerification(orderId, token);
      } finally {
        setLoading(false);
      }
    },
    [refreshWallet, pollOrderVerification]
  );

  useEffect(() => {
    const orderIdParam = searchParams.get("order_id");
    if (!orderIdParam || !session?.accessToken) return;

    const timer = setTimeout(() => {
      void handleVerifyOrder(orderIdParam, session.accessToken);
    }, 0);
    return () => clearTimeout(timer);
  }, [searchParams, session, handleVerifyOrder]);

  const hasFunPacks = useMemo(() => tiers.some((t) => t.id.endsWith("_fun")), [tiers]);
  const visibleTiers = useMemo(() => {
    if (!hasFunPacks) return tiers;
    return tiers.filter((t) => (packVersion === "fun" ? t.id.endsWith("_fun") : !t.id.endsWith("_fun")));
  }, [tiers, hasFunPacks, packVersion]);

  const selectedTier =
    visibleTiers.find((t) => t.id === selectedTierId) || visibleTiers[0] || tiers[0];
  const selectedWebPrice =
    selectedTier?.webPrice ?? selectedTier?.netInr ?? selectedTier?.inrPrice ?? 10;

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

  const unclaimedFirstTiers = useMemo(
    () => (["A", "B", "C"] as const).filter((k) => !isTierClaimed(k)),
    [isTierClaimed]
  );

  const handleSwitchVersion = (next: "target" | "fun") => {
    setPackVersion(next);
    const matching = tiers.filter((t) => (next === "fun" ? t.id.endsWith("_fun") : !t.id.endsWith("_fun")));
    const currentBase = selectedTierId.replace(/_fun$/, "");
    const counterpart = next === "fun" ? `${currentBase}_fun` : currentBase;
    if (matching.some((t) => t.id === counterpart)) {
      setSelectedTierId(counterpart);
    } else if (matching[0]) {
      setSelectedTierId(matching[0].id);
    }
  };

  const handleProceedToPayment = async () => {
    if (!session?.accessToken) {
      openAuthModal("login");
      return;
    }
    if (!selectedTier) {
      setActionError("Please select a top-up pack first.");
      return;
    }

    setActionError(null);
    setLoading(true);
    try {
      const orderRes = await createCashfreeOrder(selectedTier.id, session.accessToken);
      const checkoutRes = await initiateCashfreeCheckout(orderRes.paymentSessionId);
      if (checkoutRes.success) {
        await handleVerifyOrder(orderRes.orderId, session.accessToken);
      } else if (checkoutRes.error) {
        if (
          !checkoutRes.error.toLowerCase().includes("cancel") &&
          !checkoutRes.error.toLowerCase().includes("closed")
        ) {
          setActionError(checkoutRes.error);
        }
      }
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Failed to initiate payment. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {celebrationReceipt && (
        <PaymentCelebrationModal
          receipt={celebrationReceipt}
          onClose={() => setCelebrationReceipt(null)}
        />
      )}

      {/* USER ACCOUNT BAR */}
      <div className="mb-5 p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-[#171128] via-[#100b1d] to-[#0c0817] border border-purple-500/20 shadow-[0_10px_40px_rgba(0,0,0,0.6)] backdrop-blur-xl">
        {session && user ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="relative w-11 h-11 rounded-2xl p-0.5 bg-gradient-to-tr from-purple-500 to-amber-400">
                <div className="w-full h-full rounded-[14px] overflow-hidden bg-black flex items-center justify-center font-bold text-base text-amber-300">
                  {user.avatarUrl ? (
                    <Image
                      src={user.avatarUrl}
                      alt={user.displayName || user.username}
                      width={44}
                      height={44}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (user.displayName || user.username || "U").charAt(0).toUpperCase()
                  )}
                </div>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-white">
                    {user.displayName || user.username}
                  </h2>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/30 text-purple-300">
                    ID: {user.displayId || user.userId.slice(-6).toUpperCase()}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">@{user.username}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-400/30 flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-400" />
                <div>
                  <div className="text-[10px] uppercase font-bold text-amber-400/80 leading-none">Gold</div>
                  <div className="text-sm font-black text-amber-300">
                    {(wallet?.goldCoins ?? 0).toLocaleString("en-IN")}
                  </div>
                </div>
              </div>

              <div className="px-3 py-1.5 rounded-xl bg-pink-500/10 border border-pink-400/30 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-pink-400" />
                <div>
                  <div className="text-[10px] uppercase font-bold text-pink-400/80 leading-none">Super</div>
                  <div className="text-sm font-black text-pink-300">
                    {(wallet?.superCoins ?? 0).toLocaleString("en-IN")}
                  </div>
                </div>
              </div>

              <button
                onClick={logout}
                title="Sign Out"
                className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-300">
                <LogIn className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white">Sign in to Top Up Coins</h2>
                <p className="text-xs text-zinc-400">
                  Connect your account for instant direct delivery to your Gappey wallet.
                </p>
              </div>
            </div>

            <button
              onClick={() => openAuthModal("login")}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 text-white font-bold text-xs sm:text-sm shadow-lg shadow-purple-600/30 hover:scale-[1.02] active:scale-[0.98] transition-all"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </button>
          </div>
        )}
      </div>

      {/* PUBLIC SEND MONEY LINK BAR */}
      <Link
        href="/partner-portal"
        className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] px-4 py-3 text-xs text-emerald-100 hover:bg-emerald-500/15 transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <Send className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            <strong className="text-white">Offline transfer or custom amount?</strong> Send Money directly from India, Bangladesh, or Pakistan — no login required.
          </span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 font-bold text-emerald-300">
          Send Money <ArrowUpRight className="h-3.5 w-3.5" />
        </span>
      </Link>

      {/* REGION TABS: INDIA / PAKISTAN / BANGLADESH (no fee text) */}
      <div className="mb-7 grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-[#0d0919] p-1.5">
        <button
          type="button"
          onClick={() => setRegionTab("india")}
          aria-pressed={regionTab === "india"}
          className={`flex flex-col items-center justify-center rounded-xl px-3 py-3 text-center transition-all ${
            regionTab === "india"
              ? "bg-gradient-to-r from-amber-300 to-amber-500 text-zinc-950 shadow-lg shadow-amber-500/20"
              : "text-zinc-300 hover:bg-white/5 hover:text-white"
          }`}
        >
          <span className="text-xs sm:text-sm font-black">India</span>
          <span className={`text-[10px] sm:text-[11px] font-semibold ${regionTab === "india" ? "text-zinc-900/80" : "text-zinc-400"}`}>
            INR · UPI / Cards
          </span>
        </button>
        <button
          type="button"
          onClick={() => setRegionTab("pakistan")}
          aria-pressed={regionTab === "pakistan"}
          className={`flex flex-col items-center justify-center rounded-xl px-3 py-3 text-center transition-all ${
            regionTab === "pakistan"
              ? "bg-gradient-to-r from-emerald-400 to-teal-500 text-zinc-950 shadow-lg shadow-emerald-500/20"
              : "text-zinc-300 hover:bg-white/5 hover:text-white"
          }`}
        >
          <span className="text-xs sm:text-sm font-black">Pakistan</span>
          <span className={`text-[10px] sm:text-[11px] font-semibold ${regionTab === "pakistan" ? "text-zinc-900/80" : "text-zinc-400"}`}>
            PKR · JazzCash / Easypaisa
          </span>
        </button>
        <button
          type="button"
          onClick={() => setRegionTab("bangladesh")}
          aria-pressed={regionTab === "bangladesh"}
          className={`flex flex-col items-center justify-center rounded-xl px-3 py-3 text-center transition-all ${
            regionTab === "bangladesh"
              ? "bg-gradient-to-r from-pink-500 to-fuchsia-500 text-white shadow-lg shadow-pink-500/20"
              : "text-zinc-300 hover:bg-white/5 hover:text-white"
          }`}
        >
          <span className="text-xs sm:text-sm font-black">Bangladesh</span>
          <span className={`text-[10px] sm:text-[11px] font-semibold ${regionTab === "bangladesh" ? "text-pink-50/90" : "text-zinc-400"}`}>
            BDT · bKash / Nagad
          </span>
        </button>
      </div>

      {regionTab !== "india" ? (
        <div className="mb-12">
          <PayjnTopupPanel market={regionTab} />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header + Target / Fun Tab Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-black text-white">
                <Coins className="h-5 w-5 text-amber-400" />
                <span>Choose a Pack</span>
              </h3>
              <p className="text-xs text-zinc-400">
                Direct net INR pricing with instant delivery via Cashfree.
              </p>
            </div>

            {hasFunPacks && (
              <div className="inline-flex rounded-xl border border-white/10 bg-[#0d0919] p-1">
                <button
                  type="button"
                  onClick={() => handleSwitchVersion("fun")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
                    packVersion === "fun"
                      ? "bg-gradient-to-r from-purple-500 to-pink-500 text-white shadow-md"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <Coins className="h-3.5 w-3.5" />
                  Fun (4× Gold)
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchVersion("target")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-all ${
                    packVersion === "target"
                      ? "bg-gradient-to-r from-amber-300 to-amber-500 text-zinc-950 shadow-md"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Target (Gold + SC)
                </button>
              </div>
            )}
          </div>

          {/* Compact First Recharge Bonus Strip */}
          {unclaimedFirstTiers.length > 0 && (
            <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/10 via-fuchsia-500/10 to-purple-500/10 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300 mr-1">
                  <Gift className="h-3.5 w-3.5" /> First Recharge Bonus:
                </span>
                {unclaimedFirstTiers.map((tierKey) => {
                  const info = FIRST_RECHARGE_BONUS_INFO[tierKey];
                  const targetPackId = packVersion === "fun" ? `${info.packId}_fun` : info.packId;
                  const bonusGold = packVersion === "fun" ? info.funBonus : info.targetBonus;
                  const isSelected = selectedTier?.id === targetPackId;
                  return (
                    <button
                      key={tierKey}
                      type="button"
                      onClick={() => setSelectedTierId(targetPackId)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition-all ${
                        isSelected
                          ? "border-amber-300 bg-amber-400 text-zinc-950"
                          : "border-amber-400/30 bg-black/30 text-amber-100 hover:border-amber-300/60"
                      }`}
                    >
                      <span>₹{info.netInr.toLocaleString("en-IN")}:</span>
                      <span className="font-black">+{bonusGold.toLocaleString("en-IN")}</span>
                      <span className={isSelected ? "text-zinc-900/80" : "text-amber-300/80"}>
                        + {info.perk}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Clean, Compact, Beautiful India Cards */}
          {tiersLoading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
              <p className="text-xs text-zinc-400">Loading coin packages...</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
              {visibleTiers.map((tier) => {
                const isSelected = tier.id === selectedTier?.id;
                const webPrice = tier.webPrice || tier.netInr || tier.inrPrice;
                const totalGold = tier.totalGold || tier.totalCoins || tier.baseGold || tier.baseCoins;
                const firstTierKey =
                  tier.firstRechargeTier && !isTierClaimed(tier.firstRechargeTier as "A" | "B" | "C")
                    ? (tier.firstRechargeTier as "A" | "B" | "C")
                    : null;
                const firstBonusGold = firstTierKey
                  ? packVersion === "fun"
                    ? FIRST_RECHARGE_BONUS_INFO[firstTierKey].funBonus
                    : FIRST_RECHARGE_BONUS_INFO[firstTierKey].targetBonus
                  : 0;

                return (
                  <button
                    type="button"
                    key={tier.id}
                    onClick={() => setSelectedTierId(tier.id)}
                    aria-pressed={isSelected}
                    className={`group relative flex flex-col items-center rounded-2xl px-3 pt-5 pb-3.5 text-center transition-all duration-200 ${
                      isSelected
                        ? "bg-gradient-to-b from-[#302060] via-[#1c133a] to-[#120c26] border-2 border-amber-400 shadow-[0_10px_35px_rgba(251,191,36,0.28)] -translate-y-0.5"
                        : "bg-gradient-to-b from-[#17112c] to-[#0d091c] border border-white/10 hover:border-amber-400/40 hover:-translate-y-0.5"
                    }`}
                  >
                    {(tier.isPopular || tier.isBestValue || firstTierKey) && (
                      <span
                        className={`absolute -top-2.5 z-10 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-lg ${
                          tier.isPopular
                            ? "bg-gradient-to-r from-pink-500 to-purple-500 text-white shadow-pink-500/30"
                            : tier.isBestValue
                            ? "bg-gradient-to-r from-amber-300 to-yellow-400 text-zinc-950 shadow-amber-400/30"
                            : "bg-gradient-to-r from-emerald-400 to-teal-400 text-zinc-950 shadow-emerald-500/30"
                        }`}
                      >
                        {tier.isPopular ? (
                          <Flame className="h-3 w-3" />
                        ) : tier.isBestValue ? (
                          <Star className="h-3 w-3" />
                        ) : (
                          <Gift className="h-3 w-3" />
                        )}
                        {tier.isPopular ? "Popular" : tier.isBestValue ? "Best Value" : "First Gift"}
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

                    <div className="text-base sm:text-lg font-black leading-none tracking-tight text-white">
                      {totalGold.toLocaleString("en-IN")}
                    </div>
                    <div className="mt-1 text-[10px] font-bold uppercase tracking-widest text-amber-300/80">
                      Gold Coins
                    </div>
                    <div className="mt-1.5 inline-flex items-center rounded-full bg-amber-400/15 border border-amber-400/40 px-2 py-0.5 text-[10px] font-black tracking-wide text-amber-300">
                      +20% Extra Gold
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
                      ₹{webPrice.toLocaleString("en-IN")}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* ERROR NOTICE */}
          {actionError && (
            <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-sm text-red-300">
              <AlertCircle className="w-5 h-5 shrink-0 text-red-400 mt-0.5" />
              <div className="flex-1">
                <span>{actionError}</span>
                <button
                  onClick={() => setActionError(null)}
                  className="block text-xs text-red-400 hover:text-white mt-1 underline"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* PENDING ORDER BANNER */}
          {pendingOrderId && (
            <div className="p-4 sm:p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm text-amber-200">
              <div className="flex items-start gap-3">
                {isPollingPending ? (
                  <RefreshCw className="w-5 h-5 text-amber-400 shrink-0 animate-spin mt-0.5" />
                ) : (
                  <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-bold text-white">Payment Processing</p>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    Order <code className="font-mono text-amber-300">{pendingOrderId}</code> is being confirmed by Cashfree.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  type="button"
                  disabled={isPollingPending}
                  onClick={() => {
                    if (session?.accessToken && pendingOrderId) {
                      void handleVerifyOrder(pendingOrderId, session.accessToken);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 text-xs font-bold transition disabled:opacity-50"
                >
                  {isPollingPending ? "Checking..." : "Check Status"}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingOrderId(null)}
                  className="text-xs text-zinc-400 hover:text-white px-2 py-1"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* CHECKOUT ACTION BAR */}
          <div
            id="checkout"
            className="scroll-mt-24 p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-[#17122b] via-[#110d21] to-[#0d0918] border border-purple-500/20 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-5"
          >
            <div>
              {session && user ? (
                <div className="mb-1.5 flex items-center gap-2 text-xs text-zinc-300">
                  <span className="text-zinc-400">Account:</span>
                  <strong className="text-white">{user.displayName || user.username}</strong>
                  <span className="font-mono text-purple-300 bg-purple-500/10 px-1.5 py-0.5 rounded border border-purple-500/20">
                    ID: {user.displayId || user.userId.slice(-6).toUpperCase()}
                  </span>
                </div>
              ) : (
                <div className="mb-1.5 text-xs text-amber-300 font-medium">
                  Please sign in to credit coins to your Gappey account.
                </div>
              )}

              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className="text-3xl font-black text-white">₹{selectedWebPrice.toLocaleString("en-IN")}</span>
                {selectedTier && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-300">
                    <Coins className="w-3.5 h-3.5" />
                    {(selectedTier.totalGold || selectedTier.totalCoins || selectedTier.baseGold || 0).toLocaleString("en-IN")} Gold
                    {selectedTier.superCoins > 0 ? ` + ${selectedTier.superCoins.toLocaleString("en-IN")} SC` : ""}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs text-zinc-400 mt-1.5">
                <span className="flex items-center gap-1 text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" /> Verified Checkout
                </span>
                <span>•</span>
                <span className="flex items-center gap-1 text-purple-300">
                  <Zap className="w-3.5 h-3.5" /> Instant Delivery
                </span>
              </div>
            </div>

            <button
              onClick={handleProceedToPayment}
              disabled={loading || tiersLoading}
              className="px-8 py-3.5 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-pink-500 text-zinc-950 font-black text-sm sm:text-base shadow-[0_0_25px_rgba(251,191,36,0.28)] hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none transition-all flex items-center justify-center gap-2"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : session ? (
                <>
                  <Coins className="w-5 h-5 text-zinc-950" />
                  <span>Pay ₹{selectedWebPrice.toLocaleString("en-IN")}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-5 h-5 text-zinc-950" />
                  <span>Sign In to Pay ₹{selectedWebPrice.toLocaleString("en-IN")}</span>
                </>
              )}
            </button>
          </div>

          {/* SUPPORTED PAYMENT METHODS */}
          <div className="p-5 rounded-3xl bg-zinc-900/40 border border-white/5 text-center mb-10">
            <h4 className="text-[11px] uppercase tracking-widest font-bold text-zinc-400 mb-3">
              Secure Payment Powered by Cashfree
            </h4>
            <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs text-zinc-300">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/5">
                <QrCode className="w-4 h-4 text-emerald-400" />
                <span>UPI (GPay / PhonePe / Paytm)</span>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/5">
                <CreditCard className="w-4 h-4 text-purple-400" />
                <span>Visa, Mastercard &amp; RuPay</span>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/5">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>NetBanking</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RECHARGE FAQS ACCORDION */}
      <div className="mt-10">
        <h3 className="text-xl font-black text-white text-center mb-6 flex items-center justify-center gap-2">
          <HelpCircle className="w-5 h-5 text-purple-400" />
          <span>Frequently Asked Questions</span>
        </h3>

        <div className="space-y-3">
          {[
            {
              q: "What is the difference between Target and Fun packs?",
              a: "Target packs include both Gold Coins and Super Coins (used for SVIP and Super gifts). Fun packs are Gold-only and give 4× Gold Coins.",
            },
            {
              q: "How fast are coins added to my Gappey account?",
              a: "Coins are delivered automatically as soon as your payment is confirmed.",
            },
            {
              q: "How do First Recharge Bonuses work?",
              a: "First-recharge tiers (₹50, ₹500, and ₹5,000 net equivalents) unlock bonus Gold Coins plus exclusive frames, rides, bubbles, and trials once per account.",
            },
            {
              q: "Where can I send an offline / custom payment?",
              a: "Use the Send Money page (/partner-portal) to send any custom amount from India, Bangladesh, or Pakistan without logging in (just paste your Gappey ID).",
            },
            {
              q: "What if money was deducted but coins haven't arrived?",
              a: "Click 'Check Status' on the order banner or email gappeyindia@gmail.com with your order reference ID.",
            },
          ].map((faq, idx) => {
            const isOpen = faqOpenIndex === idx;
            return (
              <div
                key={idx}
                className="rounded-2xl bg-[#120d22]/70 border border-white/5 overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setFaqOpenIndex(isOpen ? null : idx)}
                  className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-4 text-sm sm:text-base font-bold text-white hover:text-purple-300"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 sm:px-5 sm:pb-5 text-xs sm:text-sm text-zinc-400 leading-relaxed border-t border-white/5 pt-3">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

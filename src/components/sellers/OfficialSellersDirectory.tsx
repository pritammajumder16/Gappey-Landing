"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Search,
  Send,
  ShieldAlert,
  Store,
} from "lucide-react";
import { fetchPublicSellers, type PublicSeller } from "@/lib/api";

const COUNTRY_META: Record<string, { label: string; flag: string }> = {
  ALL: { label: "All Countries", flag: "🌐" },
  IN: { label: "India", flag: "🇮🇳" },
  PK: { label: "Pakistan", flag: "🇵🇰" },
  BD: { label: "Bangladesh", flag: "🇧🇩" },
  PH: { label: "Philippines", flag: "🇵🇭" },
  ID: { label: "Indonesia", flag: "🇮🇩" },
  NP: { label: "Nepal", flag: "🇳🇵" },
  LK: { label: "Sri Lanka", flag: "🇱🇰" },
  MY: { label: "Malaysia", flag: "🇲🇾" },
  VN: { label: "Vietnam", flag: "🇻🇳" },
  TH: { label: "Thailand", flag: "🇹🇭" },
  SA: { label: "Saudi Arabia", flag: "🇸🇦" },
  AE: { label: "UAE", flag: "🇦🇪" },
  EG: { label: "Egypt", flag: "🇪🇬" },
  IQ: { label: "Iraq", flag: "🇮🇶" },
  KW: { label: "Kuwait", flag: "🇰🇼" },
  QA: { label: "Qatar", flag: "🇶🇦" },
  TR: { label: "Turkey", flag: "🇹🇷" },
  MA: { label: "Morocco", flag: "🇲🇦" },
  NG: { label: "Nigeria", flag: "🇳🇬" },
  BR: { label: "Brazil", flag: "🇧🇷" },
  US: { label: "USA", flag: "🇺🇸" },
  GB: { label: "UK", flag: "🇬🇧" },
  AU: { label: "Australia", flag: "🇦🇺" },
};

const CORE_ORDER = ["IN", "PK", "BD", "PH", "ID"];

function countryInfo(code: string) {
  return COUNTRY_META[code] ?? { label: code, flag: "🌍" };
}

export default function OfficialSellersDirectory() {
  const [sellers, setSellers] = useState<PublicSeller[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCountry, setSelectedCountry] = useState("ALL");
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fetchPublicSellers()
      .then((list) => {
        if (alive) setSellers(list);
      })
      .catch((err) => {
        if (alive) setError(err?.message || "Could not load official sellers right now.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const countryTabs = useMemo(() => {
    const present = new Set(sellers.map((s) => s.country));
    const ordered = [
      ...CORE_ORDER,
      ...[...present].filter((c) => !CORE_ORDER.includes(c)).sort(),
    ];
    return ["ALL", ...ordered];
  }, [sellers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sellers.filter((s) => {
      if (selectedCountry !== "ALL" && s.country !== selectedCountry) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.gappeyId ?? "").toLowerCase().includes(q) ||
        s.wallets.some((w) => w.toLowerCase().includes(q)) ||
        countryInfo(s.country).label.toLowerCase().includes(q)
      );
    });
  }, [sellers, selectedCountry, query]);

  const copyGappeyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <section className="max-w-5xl mx-auto w-full px-4 sm:px-6 pb-20">
      {/* Safety notice */}
      <div className="mb-6 rounded-2xl border border-amber-400/25 bg-amber-400/10 px-4 py-3.5 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-amber-100/90 leading-relaxed">
          <strong className="text-amber-300">Safety reminder:</strong> Only contact verified sellers listed on{" "}
          <span className="font-semibold text-white">gappey.in/sellers</span>. Never share your Gappey password or OTP,
          and always confirm your exact Gappey ID before sending payment.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 mb-6">
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by seller name, Gappey ID, wallet (bKash, JazzCash, GCash, DANA...)"
            className="w-full rounded-xl bg-zinc-900/80 border border-white/10 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-purple-500/60"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {countryTabs.map((code) => {
            const info = countryInfo(code);
            const active = selectedCountry === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedCountry(code)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-colors border ${
                  active
                    ? "bg-amber-400 text-[#140b24] border-amber-400"
                    : "bg-zinc-900/70 text-zinc-300 border-white/10 hover:border-purple-400/40"
                }`}
              >
                <span>{info.flag}</span>
                <span>{info.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-400">
          <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
          <span className="text-sm">Loading verified sellers...</span>
        </div>
      ) : error ? (
        <div className="py-16 text-center rounded-2xl border border-red-500/20 bg-red-500/5 px-6">
          <p className="text-sm text-red-300">{error}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-white/10 bg-zinc-900/40 px-6">
          <Store className="w-10 h-10 text-zinc-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-white">No verified sellers listed yet</h3>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1.5 max-w-md mx-auto">
            {selectedCountry === "ALL"
              ? "Official sellers will appear here as soon as they are verified by our team."
              : `No verified sellers listed for ${countryInfo(selectedCountry).label} yet. Check back soon or contact support.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((s) => {
            const info = countryInfo(s.country);
            const roleLabel = s.role === "merchant" ? "Official Merchant" : "Official Coin Seller";
            return (
              <div
                key={s.id}
                className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#161028]/90 to-[#0e0a1a]/90 p-5 flex flex-col gap-3.5 hover:border-purple-500/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-extrabold text-white">{s.name}</h3>
                      <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5">
                      <span
                        className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border ${
                          s.role === "merchant"
                            ? "bg-amber-400/15 text-amber-300 border-amber-400/35"
                            : "bg-purple-500/15 text-purple-300 border-purple-400/35"
                        }`}
                      >
                        {roleLabel}
                      </span>
                      <span className="text-xs text-zinc-300 font-semibold">
                        {info.flag} {info.label}
                      </span>
                    </div>
                  </div>
                </div>

                {s.gappeyId ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-black/30 border border-white/5 px-3 py-2">
                    <span className="text-xs text-zinc-400">
                      Gappey ID: <strong className="text-white font-mono">{s.gappeyId}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => void copyGappeyId(s.gappeyId!)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-300 hover:text-white"
                    >
                      {copiedId === s.gappeyId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : null}

                {s.wallets.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {s.wallets.map((w) => (
                      <span
                        key={w}
                        className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-zinc-200"
                      >
                        {w}
                      </span>
                    ))}
                  </div>
                ) : null}

                {s.note ? <p className="text-xs text-zinc-400 leading-relaxed">{s.note}</p> : null}

                {(s.whatsapp || s.telegram) ? (
                  <div className="flex flex-wrap gap-2 pt-1 mt-auto">
                    {s.whatsapp ? (
                      <a
                        href={`https://wa.me/${s.whatsapp}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#071f15] font-extrabold text-xs py-2.5 px-3 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>WhatsApp</span>
                      </a>
                    ) : null}
                    {s.telegram ? (
                      <a
                        href={`https://t.me/${s.telegram}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-bold text-xs py-2.5 px-3 transition-colors"
                      >
                        <Send className="w-4 h-4" />
                        <span>Telegram</span>
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

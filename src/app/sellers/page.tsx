import React from "react";
import type { Metadata } from "next";
import { BadgeCheck } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import OfficialSellersDirectory from "@/components/sellers/OfficialSellersDirectory";

export const metadata: Metadata = {
  title: "Official Verified Sellers — Gappey",
  description:
    "Browse official, verified Gappey Merchants and Coin Sellers by country. Contact directly on WhatsApp or Telegram with accepted local payment methods.",
  alternates: {
    canonical: "https://gappey.in/sellers",
  },
  openGraph: {
    title: "Official Verified Sellers — Gappey",
    description:
      "Find verified Gappey Merchants and Coin Sellers in India, Pakistan, Bangladesh, Philippines, Indonesia, and worldwide.",
    url: "https://gappey.in/sellers",
    siteName: "Gappey",
    type: "website",
  },
};

export default function SellersPage() {
  return (
    <main className="min-h-screen bg-[#06060c] text-white selection:bg-pink-600 selection:text-white flex flex-col justify-between">
      <Navbar />

      <div className="pt-28 sm:pt-36 pb-8 text-center px-4 relative overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-emerald-500/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="relative z-10 max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-bold uppercase tracking-wider mb-3">
            <BadgeCheck className="w-3.5 h-3.5" />
            <span>Verified Global Directory</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight">
            Official{" "}
            <span className="bg-gradient-to-r from-amber-300 via-emerald-300 to-purple-400 bg-clip-text text-transparent">
              Coin Sellers
            </span>
          </h1>

          <p className="text-xs sm:text-base text-zinc-400 mt-2 max-w-xl mx-auto">
            Find verified Gappey Merchants and Coin Sellers in your country and reach them directly on WhatsApp or Telegram.
          </p>
        </div>
      </div>

      <OfficialSellersDirectory />

      <Footer />
    </main>
  );
}

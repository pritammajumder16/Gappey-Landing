import React, { Suspense } from "react";
import type { Metadata } from "next";
import { Loader2, ShieldCheck } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PartnerPortal from "@/components/payjn/PartnerPortal";

export const metadata: Metadata = {
  title: "Gappey Partner & Admin Payment Portal",
  description: "Authorized regional payment portal for Gappey Merchants, Coin Sellers, and Admins.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function PartnerPortalPage() {
  return (
    <main className="min-h-screen bg-[#06060c] text-white flex flex-col justify-between">
      <Navbar />

      <div className="pt-28 sm:pt-36 pb-6 text-center px-4 relative overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-emerald-600/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="relative z-10 max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold uppercase tracking-wider mb-3">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Official Gappey Payment Portal</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
            Send Money to Gappey
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-2 max-w-xl mx-auto">
            Send custom payments from India (INR), Bangladesh (BDT), or Pakistan (PKR) for offline recharge and user transactions. For instant automatic coin recharge, visit{" "}
            <a href="/recharge" className="text-amber-300 hover:underline font-semibold">
              /recharge
            </a>
            .
          </p>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="flex items-center justify-center py-24 text-zinc-400 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
            <span className="text-sm">Loading portal...</span>
          </div>
        }
      >
        <PartnerPortal />
      </Suspense>

      <Footer />
    </main>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function LandingPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkAuth() {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        router.push('/dashboard');
      } else {
        setLoading(false);
      }
    }
    checkAuth();
  }, [router]);

  if (loading) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent to-indigo-400 flex items-center justify-center animate-spin shadow-lg shadow-accent/20">
          <i className="fa-solid fa-clone text-white text-sm"></i>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto py-12 md:py-20 text-center relative z-10 space-y-12">
      
      {/* Hero Welcome Section */}
      <section className="glass-panel rounded-3xl p-8 sm:p-12 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-6 opacity-[0.03] text-9xl font-bold select-none text-white pointer-events-none">
          $
        </div>
        <div className="relative z-10 max-w-2xl mx-auto space-y-6">
          <span className="px-3 py-1 rounded-full text-[10px] uppercase tracking-widest font-semibold bg-accent/20 text-indigo-300 border border-accent/30">
            Now Live
          </span>
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-white mt-2 leading-tight">
            Flawless Expense Sharing <br />
            with <span className="text-accent">SplitX</span>
          </h1>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
            A premium, modern glassmorphic application to split expenses, track collective group balances, and settle debts easily with your friends. Inspired by design, built for convenience.
          </p>
          
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/signup"
              className="w-full sm:w-auto px-8 py-3.5 rounded-2xl text-sm font-semibold bg-accent hover:bg-accent/80 border border-accent/20 text-white transition shadow-lg shadow-accent/20 glow-hover flex items-center justify-center gap-2"
            >
              Get Started Free <i className="fa-solid fa-arrow-right text-xs"></i>
            </Link>
            <Link
              href="/login"
              className="w-full sm:w-auto px-8 py-3.5 rounded-2xl text-sm font-semibold glass-card border-white/10 text-slate-200 hover:text-white hover:bg-white/10 transition flex items-center justify-center"
            >
              Sign In Account
            </Link>
          </div>
        </div>
      </section>

      {/* Feature Cards Grid */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="glass-card rounded-2xl p-6 text-left bg-white/[0.01]">
          <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/20 text-accent flex items-center justify-center mb-4 text-base">
            <i className="fa-solid fa-scale-balanced"></i>
          </div>
          <h3 className="text-base font-bold text-white mb-2">Smart Splits</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Split expenses equally, by exact custom amounts, or by percentage splits. Fits any bill sharing scenario perfectly.
          </p>
        </div>

        <div className="glass-card rounded-2xl p-6 text-left bg-white/[0.01]">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-4 text-base">
            <i className="fa-solid fa-receipt"></i>
          </div>
          <h3 className="text-base font-bold text-white mb-2">Digital Receipts</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Upload JPG, PNG, or PDF images of your invoice directly to Supabase storage. Keep records clean and verified.
          </p>
        </div>

        <div className="glass-card rounded-2xl p-6 text-left bg-white/[0.01]">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mb-4 text-base">
            <i className="fa-solid fa-bolt"></i>
          </div>
          <h3 className="text-base font-bold text-white mb-2">Greedy Debt Resolution</h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Our background algorithm simplifies all transaction chains to resolve debts with the absolute minimum number of payments.
          </p>
        </div>
      </section>

      {/* Interface Demonstration Mockup */}
      <section className="glass-panel rounded-3xl p-6 sm:p-8 text-left relative overflow-hidden bg-white/[0.01]">
        <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase mb-6">SplitX Ledger Interface</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="space-y-4">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">Optimized for Trips, Housemates & Events</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Invite members instantly using copyable SplitX IDs. Share links for simple joining. Track who owes whom, update profiles, and view dynamic expense timelines with premium glassmorphism.
            </p>
            <div className="pt-2">
              <span className="inline-flex items-center gap-2 text-xs text-indigo-300 font-semibold">
                <i className="fa-solid fa-circle-check text-success"></i> Premium Apple-inspired Glassmorphism UI
              </span>
            </div>
          </div>
          
          <div className="space-y-3">
            <div className="glass-card rounded-2xl p-4 bg-white/[0.02] flex items-center justify-between border-white/5">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-accent to-purple-500 flex items-center justify-center text-white font-bold text-xs">A</div>
                <div>
                  <p className="text-xs font-medium text-white">Alex Rivera</p>
                  <p className="text-[10px] text-slate-500 font-mono">SPX-395827</p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">owes you</span>
                <span className="text-sm font-bold text-success">+$320.00</span>
              </div>
            </div>

            <div className="glass-card rounded-2xl p-4 bg-white/[0.02] flex items-center justify-between border-white/5">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-white font-bold text-xs">E</div>
                <div>
                  <p className="text-xs font-medium text-white">Elena Rostova</p>
                  <p className="text-[10px] text-slate-500 font-mono">SPX-482059</p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">you owe her</span>
                <span className="text-sm font-bold text-danger">-$120.00</span>
              </div>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
}

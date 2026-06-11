'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useQuery } from '@tanstack/react-query';
import { calculateGroupBalances, UserBalance, MemberProfile, Expense, ExpenseSplit, Settlement } from '@/lib/calculations';
import { formatCurrency } from '@/lib/utils';
import { SlideUp, FadeIn } from '@/components/animations';

interface GroupData {
  id: string;
  name: string;
  description: string | null;
  avatar_url: string | null;
  created_at: string;
}

interface DashboardGroup extends GroupData {
  memberCount: number;
  userNetBalance: number;
}

interface RecentExpense {
  id: string;
  title: string;
  amount: number;
  expense_date: string;
  group_name: string;
  group_id: string;
  paid_by_name: string;
  user_share: number;
}

export default function DashboardPage() {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  // Fetch all dashboard data: current user, groups, members, expenses, splits, settlements
  const { data: dashboardData, isLoading, error } = useQuery({
    queryKey: ['dashboard-data'],
    queryFn: async () => {
      // 1. Get Session
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/login');
        throw new Error('Not authenticated');
      }

      // 2. Fetch User Profile
      const { data: userProfile, error: profileErr } = await supabase
        .from('users')
        .select('*')
        .eq('id', session.user.id)
        .single();
      
      if (profileErr) throw profileErr;

      // 3. Fetch User Group Memberships
      const { data: memberships, error: memberErr } = await supabase
        .from('group_members')
        .select('group_id')
        .eq('user_id', session.user.id);
      
      if (memberErr) throw memberErr;

      const groupIds = (memberships || []).map((m) => m.group_id);
      if (groupIds.length === 0) {
        return {
          currentUser: userProfile,
          groups: [],
          recentExpenses: [],
          totalOwed: 0,
          totalOwe: 0,
        };
      }

      // 4. Fetch Groups Details
      const { data: groups, error: groupErr } = await supabase
        .from('groups')
        .select('*')
        .in('id', groupIds);
      
      if (groupErr) throw groupErr;

      // 5. Gather statistics for each group
      const dashboardGroups: DashboardGroup[] = [];
      const allExpenses: RecentExpense[] = [];
      let aggregatedOwed = 0;
      let aggregatedOwe = 0;

      for (const group of (groups || [])) {
        // Fetch group members
        const { data: members, error: mErr } = await supabase
          .from('group_members')
          .select('users(*)')
          .eq('group_id', group.id);
        
        // Fetch group expenses
        const { data: expenses, error: eErr } = await supabase
          .from('expenses')
          .select('*')
          .eq('group_id', group.id);

        // Fetch splits for these expenses
        let splits: ExpenseSplit[] = [];
        if (expenses && expenses.length > 0) {
          const expIds = expenses.map((e) => e.id);
          const { data: splitData } = await supabase
            .from('expense_splits')
            .select('*')
            .in('expense_id', expIds);
          splits = (splitData || []) as ExpenseSplit[];
        }

        // Fetch settlements
        const { data: settlements } = await supabase
          .from('settlements')
          .select('*')
          .eq('group_id', group.id);

        if (members) {
          const memberProfiles = members.map((m: any) => m.users) as MemberProfile[];
          const balances = calculateGroupBalances(
            memberProfiles,
            (expenses || []) as Expense[],
            splits,
            (settlements || []) as Settlement[]
          );

          const myBalance = balances[session.user.id];
          const userNetBalance = myBalance ? myBalance.netBalance : 0;

          if (userNetBalance > 0) {
            aggregatedOwed += userNetBalance;
          } else if (userNetBalance < 0) {
            aggregatedOwe += Math.abs(userNetBalance);
          }

          dashboardGroups.push({
            ...group,
            memberCount: memberProfiles.length,
            userNetBalance,
          });

          // Map expenses for recent list
          (expenses || []).forEach((exp) => {
            const payer = memberProfiles.find((m) => m.id === exp.paid_by);
            const mySplit = splits.find((s) => s.expense_id === exp.id && s.user_id === session.user.id);
            allExpenses.push({
              id: exp.id,
              title: exp.title,
              amount: Number(exp.amount),
              expense_date: exp.expense_date,
              group_name: group.name,
              group_id: group.id,
              paid_by_name: payer ? payer.display_name : 'Unknown',
              user_share: mySplit ? Number(mySplit.share_amount) : 0,
            });
          });
        }
      }

      // Sort recent expenses by date descending
      allExpenses.sort((a, b) => new Date(b.expense_date).getTime() - new Date(a.expense_date).getTime());

      return {
        currentUser: userProfile,
        groups: dashboardGroups,
        recentExpenses: allExpenses.slice(0, 5),
        totalOwed: aggregatedOwed,
        totalOwe: aggregatedOwe,
      };
    },
  });

  const copyCode = async () => {
    if (dashboardData?.currentUser?.splitx_id) {
      await navigator.clipboard.writeText(dashboardData.currentUser.splitx_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-[70vh] items-center justify-center">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent to-indigo-400 flex items-center justify-center animate-spin shadow-lg shadow-accent/20">
          <i className="fa-solid fa-clone text-white text-sm"></i>
        </div>
      </div>
    );
  }

  if (error || !dashboardData) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center space-y-4 max-w-md mx-auto text-center relative z-10">
        <i className="fa-solid fa-circle-exclamation text-danger text-5xl"></i>
        <h2 className="text-xl font-bold text-white">Dashboard failed to load</h2>
        <p className="text-sm text-slate-400">{(error as any)?.message || 'An unexpected error occurred.'}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent/80 text-white font-semibold text-xs shadow-md transition-all cursor-pointer border border-accent/20"
        >
          Try Again
        </button>
      </div>
    );
  }

  const { currentUser, groups, recentExpenses, totalOwed, totalOwe } = dashboardData;
  const netBalanceTotal = totalOwed - totalOwe;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 relative z-10">
      
      {/* LEFT COLUMN: Main Dashboard Stats & Group List */}
      <div className="lg:col-span-8 space-y-8">
        
        {/* Welcome Section */}
        <section className="glass-panel rounded-3xl p-6 sm:p-8 relative overflow-hidden">
          <div className="absolute top-0 right-0 p-6 opacity-[0.03] text-9xl font-bold select-none text-white pointer-events-none">
            $
          </div>
          <div className="relative z-10">
            <span className="text-xs font-semibold tracking-widest text-slate-400 uppercase">Welcome back</span>
            <h1 className="text-3xl font-bold tracking-tight text-white mt-1">Hello, {currentUser?.display_name}</h1>
            
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Net Balance Card */}
              <div className="glass-card rounded-2xl p-5 bg-white/[0.02]">
                <span className="text-xs text-slate-400 block mb-1">Net Balance</span>
                <span className={`text-2xl font-bold ${netBalanceTotal >= 0 ? 'text-success' : 'text-danger'}`}>
                  {netBalanceTotal >= 0 ? '+' : ''}{formatCurrency(netBalanceTotal)}
                </span>
                <span className="text-[10px] text-slate-500 block mt-2">
                  <i className="fa-solid fa-scale-balanced mr-1"></i> Across {groups.length} active groups
                </span>
              </div>
              
              {/* You Owe Card */}
              <div className="glass-card rounded-2xl p-5 bg-white/[0.02]">
                <span className="text-xs text-slate-400 block mb-1">You Owe</span>
                <span className={`text-2xl font-bold ${totalOwe > 0 ? 'text-danger' : 'text-slate-400'}`}>
                  {formatCurrency(totalOwe)}
                </span>
                <span className="text-[10px] text-slate-500 block mt-2">
                  <i className="fa-solid fa-arrow-trend-down mr-1 text-danger/60"></i> Needs settlement
                </span>
              </div>
              
              {/* You Are Owed Card */}
              <div className="glass-card rounded-2xl p-5 bg-white/[0.02]">
                <span className="text-xs text-slate-400 block mb-1">You Are Owed</span>
                <span className={`text-2xl font-bold ${totalOwed > 0 ? 'text-accent' : 'text-slate-400'}`}>
                  {formatCurrency(totalOwed)}
                </span>
                <span className="text-[10px] text-slate-500 block mt-2">
                  <i className="fa-solid fa-arrow-trend-up mr-1 text-accent/60"></i> To be collected
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Groups List Section */}
        <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between border-b border-white/5 pb-4">
            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">Your Groups</h2>
              <p className="text-xs text-slate-400">Track and settle bills together</p>
            </div>
            <Link
              href="/groups"
              className="glass-card px-4 py-2 rounded-xl text-xs font-semibold tracking-wide bg-accent text-white border-accent/30 hover:bg-accent/80 flex items-center gap-2"
            >
              <i className="fa-solid fa-plus"></i> Create Group
            </Link>
          </div>

          {groups.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-sm">
              <i className="fa-solid fa-users text-4xl mb-3 block opacity-20"></i>
              You are not in any groups yet. Create a group to start sharing expenses!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {groups.map((group) => {
                const balance = group.userNetBalance;
                return (
                  <Link
                    href={`/groups/${group.id}`}
                    key={group.id}
                    className="glass-card rounded-2xl p-5 bg-white/[0.01] flex flex-col justify-between hover:bg-white/[0.03] transition relative overflow-hidden group border border-white/10"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/20 text-accent flex items-center justify-center font-bold text-sm shrink-0">
                          {group.name.substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-white group-hover:text-accent transition-colors">
                            {group.name}
                          </h4>
                          <p className="text-[10px] text-slate-400 mt-0.5">{group.memberCount} members</p>
                        </div>
                      </div>
                      <i className="fa-solid fa-chevron-right text-xs text-slate-500 group-hover:translate-x-1 transition-transform"></i>
                    </div>

                    <div className="mt-6 pt-4 border-t border-white/5 flex justify-between items-center text-xs">
                      <span className="text-[10px] uppercase font-semibold tracking-wider text-slate-500">Your Status</span>
                      {balance > 0 ? (
                        <span className="text-success font-semibold flex items-center gap-1">
                          You get <span className="bg-success/15 border border-success/20 px-1.5 py-0.5 rounded text-[10px]">{formatCurrency(balance)}</span>
                        </span>
                      ) : balance < 0 ? (
                        <span className="text-danger font-semibold flex items-center gap-1">
                          You owe <span className="bg-danger/15 border border-danger/20 px-1.5 py-0.5 rounded text-[10px]">{formatCurrency(Math.abs(balance))}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400 font-semibold flex items-center gap-1">
                          Settled up <i className="fa-solid fa-circle-check text-[10px] text-slate-500"></i>
                        </span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* RIGHT COLUMN: Quick Profile & Recent Activity Feed */}
      <div className="lg:col-span-4 space-y-8">
        
        {/* User Card */}
        <section className="glass-panel rounded-3xl p-6 text-center relative overflow-hidden">
          <div className="absolute top-3 right-3">
            <Link
              href="/profile"
              className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 hover:text-white transition cursor-pointer"
            >
              <i className="fa-solid fa-gear text-xs"></i>
            </Link>
          </div>
          <div className="relative w-20 h-20 mx-auto rounded-full p-1 bg-gradient-to-tr from-accent via-purple-500 to-emerald-400">
            {currentUser?.avatar_url ? (
              <img
                src={currentUser.avatar_url}
                alt={currentUser.display_name}
                className="w-full h-full object-cover rounded-full ring-4 ring-slate-950"
              />
            ) : (
              <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center ring-4 ring-slate-950 text-white font-extrabold text-xl uppercase">
                {currentUser?.display_name[0]}
              </div>
            )}
          </div>
          
          <h2 className="text-lg font-bold text-white tracking-tight mt-4">{currentUser?.display_name}</h2>
          <p className="text-xs text-slate-400">@{currentUser?.username}</p>
          
          <div className="mt-4 glass-card rounded-xl py-2 px-3 inline-flex items-center justify-between gap-3 w-full bg-white/[0.01]">
            <span className="text-xs font-mono text-slate-300 tracking-wide">splitx.id/{currentUser?.splitx_id}</span>
            <button
              onClick={copyCode}
              className="text-accent hover:text-indigo-300 transition text-xs flex items-center gap-1 font-semibold cursor-pointer"
            >
              {copied ? (
                <>
                  <i className="fa-solid fa-check text-success"></i> Copied
                </>
              ) : (
                <>
                  <i className="fa-regular fa-copy"></i> Copy
                </>
              )}
            </button>
          </div>
        </section>

        {/* Global Recent Activity section */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">Recent Activity</h3>
          
          {recentExpenses.length === 0 ? (
            <div className="text-center py-6 text-slate-500 text-xs">
              No recent activity found. Add some bills to see them here!
            </div>
          ) : (
            <div className="space-y-4">
              {recentExpenses.map((exp) => (
                <div key={exp.id} className="flex gap-3 items-start text-xs border-b border-white/5 pb-3 last:border-b-0 last:pb-0">
                  <div className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/20 flex items-center justify-center text-accent shrink-0 mt-0.5">
                    <i className="fa-solid fa-receipt text-xs"></i>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-slate-200 truncate">
                      <span className="font-semibold text-white">{exp.paid_by_name}</span> added{' '}
                      <Link href={`/expenses/${exp.id}`} className="font-medium text-indigo-300 hover:underline">
                        "{exp.title}"
                      </Link>{' '}
                      to <span className="font-semibold">{exp.group_name}</span>
                    </p>
                    <div className="flex justify-between items-center mt-1 text-[10px] text-slate-500">
                      <span>{new Date(exp.expense_date).toLocaleDateString()}</span>
                      <span className="font-bold text-slate-300">{formatCurrency(exp.amount)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

    </div>
  );
}

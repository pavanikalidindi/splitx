'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { GlassCard } from '@/components/glass-card';
import { SlideUp, FadeIn } from '@/components/animations';
import { calculateGroupBalances, simplifyDebts, MemberProfile, ExpenseSplit, Debt } from '@/lib/calculations';
import { formatCurrency, formatDate } from '@/lib/utils';
import AddExpenseModal from '@/components/add-expense-modal';
import SettleModal from '@/components/settle-modal';

interface GroupDetailsProps {
  params: Promise<{ id: string }>;
}

const inviteSchema = z.object({
  searchCode: z.string()
    .min(10, 'SplitX ID must be at least 10 characters')
    .regex(/^SPX-\d{6}$/i, 'ID format must be SPX-XXXXXX (e.g. SPX-483729)'),
});

type InviteFormValues = z.infer<typeof inviteSchema>;

const editGroupSchema = z.object({
  name: z.string().min(2, 'Group name must be at least 2 characters'),
  description: z.string().max(200, 'Description cannot exceed 200 characters').optional().or(z.literal('')),
});

type EditGroupValues = z.infer<typeof editGroupSchema>;

export default function GroupDetailsPage({ params }: GroupDetailsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { id: groupId } = React.use(params);

  // Modals state
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [showSettle, setShowSettle] = useState(false);
  const [showEditGroup, setShowEditGroup] = useState(false);
  const [selectedDebt, setSelectedDebt] = useState<Debt | null>(null);

  // Invite states
  const [copiedLink, setCopiedLink] = useState(false);

  // Event listener for global add-expense trigger
  useEffect(() => {
    const handleOpenModal = () => setShowAddExpense(true);
    window.addEventListener('open-add-expense-modal', handleOpenModal);

    // Check query param
    if (searchParams.get('addExpense') === 'true') {
      setShowAddExpense(true);
      // Clean query parameter from URL
      const url = new URL(window.location.href);
      url.searchParams.delete('addExpense');
      window.history.replaceState({}, '', url.pathname);
    }

    return () => {
      window.removeEventListener('open-add-expense-modal', handleOpenModal);
    };
  }, [searchParams]);

  // Form hooks
  const {
    register: registerInvite,
    handleSubmit: handleSubmitInvite,
    reset: resetInvite,
    formState: { errors: inviteErrors },
  } = useForm<InviteFormValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { searchCode: '' },
  });

  const {
    register: registerEditGroup,
    handleSubmit: handleSubmitEditGroup,
    reset: resetEditGroup,
    formState: { errors: editGroupErrors },
  } = useForm<EditGroupValues>({
    resolver: zodResolver(editGroupSchema),
    defaultValues: { name: '', description: '' },
  });

  // Fetch current user id
  const { data: currentUserId } = useQuery<string | null>({
    queryKey: ['current-user-id'],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      return session?.user?.id || null;
    },
  });

  // Fetch group details, members, expenses, splits, settlements
  const { data: groupData, isLoading, error } = useQuery({
    queryKey: ['group', groupId],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/login');
        throw new Error('Not authenticated');
      }

      // 1. Verify membership
      const { data: membership, error: memberErr } = await supabase
        .from('group_members')
        .select('*')
        .eq('group_id', groupId)
        .eq('user_id', session.user.id)
        .single();

      if (memberErr || !membership) {
        throw new Error('You are not a member of this group or this group does not exist.');
      }

      // 2. Fetch Group details
      const { data: group, error: grpErr } = await supabase
        .from('groups')
        .select('*')
        .eq('id', groupId)
        .single();
      
      if (grpErr) throw grpErr;

      // 3. Fetch Group members
      const { data: members, error: mErr } = await supabase
        .from('group_members')
        .select('users(*)')
        .eq('group_id', groupId);
      
      if (mErr) throw mErr;
      const memberProfiles = members.map((m: any) => m.users) as MemberProfile[];

      // 4. Fetch Group expenses
      const { data: expenses, error: eErr } = await supabase
        .from('expenses')
        .select('*')
        .eq('group_id', groupId)
        .order('expense_date', { ascending: false });
      
      if (eErr) throw eErr;

      // 5. Fetch splits for those expenses
      let splits: ExpenseSplit[] = [];
      if (expenses && expenses.length > 0) {
        const expIds = expenses.map((e) => e.id);
        const { data: splitData, error: sErr } = await supabase
          .from('expense_splits')
          .select('*')
          .in('expense_id', expIds);
        if (sErr) throw sErr;
        splits = (splitData || []) as ExpenseSplit[];
      }

      // 6. Fetch settlements
      const { data: settlements, error: setErr } = await supabase
        .from('settlements')
        .select('*')
        .eq('group_id', groupId)
        .order('settled_at', { ascending: false });
      
      if (setErr) throw setErr;

      const balances = calculateGroupBalances(
        memberProfiles,
        (expenses || []) as any[],
        splits,
        (settlements || []) as any[]
      );

      const debts = simplifyDebts(balances, memberProfiles);

      return {
        group,
        members: memberProfiles,
        expenses: (expenses || []) as any[],
        splits,
        settlements: (settlements || []) as any[],
        balances,
        simplifiedDebts: debts,
      };
    },
  });

  // Invite member mutation
  const inviteMutation = useMutation({
    mutationFn: async (values: InviteFormValues) => {
      const code = values.searchCode.trim().toUpperCase();

      // Find user by code
      const { data: invitee, error: userErr } = await supabase
        .from('users')
        .select('*')
        .eq('splitx_id', code)
        .single();

      if (userErr || !invitee) {
        throw new Error('User not found. Please verify the SplitX ID.');
      }

      // Check if already a member
      const isMember = groupData?.members.some((m) => m.id === invitee.id);
      if (isMember) {
        throw new Error('User is already a member of this group.');
      }

      // Insert into group_members
      const { error: insertErr } = await supabase
        .from('group_members')
        .insert({
          group_id: groupId,
          user_id: invitee.id,
        });

      if (insertErr) throw insertErr;
      return invitee.display_name;
    },
    onSuccess: () => {
      resetInvite();
      queryClient.invalidateQueries({ queryKey: ['group', groupId] });
    },
  });

  // Edit group details mutation
  const editGroupMutation = useMutation({
    mutationFn: async (values: EditGroupValues) => {
      const { error } = await supabase
        .from('groups')
        .update({
          name: values.name.trim(),
          description: values.description ? values.description.trim() : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', groupId);

      if (error) throw error;
    },
    onSuccess: () => {
      setShowEditGroup(false);
      queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  // Delete expense mutation
  const deleteExpenseMutation = useMutation({
    mutationFn: async (expenseId: string) => {
      const { error } = await supabase
        .from('expenses')
        .delete()
        .eq('id', expenseId);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const onInviteSubmit = (data: InviteFormValues) => {
    inviteMutation.mutate(data);
  };

  const onEditGroupSubmit = (data: EditGroupValues) => {
    editGroupMutation.mutate(data);
  };

  const copyInviteLink = async () => {
    if (groupData?.group?.invite_code) {
      const inviteUrl = `${window.location.origin}/groups/join/${groupData.group.invite_code}`;
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleDeleteExpense = (expenseId: string) => {
    if (confirm('Are you sure you want to delete this expense? This will recalculate all balances.')) {
      deleteExpenseMutation.mutate(expenseId);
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

  if (error || !groupData) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center space-y-4 max-w-md mx-auto text-center relative z-10">
        <i className="fa-solid fa-circle-exclamation text-danger text-5xl"></i>
        <h2 className="text-xl font-bold text-white">Group failed to load</h2>
        <p className="text-sm text-slate-400">{(error as any)?.message || 'An unexpected error occurred.'}</p>
        <Link
          href="/dashboard"
          className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent/80 text-white font-semibold text-xs shadow-md transition-all inline-block border border-accent/20"
        >
          Go to Dashboard
        </Link>
      </div>
    );
  }

  const { group, members, expenses, splits, settlements, balances, simplifiedDebts } = groupData;
  const myBalance = currentUserId ? (balances[currentUserId]?.netBalance || 0) : 0;

  // Helper to resolve icon based on expense title
  const getExpenseIcon = (title: string) => {
    const t = title.toLowerCase();
    if (t.includes('food') || t.includes('ramen') || t.includes('dinner') || t.includes('lunch') || t.includes('cafe') || t.includes('drink')) {
      return {
        class: 'fa-solid fa-utensils',
        color: 'bg-amber-500/10 border-amber-500/20 text-amber-400',
      };
    }
    if (t.includes('train') || t.includes('ticket') || t.includes('flight') || t.includes('cab') || t.includes('ride') || t.includes('taxi') || t.includes('metro')) {
      return {
        class: 'fa-solid fa-train',
        color: 'bg-blue-500/10 border-blue-500/20 text-blue-400',
      };
    }
    if (t.includes('hotel') || t.includes('stay') || t.includes('airbnb') || t.includes('rent') || t.includes('hostel')) {
      return {
        class: 'fa-solid fa-hotel',
        color: 'bg-purple-500/10 border-purple-500/20 text-purple-400',
      };
    }
    return {
      class: 'fa-solid fa-receipt',
      color: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400',
    };
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 relative z-10">
      
      {/* LEFT COLUMN: Group Info, Member Balances, Timeline */}
      <div className="lg:col-span-8 space-y-8">
        
        {/* Group Info Header Banner */}
        <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-6">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-2 py-0.5 rounded text-[10px] uppercase tracking-wider font-semibold bg-accent/20 text-indigo-300 border border-accent/30">Active</span>
                <span className="text-xs text-slate-400">Ledger details</span>
              </div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-2xl font-bold text-white tracking-tight">{group?.name}</h2>
                <button
                  onClick={() => {
                    resetEditGroup({
                      name: group.name,
                      description: group.description || '',
                    });
                    setShowEditGroup(true);
                  }}
                  className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 hover:text-white transition cursor-pointer"
                  title="Edit Group Name"
                >
                  <i className="fa-solid fa-pen text-[10px]"></i>
                </button>
              </div>
              {group?.description && <p className="text-slate-400 text-xs mt-1.5">{group.description}</p>}
            </div>

            <div className="flex items-center gap-3">
              <div className="flex -space-x-2.5 overflow-hidden">
                {members.slice(0, 3).map((m) => (
                  <div key={m.id} className="inline-block h-8 w-8 rounded-full ring-2 ring-slate-950 overflow-hidden bg-slate-800">
                    {m.avatar_url ? (
                      <img src={m.avatar_url} alt={m.display_name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-[10px] font-bold text-white uppercase bg-slate-700">
                        {m.display_name[0]}
                      </div>
                    )}
                  </div>
                ))}
                {members.length > 3 && (
                  <div className="flex items-center justify-center h-8 w-8 rounded-full ring-2 ring-slate-950 bg-slate-800 text-[10px] font-medium text-slate-300">
                    +{members.length - 3}
                  </div>
                )}
              </div>
              
              {/* Copy Invite Link */}
              <button
                onClick={copyInviteLink}
                className="w-8 h-8 rounded-full glass-card flex items-center justify-center text-xs text-slate-400 hover:text-white cursor-pointer"
                title="Copy Invite Link"
              >
                {copiedLink ? <i className="fa-solid fa-check text-success"></i> : <i className="fa-regular fa-copy"></i>}
              </button>
            </div>
          </div>

          {/* Member Balance summaries */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {members.filter(m => m.id !== currentUserId).map((m) => {
              const bal = balances[m.id]?.netBalance || 0;
              return (
                <div key={m.id} className="glass-card rounded-2xl p-4 bg-white/[0.01] flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 rounded-full overflow-hidden shrink-0 bg-slate-800 border border-white/10 flex items-center justify-center">
                      {m.avatar_url ? (
                        <img src={m.avatar_url} alt={m.display_name} className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-xs font-bold text-white uppercase">{m.display_name[0]}</span>
                      )}
                    </div>
                    <div className="truncate">
                      <p className="text-sm font-medium text-white truncate">{m.display_name}</p>
                      {bal > 0 ? (
                        <p className="text-[10px] text-success">owes you</p>
                      ) : bal < 0 ? (
                        <p className="text-[10px] text-danger">you owe them</p>
                      ) : (
                        <p className="text-[10px] text-slate-500">settled up</p>
                      )}
                    </div>
                  </div>
                  <span className={`text-base font-semibold ${bal > 0 ? 'text-success' : bal < 0 ? 'text-danger' : 'text-slate-500'}`}>
                    {bal === 0 ? '' : bal > 0 ? '+' : ''}{formatCurrency(bal)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Expense Timeline list */}
          <div>
            <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase mb-4 flex items-center gap-1.5">
              <i className="fa-regular fa-calendar"></i> Expense Timeline
            </h3>
            
            {expenses.length === 0 ? (
              <div className="glass-card rounded-2xl p-8 text-center bg-white/[0.01] text-xs text-slate-500">
                No expenses in this group yet. Use "Add Expense" to publish one!
              </div>
            ) : (
              <div className="space-y-3">
                {expenses.map((exp) => {
                  const payer = members.find((m) => m.id === exp.paid_by);
                  const myShare = splits.find((s) => s.expense_id === exp.id && s.user_id === currentUserId)?.share_amount || 0;
                  const iconStyle = getExpenseIcon(exp.title);
                  const isPaidByMe = exp.paid_by === currentUserId;

                  return (
                    <div key={exp.id} className="glass-card rounded-2xl p-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition relative group">
                      <div className="flex items-center gap-4 min-w-0">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm shrink-0 border ${iconStyle.color}`}>
                          <i className={iconStyle.class}></i>
                        </div>
                        <div className="min-w-0">
                          <Link href={`/expenses/${exp.id}`} className="text-sm font-medium text-white hover:text-accent transition block truncate">
                            {exp.title}
                          </Link>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Paid by <span className="text-slate-300">{isPaidByMe ? 'You' : payer?.display_name || 'Unknown'}</span> •{' '}
                            <span className="capitalize">{exp.split_type}</span> split
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right">
                          <span className="text-sm font-semibold text-white block">{formatCurrency(exp.amount)}</span>
                          {isPaidByMe ? (
                            <span className="text-[10px] text-success block mt-0.5">
                              You get back {formatCurrency(exp.amount - myShare)}
                            </span>
                          ) : (
                            <span className="text-[10px] text-danger block mt-0.5">
                              You owe {formatCurrency(myShare)}
                            </span>
                          )}
                        </div>

                        {/* Edit/Delete triggers */}
                        <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Link
                            href={`/expenses/${exp.id}`}
                            className="w-7 h-7 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white"
                            title="Edit / View Details"
                          >
                            <i className="fa-solid fa-chevron-right text-[10px]"></i>
                          </Link>
                          {isPaidByMe && (
                            <button
                              onClick={() => handleDeleteExpense(exp.id)}
                              className="w-7 h-7 rounded-lg bg-danger/10 border border-danger/20 text-danger hover:text-white hover:bg-danger/80 flex items-center justify-center cursor-pointer"
                              title="Delete Expense"
                              disabled={deleteExpenseMutation.isPending}
                            >
                              <i className="fa-regular fa-trash-can text-[10px]"></i>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Settlement History Section */}
        {settlements.length > 0 && (
          <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-4">
            <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase flex items-center gap-1.5">
              <i className="fa-solid fa-clock-rotate-left"></i> Settlement History
            </h3>
            <div className="glass-card rounded-2xl p-5 divide-y divide-white/5 bg-white/[0.01]">
              {settlements.map((settle) => {
                const payer = members.find((m) => m.id === settle.payer_id);
                const payee = members.find((m) => m.id === settle.payee_id);
                
                return (
                  <div key={settle.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-bold text-white truncate">{payer?.display_name}</span>
                      <i className="fa-solid fa-arrow-right text-slate-500 text-[10px]"></i>
                      <span className="font-bold text-white truncate">{payee?.display_name}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-bold text-success block">{formatCurrency(settle.amount)}</span>
                      <span className="text-[9px] text-slate-500 mt-0.5 block">{formatDate(settle.settled_at)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* RIGHT COLUMN: Action Buttons, Invite, Balances */}
      <div className="lg:col-span-4 space-y-8">
        
        {/* Action Panel: Settle & Add Expense buttons */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex flex-col gap-3">
            {/* Settle button */}
            <button
              onClick={() => {
                setSelectedDebt(null);
                setShowSettle(true);
              }}
              className="w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-success hover:bg-success/80 text-white text-sm font-semibold shadow-lg shadow-success/15 border border-success/20 transition cursor-pointer"
            >
              <i className="fa-solid fa-money-bill-transfer"></i> Settle Up Debt
            </button>
            
            {/* Add Expense button */}
            <button
              onClick={() => setShowAddExpense(true)}
              className="w-full flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-accent hover:bg-accent/80 border border-accent/20 text-white text-sm font-semibold shadow-lg shadow-accent/15 transition cursor-pointer"
            >
              <i className="fa-solid fa-plus"></i> Add New Expense
            </button>
          </div>

          <div className="pt-4 border-t border-white/5 grid grid-cols-2 gap-4 text-center text-xs">
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">Your Balance</span>
              <span className={`text-base font-bold block mt-1 ${myBalance > 0 ? 'text-success' : myBalance < 0 ? 'text-danger' : 'text-slate-400'}`}>
                {myBalance > 0 ? '+' : ''}{formatCurrency(myBalance)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">Total Ledger</span>
              <span className="text-base font-bold text-white block mt-1">
                {formatCurrency(expenses.reduce((sum, e) => sum + e.amount, 0))}
              </span>
            </div>
          </div>
        </section>

        {/* Invite Member form */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase flex items-center gap-1.5">
            <i className="fa-solid fa-user-plus text-accent"></i> Invite Member
          </h3>

          {inviteMutation.isError && (
            <div className="p-3 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs">
              {inviteMutation.error.message}
            </div>
          )}
          {inviteMutation.isSuccess && (
            <div className="p-3 rounded-xl bg-success/10 border border-success/20 text-success text-xs">
              Successfully invited member to ledger!
            </div>
          )}

          <form onSubmit={handleSubmitInvite(onInviteSubmit)} className="space-y-3">
            <input
              type="text"
              placeholder="Invite by SplitX ID (SPX-XXXXXX)"
              className={`w-full glass-input py-2.5 text-xs ${inviteErrors.searchCode ? 'border-danger focus:ring-danger/25' : ''}`}
              {...registerInvite('searchCode')}
            />
            {inviteErrors.searchCode && (
              <span className="text-[10px] text-danger block mt-1">{inviteErrors.searchCode.message}</span>
            )}
            <button
              type="submit"
              disabled={inviteMutation.isPending}
              className="w-full py-2.5 rounded-xl bg-accent hover:bg-accent/80 text-white font-semibold text-xs transition shadow-lg shadow-accent/20 border border-accent/20 cursor-pointer"
            >
              {inviteMutation.isPending ? <i className="fa-solid fa-spinner animate-spin text-sm"></i> : 'Add to Group'}
            </button>
          </form>
        </section>

        {/* Simplified Balances (greedy resolution) */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase flex items-center gap-1.5">
            <i className="fa-solid fa-scale-balanced text-success"></i> Simplified Balances
          </h3>

          {simplifiedDebts.length === 0 ? (
            <div className="text-center py-6 text-slate-500 text-xs">
              All debts settled up. Clean slate!
            </div>
          ) : (
            <div className="space-y-2">
              {simplifiedDebts.map((debt, index) => (
                <div
                  key={index}
                  onClick={() => {
                    setSelectedDebt(debt);
                    setShowSettle(true);
                  }}
                  className="p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/15 transition-all text-xs flex items-center justify-between cursor-pointer group"
                  title="Click to settle this debt"
                >
                  <div className="min-w-0">
                    <p className="text-slate-300 font-medium truncate">
                      <span className="font-bold text-white">{debt.fromDisplayName}</span> owes{' '}
                      <span className="font-bold text-white">{debt.toDisplayName}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <span className="font-extrabold text-success group-hover:underline block">
                      {formatCurrency(debt.amount)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Full members list */}
        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase flex items-center gap-1.5">
            <i className="fa-solid fa-users text-accent"></i> Members List ({members.length})
          </h3>

          <div className="divide-y divide-white/5">
            {members.map((m) => {
              const bal = balances[m.id]?.netBalance || 0;
              const isCurrentUser = m.id === currentUserId;
              return (
                <div key={m.id} className="py-3 flex items-center justify-between first:pt-0 last:pb-0 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                      {m.avatar_url ? (
                        <img src={m.avatar_url} alt={m.display_name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[10px] font-bold text-white uppercase">{m.display_name[0]}</span>
                      )}
                    </div>
                    <div className="truncate">
                      <span className="font-bold text-white block truncate">
                        {m.display_name} {isCurrentUser ? '(You)' : ''}
                      </span>
                      <span className="text-[9px] text-slate-400 block mt-0.5">@{m.username}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 ml-2">
                    {bal > 0 ? (
                      <span className="text-success font-semibold">+{formatCurrency(bal)}</span>
                    ) : bal < 0 ? (
                      <span className="text-danger font-semibold">{formatCurrency(bal)}</span>
                    ) : (
                      <span className="text-slate-500">Settled</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Add Expense Modal */}
      {showAddExpense && currentUserId && (
        <AddExpenseModal
          groupId={groupId}
          members={members}
          currentUserId={currentUserId}
          onClose={() => setShowAddExpense(false)}
          onSuccess={() => {
            setShowAddExpense(false);
          }}
        />
      )}

      {/* Settle Modal */}
      {showSettle && currentUserId && (
        <SettleModal
          groupId={groupId}
          members={members}
          currentUserId={currentUserId}
          prefilledDebt={selectedDebt}
          onClose={() => setShowSettle(false)}
          onSuccess={() => {
            setShowSettle(false);
            setSelectedDebt(null);
          }}
        />
      )}

      {/* Edit Group Modal */}
      {showEditGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <SlideUp className="w-full max-w-md">
            <GlassCard className="border border-white/15 bg-slate-900/90 p-8 shadow-2xl relative">
              <button
                onClick={() => setShowEditGroup(false)}
                className="absolute top-4 right-4 w-7 h-7 rounded-full bg-white/5 flex items-center justify-center text-slate-400 hover:text-white transition cursor-pointer"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>

              <div className="mb-6">
                <h3 className="text-2xl font-extrabold text-white">Edit Group Details</h3>
                <p className="text-xs text-slate-400 mt-1">Modify group ledger details.</p>
              </div>

              {editGroupMutation.isError && (
                <div className="mb-4 p-3 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs">
                  {(editGroupMutation.error as any).message || 'Failed to update group.'}
                </div>
              )}

              <form onSubmit={handleSubmitEditGroup(onEditGroupSubmit)} className="space-y-5">
                <div className="flex flex-col space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300 ml-1">Group Name</label>
                  <input
                    type="text"
                    className={`w-full glass-input ${editGroupErrors.name ? 'border-danger focus:ring-danger/25' : ''}`}
                    {...registerEditGroup('name')}
                  />
                  {editGroupErrors.name && (
                    <span className="text-[10px] text-danger ml-1">{editGroupErrors.name.message}</span>
                  )}
                </div>

                <div className="flex flex-col space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300 ml-1">Description (Optional)</label>
                  <textarea
                    rows={3}
                    className={`w-full glass-input resize-none ${editGroupErrors.description ? 'border-danger focus:ring-danger/25' : ''}`}
                    {...registerEditGroup('description')}
                  />
                  {editGroupErrors.description && (
                    <span className="text-[10px] text-danger ml-1">{editGroupErrors.description.message}</span>
                  )}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowEditGroup(false)}
                    className="flex-1 py-3 rounded-xl border border-white/10 hover:bg-white/5 text-slate-300 text-sm font-semibold transition-all cursor-pointer text-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editGroupMutation.isPending}
                    className="flex-1 py-3 rounded-xl bg-accent hover:bg-accent/80 text-white text-sm font-semibold transition-all cursor-pointer border border-accent/20"
                  >
                    {editGroupMutation.isPending ? <i className="fa-solid fa-spinner animate-spin"></i> : 'Save Changes'}
                  </button>
                </div>
              </form>
            </GlassCard>
          </SlideUp>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { GlassCard } from '@/components/glass-card';
import { SlideUp, FadeIn } from '@/components/animations';
import { MemberProfile } from '@/lib/calculations';
import { formatCurrency, formatDate } from '@/lib/utils';
import AddExpenseModal from '@/components/add-expense-modal';
import { Calendar, User, Scale, FileText, ArrowLeft, Trash2, Edit2, Paperclip, Upload, Loader, Download, AlertCircle } from 'lucide-react';

interface ExpenseDetailsProps {
  params: Promise<{ id: string }>;
}

interface ExpenseData {
  id: string;
  group_id: string;
  title: string;
  amount: number;
  notes: string | null;
  paid_by: string;
  split_type: 'equal' | 'percentage' | 'exact';
  expense_date: string;
  receipt_url: string | null;
  created_at: string;
}

interface SplitWithProfile {
  user_id: string;
  share_amount: number;
  share_percentage: number | null;
  profile: MemberProfile;
}

export default function ExpenseDetailsPage({ params }: ExpenseDetailsProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id: expenseId } = React.use(params);
  const [showEdit, setShowEdit] = useState(false);

  // Fetch current user id
  const { data: currentUserId } = useQuery<string | null>({
    queryKey: ['current-user-id'],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      return session?.user?.id || null;
    },
  });

  // Fetch expense data
  const { data: expenseData, isLoading, error } = useQuery({
    queryKey: ['expense', expenseId],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/login');
        throw new Error('Not authenticated');
      }

      // 1. Fetch expense
      const { data: expense, error: expErr } = await supabase
        .from('expenses')
        .select('*')
        .eq('id', expenseId)
        .single();

      if (expErr || !expense) {
        router.push('/dashboard');
        throw new Error('Expense not found.');
      }

      // 2. Fetch group
      const { data: group, error: groupErr } = await supabase
        .from('groups')
        .select('*')
        .eq('id', expense.group_id)
        .single();
      
      if (groupErr) throw groupErr;

      // 3. Fetch group members
      const { data: members, error: membersErr } = await supabase
        .from('group_members')
        .select('user_id, users(*)')
        .eq('group_id', expense.group_id);
      
      if (membersErr) throw membersErr;
      const memberList: MemberProfile[] = (members || []).map((m: any) => m.users).filter(Boolean);

      // 4. Fetch splits
      const { data: splits, error: splitsErr } = await supabase
        .from('expense_splits')
        .select('*')
        .eq('expense_id', expenseId);

      if (splitsErr) throw splitsErr;

      const formattedExpense: ExpenseData = {
        ...expense,
        amount: Number(expense.amount),
        split_type: expense.split_type as 'equal' | 'percentage' | 'exact',
      };

      const splitProfiles: SplitWithProfile[] = (splits || []).map((s: any) => {
        const profile = memberList.find((m) => m.id === s.user_id);
        return {
          user_id: s.user_id,
          share_amount: Number(s.share_amount),
          share_percentage: s.share_percentage ? Number(s.share_percentage) : null,
          profile: profile || { id: s.user_id, display_name: 'Unknown', username: 'unknown', splitx_id: 'SPX-000000' },
        };
      });

      const payerProfile = memberList.find((m) => m.id === formattedExpense.paid_by) || null;

      return {
        expense: formattedExpense,
        group,
        members: memberList,
        splits: splitProfiles,
        payer: payerProfile,
      };
    },
  });

  // Receipt upload mutation
  const uploadReceiptMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!expenseData?.expense) return;
      const fileExt = file.name.split('.').pop();
      const fileName = `receipts/${expenseData.expense.group_id}/${Date.now()}-${Math.random()}.${fileExt}`;

      const { error: uploadErr } = await supabase.storage
        .from('receipts')
        .upload(fileName, file);

      if (uploadErr) throw uploadErr;

      const { data: { publicUrl } } = supabase.storage
        .from('receipts')
        .getPublicUrl(fileName);

      // Update expense
      const { error: updateErr } = await supabase
        .from('expenses')
        .update({ receipt_url: publicUrl })
        .eq('id', expenseId);

      if (updateErr) throw updateErr;
      return publicUrl;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expense', expenseId] });
      queryClient.invalidateQueries({ queryKey: ['group', expenseData?.expense.group_id] });
    },
  });

  // Delete expense mutation
  const deleteExpenseMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('expenses')
        .delete()
        .eq('id', expenseId);

      if (error) throw error;
    },
    onSuccess: () => {
      if (expenseData?.expense) {
        queryClient.invalidateQueries({ queryKey: ['group', expenseData.expense.group_id] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        router.push(`/groups/${expenseData.expense.group_id}`);
      }
    },
  });

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      uploadReceiptMutation.mutate(file);
    }
  };

  const handleDeleteExpense = () => {
    if (confirm('Are you sure you want to delete this expense? This cannot be undone.')) {
      deleteExpenseMutation.mutate();
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-[75vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
      </div>
    );
  }

  if (error || !expenseData) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center space-y-4 max-w-md mx-auto text-center">
        <AlertCircle className="w-12 h-12 text-rose-500" />
        <h2 className="text-xl font-bold text-white">Expense failed to load</h2>
        <p className="text-sm text-slate-400">{(error as any)?.message || 'An unexpected error occurred.'}</p>
        <Link
          href="/dashboard"
          className="px-5 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-600 text-white font-semibold text-xs shadow-md transition-all inline-block"
        >
          Go to Dashboard
        </Link>
      </div>
    );
  }

  const { expense, group, members, splits, payer } = expenseData;
  const isPDF = expense.receipt_url?.toLowerCase().endsWith('.pdf');
  const isPayer = expense.paid_by === currentUserId;

  return (
    <div className="space-y-8 pb-20">
      {/* Back button */}
      <SlideUp className="flex items-center justify-between">
        <Link
          href={`/groups/${expense.group_id}`}
          className="inline-flex items-center space-x-2 text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Back to Group</span>
        </Link>

        {isPayer && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowEdit(true)}
              className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-[#6366F1]/10 border border-[#6366F1]/20 hover:bg-[#6366F1]/20 text-indigo-300 text-xs font-bold transition-all cursor-pointer"
            >
              <Edit2 className="w-4 h-4" />
              <span>Edit Expense</span>
            </button>
            <button
              onClick={handleDeleteExpense}
              className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20 text-rose-400 text-xs font-bold transition-all cursor-pointer"
              disabled={deleteExpenseMutation.isPending}
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Expense</span>
            </button>
          </div>
        )}
      </SlideUp>

      {/* Main Expense Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Info card */}
        <FadeIn delay={0.1} className="lg:col-span-2 space-y-6">
          <GlassCard className="border border-white/10 p-8 space-y-6">
            <div>
              <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-400 font-semibold bg-indigo-500/10 px-2.5 py-1 rounded-full">
                {group?.name}
              </span>
              <h1 className="text-4xl font-extrabold text-white mt-4">{expense.title}</h1>
              <h2 className="text-4xl font-black mt-2 text-gradient">{formatCurrency(expense.amount)}</h2>
            </div>

            <hr className="border-white/10" />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
              <div className="flex items-center space-x-3 text-slate-300">
                <User className="w-5 h-5 text-indigo-400 shrink-0" />
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">Paid By</span>
                  <span className="font-semibold text-white">{payer?.display_name || 'Unknown'}</span>
                </div>
              </div>

              <div className="flex items-center space-x-3 text-slate-300">
                <Calendar className="w-5 h-5 text-[#22C55E] shrink-0" />
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">Expense Date</span>
                  <span className="font-semibold text-white">{formatDate(expense.expense_date)}</span>
                </div>
              </div>

              <div className="flex items-center space-x-3 text-slate-300">
                <Scale className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">Split Type</span>
                  <span className="font-semibold text-white capitalize">{expense.split_type} split</span>
                </div>
              </div>
            </div>

            {expense.notes && (
              <div className="p-4 rounded-xl bg-white/5 border border-white/10 space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-bold">Description Notes</span>
                <p className="text-sm text-slate-200 leading-relaxed">{expense.notes}</p>
              </div>
            )}
          </GlassCard>

          {/* Splitting breakdown */}
          <GlassCard className="border border-white/10 p-6 space-y-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-indigo-400" />
              <span>Splits Breakdown</span>
            </h3>

            <div className="divide-y divide-white/5">
              {splits.map((split) => (
                <div key={split.user_id} className="py-3.5 flex items-center justify-between first:pt-0 last:pb-0 text-sm">
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 flex items-center justify-center overflow-hidden shrink-0">
                      {split.profile.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={split.profile.avatar_url} alt={split.profile.display_name} className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-xs font-bold text-white uppercase">{split.profile.display_name[0]}</span>
                      )}
                    </div>
                    <div>
                      <span className="font-bold text-white block">
                        {split.profile.display_name} {split.user_id === currentUserId ? '(You)' : ''}
                      </span>
                      <span className="text-[10px] text-slate-400">@{split.profile.username}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="font-black text-white block">{formatCurrency(split.share_amount)}</span>
                    {split.share_percentage !== null && (
                      <span className="text-[10px] text-slate-400 block mt-0.5">
                        {split.share_percentage.toFixed(1)}% share
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        </FadeIn>

        {/* Receipt Visualizer */}
        <FadeIn delay={0.2} className="space-y-6">
          <GlassCard className="border border-white/10 p-6 space-y-4 h-full flex flex-col justify-between">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <FileText className="w-5 h-5 text-emerald-400" />
              <span>Receipt Attachment</span>
            </h3>

            {uploadReceiptMutation.isError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{uploadReceiptMutation.error.message}</span>
              </div>
            )}

            <div className="flex-1 flex flex-col items-center justify-center py-6">
              {expense.receipt_url ? (
                <div className="w-full space-y-4 flex flex-col items-center">
                  {isPDF ? (
                    <div className="w-full p-8 rounded-2xl bg-white/5 border border-white/10 text-center space-y-3">
                      <FileText className="w-12 h-12 text-slate-400 mx-auto" />
                      <span className="text-sm font-semibold text-white block">PDF Receipt Attached</span>
                      <a
                        href={expense.receipt_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download PDF</span>
                      </a>
                    </div>
                  ) : (
                    <div className="w-full max-h-80 rounded-2xl overflow-hidden border border-white/15 bg-slate-950/20 p-2 relative group">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={expense.receipt_url}
                        alt="Receipt"
                        className="w-full h-auto object-contain max-h-[300px] rounded-lg shadow-md"
                      />
                      <a
                        href={expense.receipt_url}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute bottom-4 right-4 p-2 rounded-xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/10 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity"
                        title="View Full Image"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center space-y-4">
                  <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto text-slate-400 border border-dashed border-white/10">
                    <Paperclip className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">No receipt attached</h4>
                    <p className="text-xs text-slate-400 max-w-[200px] mx-auto mt-0.5">
                      Upload an invoice snapshot to verify payment details.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Upload form if not attached or to replace it */}
            <div className="pt-4 border-t border-white/5">
              <label
                htmlFor="receipt-upload"
                className="w-full flex items-center justify-center space-x-2 py-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 transition-all cursor-pointer text-xs font-semibold text-slate-300"
              >
                {uploadReceiptMutation.isPending ? (
                  <Loader className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>{expense.receipt_url ? 'Replace Receipt' : 'Upload Receipt'}</span>
                  </>
                )}
              </label>
              <input
                id="receipt-upload"
                type="file"
                accept="image/*,application/pdf"
                onChange={handleReceiptUpload}
                disabled={uploadReceiptMutation.isPending}
                className="hidden"
              />
            </div>
          </GlassCard>
        </FadeIn>
      </div>

      {/* Edit Expense Modal */}
      {showEdit && currentUserId && (
        <AddExpenseModal
          groupId={expense.group_id}
          members={members}
          currentUserId={currentUserId}
          prefilledExpense={expense}
          prefilledSplits={splits.map((s) => ({
            user_id: s.user_id,
            share_amount: s.share_amount,
            share_percentage: s.share_percentage,
          }))}
          onClose={() => setShowEdit(false)}
          onSuccess={() => {
            setShowEdit(false);
          }}
        />
      )}
    </div>
  );
}

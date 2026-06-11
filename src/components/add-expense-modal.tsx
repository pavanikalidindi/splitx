'use client';

import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { MemberProfile } from '@/lib/calculations';
import { GlassCard } from './glass-card';
import { X, Loader, Upload, Paperclip, AlertCircle } from 'lucide-react';

interface AddExpenseModalProps {
  groupId: string;
  members: MemberProfile[];
  currentUserId: string;
  prefilledExpense?: {
    id: string;
    title: string;
    amount: number;
    paid_by: string;
    split_type: 'equal' | 'percentage' | 'exact';
    notes: string | null;
    receipt_url: string | null;
  } | null;
  prefilledSplits?: {
    user_id: string;
    share_amount: number;
    share_percentage?: number | null;
  }[];
  onClose: () => void;
  onSuccess: () => void;
}

const expenseSchema = z.object({
  title: z.string().min(2, 'Expense title must be at least 2 characters'),
  amount: z.number({ message: 'Amount must be a number' }).positive('Amount must be a positive number'),
  paid_by: z.string().uuid('Please select who paid'),
  split_type: z.enum(['equal', 'percentage', 'exact']),
  notes: z.string().optional(),
});

type ExpenseFormValues = z.infer<typeof expenseSchema>;

export default function AddExpenseModal({
  groupId,
  members,
  currentUserId,
  prefilledExpense = null,
  prefilledSplits = [],
  onClose,
  onSuccess,
}: AddExpenseModalProps) {
  const queryClient = useQueryClient();
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptUploading, setReceiptUploading] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  // Split configurations for each member
  const [selectedMembers, setSelectedMembers] = useState<Record<string, boolean>>({});
  const [percentages, setPercentages] = useState<Record<string, string>>({});
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>({});

  const isEditMode = !!prefilledExpense;

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      title: prefilledExpense?.title || '',
      amount: prefilledExpense?.amount || 0,
      paid_by: prefilledExpense?.paid_by || currentUserId,
      split_type: prefilledExpense?.split_type || 'equal',
      notes: prefilledExpense?.notes || '',
    },
  });

  const selectedSplitType = watch('split_type');
  const watchedAmount = watch('amount');

  // Initialize split modes values
  useEffect(() => {
    const initialSelected: Record<string, boolean> = {};
    const initialPercentages: Record<string, string> = {};
    const initialExacts: Record<string, string> = {};

    members.forEach((m) => {
      // Default initial states
      initialSelected[m.id] = true;
      initialPercentages[m.id] = (100 / members.length).toFixed(1);
      initialExacts[m.id] = '';
    });

    if (isEditMode && prefilledExpense) {
      // If we are editing, populate existing splits
      members.forEach((m) => {
        const matchingSplit = prefilledSplits.find((s) => s.user_id === m.id);
        if (matchingSplit) {
          initialSelected[m.id] = matchingSplit.share_amount > 0;
          initialPercentages[m.id] = matchingSplit.share_percentage ? matchingSplit.share_percentage.toString() : '0';
          initialExacts[m.id] = matchingSplit.share_amount.toString();
        } else {
          initialSelected[m.id] = false;
          initialPercentages[m.id] = '0';
          initialExacts[m.id] = '0';
        }
      });
    }

    setSelectedMembers(initialSelected);
    setPercentages(initialPercentages);
    setExactAmounts(initialExacts);
  }, [members, prefilledExpense, prefilledSplits, isEditMode]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      setReceiptFile(e.target.files[0]);
    }
  };

  const saveExpenseMutation = useMutation({
    mutationFn: async (values: ExpenseFormValues) => {
      setCustomError(null);
      const numericAmount = values.amount;
      let receiptUrl = prefilledExpense?.receipt_url || null;

      // 1. Upload receipt if file selected
      if (receiptFile) {
        setReceiptUploading(true);
        const fileExt = receiptFile.name.split('.').pop();
        const fileName = `receipts/${groupId}/${Date.now()}-${Math.random()}.${fileExt}`;

        const { error: uploadErr } = await supabase.storage
          .from('receipts')
          .upload(fileName, receiptFile);

        if (uploadErr) throw uploadErr;

        const { data: { publicUrl } } = supabase.storage
          .from('receipts')
          .getPublicUrl(fileName);
        
        receiptUrl = publicUrl;
        setReceiptUploading(false);
      }

      // Calculate shares based on split type
      const splitsToInsert: { user_id: string; share_amount: number; share_percentage?: number }[] = [];

      if (values.split_type === 'equal') {
        const activeMembers = Object.keys(selectedMembers).filter((id) => selectedMembers[id]);
        if (activeMembers.length === 0) {
          throw new Error('Please select at least one member to split with.');
        }

        const share = numericAmount / activeMembers.length;
        const roundedShare = Math.round(share * 100) / 100;
        
        // Handle rounding difference
        let remaining = numericAmount;
        activeMembers.forEach((memberId, idx) => {
          const currentShare = idx === activeMembers.length - 1 ? remaining : roundedShare;
          splitsToInsert.push({
            user_id: memberId,
            share_amount: currentShare,
            share_percentage: 100 / activeMembers.length,
          });
          remaining -= currentShare;
        });
      } else if (values.split_type === 'percentage') {
        let totalPct = 0;
        members.forEach((m) => {
          totalPct += parseFloat(percentages[m.id] || '0');
        });

        if (Math.abs(totalPct - 100) > 0.1) {
          throw new Error(`Percentages must sum to 100%. Current sum: ${totalPct.toFixed(1)}%`);
        }

        members.forEach((m) => {
          const pct = parseFloat(percentages[m.id] || '0');
          const share = (pct / 100) * numericAmount;
          splitsToInsert.push({
            user_id: m.id,
            share_amount: Math.round(share * 100) / 100,
            share_percentage: pct,
          });
        });
      } else if (values.split_type === 'exact') {
        let totalExact = 0;
        members.forEach((m) => {
          totalExact += parseFloat(exactAmounts[m.id] || '0');
        });

        if (Math.abs(totalExact - numericAmount) > 0.02) {
          throw new Error(`Custom split amounts must sum to the total expense amount ($${numericAmount.toFixed(2)}). Current sum: $${totalExact.toFixed(2)}`);
        }

        members.forEach((m) => {
          const exact = parseFloat(exactAmounts[m.id] || '0');
          splitsToInsert.push({
            user_id: m.id,
            share_amount: exact,
            share_percentage: (exact / numericAmount) * 100,
          });
        });
      }

      // 2. Insert or Update Expense
      let finalExpenseId = '';
      if (isEditMode && prefilledExpense) {
        // Update expense
        const { error: updateErr } = await supabase
          .from('expenses')
          .update({
            title: values.title.trim(),
            amount: numericAmount,
            notes: values.notes ? values.notes.trim() : null,
            paid_by: values.paid_by,
            split_type: values.split_type,
            receipt_url: receiptUrl,
            updated_at: new Date().toISOString(),
          })
          .eq('id', prefilledExpense.id);

        if (updateErr) throw updateErr;
        finalExpenseId = prefilledExpense.id;

        // Delete old splits
        const { error: deleteSplitsErr } = await supabase
          .from('expense_splits')
          .delete()
          .eq('expense_id', prefilledExpense.id);

        if (deleteSplitsErr) throw deleteSplitsErr;
      } else {
        // Create new expense
        const { data: expenseData, error: expenseErr } = await supabase
          .from('expenses')
          .insert({
            group_id: groupId,
            title: values.title.trim(),
            amount: numericAmount,
            notes: values.notes ? values.notes.trim() : null,
            paid_by: values.paid_by,
            split_type: values.split_type,
            receipt_url: receiptUrl,
            created_by: currentUserId,
          })
          .select()
          .single();

        if (expenseErr) throw expenseErr;
        finalExpenseId = expenseData.id;
      }

      // 3. Insert splits
      const finalSplits = splitsToInsert.map((s) => ({
        expense_id: finalExpenseId,
        user_id: s.user_id,
        share_amount: s.share_amount,
        share_percentage: s.share_percentage || null,
      }));

      const { error: splitsErr } = await supabase
        .from('expense_splits')
        .insert(finalSplits);

      if (splitsErr) throw splitsErr;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      if (isEditMode && prefilledExpense) {
        queryClient.invalidateQueries({ queryKey: ['expense', prefilledExpense.id] });
      }
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onSuccess();
    },
    onError: (err: any) => {
      setCustomError(err.message || 'An error occurred while saving the expense.');
    }
  });

  const onSubmit = (data: ExpenseFormValues) => {
    saveExpenseMutation.mutate(data);
  };

  const loading = saveExpenseMutation.isPending || receiptUploading;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md overflow-y-auto">
      <div className="glass-card max-w-lg w-full rounded-3xl p-6 sm:p-8 relative bg-slate-900/80 shadow-2xl border-white/10 my-8">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white transition w-8 h-8 rounded-full bg-white/5 flex items-center justify-center cursor-pointer"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>

        <h2 className="text-xl font-bold tracking-tight text-white mb-6">
          {isEditMode ? 'Edit Shared Expense' : 'Create New Expense'}
        </h2>

        {(saveExpenseMutation.isError || customError) && (
          <div className="mb-5 p-3 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation shrink-0"></i>
            <span>{customError || (saveExpenseMutation.error as any).message}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Expense Title</label>
            <input
              type="text"
              placeholder="e.g., Team Lunch or Grocery Run"
              className={`w-full glass-input rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 ${
                errors.title ? 'border-danger focus:ring-danger/25' : ''
              }`}
              {...register('title')}
            />
            {errors.title && (
              <span className="text-[10px] text-danger block mt-1 ml-1">{errors.title.message}</span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Total Amount ($)</label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                className={`w-full glass-input rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 ${
                  errors.amount ? 'border-danger focus:ring-danger/25' : ''
                }`}
                {...register('amount', { valueAsNumber: true })}
              />
              {errors.amount && (
                <span className="text-[10px] text-danger block mt-1 ml-1">{errors.amount.message}</span>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Paid By</label>
              <select
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white bg-slate-900 border-white/8"
                {...register('paid_by')}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name} {m.id === currentUserId ? '(You)' : ''}
                  </option>
                ))}
              </select>
              {errors.paid_by && (
                <span className="text-[10px] text-danger block mt-1 ml-1">{errors.paid_by.message}</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Split Method</label>
              <select
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white bg-slate-900 border-white/8"
                {...register('split_type')}
              >
                <option value="equal">Equally (1/N)</option>
                <option value="percentage">Percentages</option>
                <option value="exact">Exact Amounts</option>
              </select>
              {errors.split_type && (
                <span className="text-[10px] text-danger block mt-1 ml-1">{errors.split_type.message}</span>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Receipt</label>
              <label
                htmlFor="receipt-file"
                className="w-full glass-input rounded-xl px-4 py-3 text-sm text-slate-400 flex items-center gap-2 justify-center cursor-pointer hover:bg-white/5 transition border-white/8"
              >
                {receiptFile || prefilledExpense?.receipt_url ? (
                  <>
                    <i className="fa-solid fa-paperclip text-success"></i>
                    <span className="truncate max-w-[120px]">
                      {receiptFile ? receiptFile.name : 'Receipt Attached'}
                    </span>
                  </>
                ) : (
                  <>
                    <i className="fa-solid fa-cloud-arrow-up text-accent"></i>
                    <span>Upload Image</span>
                  </>
                )}
                <input
                  id="receipt-file"
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Split Details Selection box */}
          <div className="glass-panel p-4 bg-white/5 border border-white/10 rounded-2xl max-h-40 overflow-y-auto space-y-2">
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block mb-1">
              {selectedSplitType === 'equal' && 'Split between:'}
              {selectedSplitType === 'percentage' && 'Percentages (Total must be 100%):'}
              {selectedSplitType === 'exact' && 'Exact Amounts:'}
            </span>

            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between text-xs py-1 border-b border-white/5 last:border-0">
                <div className="flex items-center gap-2">
                  {selectedSplitType === 'equal' && (
                    <input
                      type="checkbox"
                      checked={!!selectedMembers[m.id]}
                      onChange={(e) =>
                        setSelectedMembers({ ...selectedMembers, [m.id]: e.target.checked })
                      }
                      className="rounded border-white/20 text-accent focus:ring-0"
                    />
                  )}
                  <span className="text-white font-medium text-xs">
                    {m.display_name} {m.id === currentUserId ? '(You)' : ''}
                  </span>
                </div>

                {selectedSplitType === 'percentage' && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.1"
                      placeholder="0.0"
                      value={percentages[m.id] || ''}
                      onChange={(e) =>
                        setPercentages({ ...percentages, [m.id]: e.target.value })
                      }
                      className="w-16 text-center py-1 rounded bg-white/5 border border-white/10 text-white text-xs focus:outline-none focus:border-accent"
                    />
                    <span className="text-slate-400 text-xs">%</span>
                  </div>
                )}

                {selectedSplitType === 'exact' && (
                  <div className="flex items-center gap-1">
                    <span className="text-slate-400 text-xs">$</span>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={exactAmounts[m.id] || ''}
                      onChange={(e) =>
                        setExactAmounts({ ...exactAmounts, [m.id]: e.target.value })
                      }
                      className="w-20 text-center py-1 rounded bg-white/5 border border-white/10 text-white text-xs focus:outline-none focus:border-accent"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Notes / Memo</label>
            <textarea
              placeholder="Additional split context or itemized summaries..."
              rows={2}
              className={`w-full glass-input rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 resize-none ${
                errors.notes ? 'border-danger focus:ring-danger/25' : ''
              }`}
              {...register('notes')}
            />
            {errors.notes && (
              <span className="text-[10px] text-danger block mt-1 ml-1">{errors.notes.message}</span>
            )}
          </div>

          <div className="pt-4 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:text-white transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-accent hover:bg-accent/80 border border-accent/20 text-white transition cursor-pointer flex items-center gap-2"
            >
              {loading ? (
                <i className="fa-solid fa-spinner animate-spin"></i>
              ) : (
                'Publish Expense'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

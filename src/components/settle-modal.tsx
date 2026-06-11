'use client';

import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { MemberProfile, Debt } from '@/lib/calculations';
import { GlassCard } from './glass-card';
import { X, Loader, CheckCircle2, AlertCircle } from 'lucide-react';
import confetti from 'canvas-confetti';
import { SlideUp } from './animations';

interface SettleModalProps {
  groupId: string;
  members: MemberProfile[];
  currentUserId: string;
  prefilledDebt: Debt | null;
  onClose: () => void;
  onSuccess: () => void;
}

const settleSchema = z.object({
  payer_id: z.string().uuid('Please select a valid payer'),
  payee_id: z.string().uuid('Please select a valid payee'),
  amount: z.number({ message: 'Please enter a valid amount' }).positive('Please enter a positive settlement amount'),
  notes: z.string().optional(),
}).refine((data) => data.payer_id !== data.payee_id, {
  message: 'Payer and Payee cannot be the same person',
  path: ['payee_id'],
});

type SettleFormValues = z.infer<typeof settleSchema>;

export default function SettleModal({
  groupId,
  members,
  currentUserId,
  prefilledDebt,
  onClose,
  onSuccess,
}: SettleModalProps) {
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<SettleFormValues>({
    resolver: zodResolver(settleSchema),
    defaultValues: {
      payer_id: currentUserId,
      payee_id: '',
      amount: 0,
      notes: '',
    },
  });

  useEffect(() => {
    // Prefill if debt selected
    if (prefilledDebt) {
      setValue('payer_id', prefilledDebt.fromId);
      setValue('payee_id', prefilledDebt.toId);
      setValue('amount', prefilledDebt.amount);
      setValue('notes', `Settlement: ${prefilledDebt.fromDisplayName} paid ${prefilledDebt.toDisplayName}`);
    } else {
      // Find another member to pay by default
      const otherMember = members.find((m) => m.id !== currentUserId);
      if (otherMember) {
        setValue('payee_id', otherMember.id);
      }
    }
  }, [prefilledDebt, members, currentUserId, setValue]);

  // Settlement mutation
  const settleMutation = useMutation({
    mutationFn: async (values: SettleFormValues) => {
      const { error } = await supabase
        .from('settlements')
        .insert({
          group_id: groupId,
          payer_id: values.payer_id,
          payee_id: values.payee_id,
          amount: values.amount,
          notes: values.notes ? values.notes.trim() : null,
          created_by: currentUserId,
        });

      if (error) throw error;
    },
    onSuccess: () => {
      // Trigger Confetti Celebration!
      confetti({
        particleCount: 150,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#6366F1', '#22C55E', '#10B981', '#3B82F6', '#EC4899'],
      });

      queryClient.invalidateQueries({ queryKey: ['group', groupId] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      onSuccess();
    },
  });

  const onSubmit = (data: SettleFormValues) => {
    settleMutation.mutate(data);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md overflow-y-auto">
      <div className="glass-card max-w-md w-full rounded-3xl p-6 sm:p-8 relative bg-slate-900/80 shadow-2xl border-white/10 my-8">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white transition w-8 h-8 rounded-full bg-white/5 flex items-center justify-center cursor-pointer"
        >
          <i className="fa-solid fa-xmark"></i>
        </button>

        <div className="mb-6 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-success/15 border border-success/20 text-success flex items-center justify-center text-sm shrink-0">
            <i className="fa-solid fa-money-bill-transfer"></i>
          </div>
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">Record Settlement</h2>
            <p className="text-xs text-slate-400 mt-0.5 font-medium">Clear debts between group members.</p>
          </div>
        </div>

        {settleMutation.isError && (
          <div className="mb-5 p-3 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation shrink-0"></i>
            <span>{(settleMutation.error as any).message || 'Failed to record settlement.'}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Who Paid? (Debtor)</label>
            <select
              className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white bg-slate-900 border-white/8"
              {...register('payer_id')}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name} {m.id === currentUserId ? '(You)' : ''}
                </option>
              ))}
            </select>
            {errors.payer_id && (
              <span className="text-[10px] text-danger block mt-1 ml-1">{errors.payer_id.message}</span>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Who Received? (Creditor)</label>
            <select
              className="w-full glass-input rounded-xl px-4 py-3 text-sm text-white bg-slate-900 border-white/8"
              {...register('payee_id')}
            >
              <option value="" disabled>Select member...</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name} {m.id === currentUserId ? '(You)' : ''}
                </option>
              ))}
            </select>
            {errors.payee_id && (
              <span className="text-[10px] text-danger block mt-1 ml-1">{errors.payee_id.message}</span>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Settlement Amount ($)</label>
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
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Notes (Optional)</label>
            <input
              type="text"
              placeholder="Settle lunch, cash transfer..."
              className={`w-full glass-input rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 ${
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
              disabled={settleMutation.isPending}
              className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-success hover:bg-success/80 border border-success/20 text-white transition cursor-pointer flex items-center gap-2 shadow-lg shadow-success/15"
            >
              {settleMutation.isPending ? (
                <i className="fa-solid fa-spinner animate-spin"></i>
              ) : (
                'Record Payment'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

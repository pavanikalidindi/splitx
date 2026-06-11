'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { GlassCard } from '@/components/glass-card';
import { SlideUp } from '@/components/animations';
import { Mail, ArrowRight, Loader, AlertCircle } from 'lucide-react';

const resetSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

type ResetFormValues = z.infer<typeof resetSchema>;

export default function ResetPasswordPage() {
  const [success, setSuccess] = useState(false);
  const [sentEmail, setSentEmail] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetFormValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { email: '' },
  });

  const resetMutation = useMutation({
    mutationFn: async (values: ResetFormValues) => {
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) throw error;
      return values.email;
    },
    onSuccess: (email) => {
      setSentEmail(email);
      setSuccess(true);
    },
  });

  const onSubmit = (data: ResetFormValues) => {
    resetMutation.mutate(data);
  };

  return (
    <div className="flex justify-center items-center py-12 md:py-20">
      <SlideUp className="w-full max-w-md">
        <GlassCard className="border border-white/10 bg-slate-900/60 p-8 shadow-2xl">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-extrabold tracking-tight text-white mb-2">Reset Password</h2>
            <p className="text-sm text-slate-400">Enter your email and we will send you a reset link.</p>
          </div>

          {resetMutation.isError && (
            <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{(resetMutation.error as any).message || 'Failed to send reset link.'}</span>
            </div>
          )}

          {success ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 rounded-full flex items-center justify-center mx-auto text-2xl font-bold">
                ✓
              </div>
              <h3 className="text-xl font-bold text-white">Reset Link Sent</h3>
              <p className="text-slate-300 text-sm">
                We sent a password reset link to <span className="font-semibold text-white">{sentEmail}</span>. Please check your inbox.
              </p>
              <div className="pt-4">
                <Link
                  href="/login"
                  className="inline-flex items-center space-x-2 text-[#6366F1] font-semibold hover:text-indigo-400 transition-colors"
                >
                  <span>Back to Login</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              <div className="flex flex-col space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 ml-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="email"
                    placeholder="name@example.com"
                    className={`w-full pl-11 glass-input ${errors.email ? 'border-rose-500 focus:ring-rose-500/25' : ''}`}
                    {...register('email')}
                  />
                </div>
                {errors.email && (
                  <span className="text-[10px] text-rose-400 ml-1">{errors.email.message}</span>
                )}
              </div>

              <button
                type="submit"
                disabled={resetMutation.isPending}
                className="w-full flex items-center justify-center space-x-2 py-3.5 px-4 rounded-2xl bg-[#6366F1] hover:bg-[#5053db] disabled:opacity-50 text-white font-semibold shadow-lg shadow-indigo-500/20 border border-indigo-400/20 hover:border-indigo-400/40 transition-all duration-300 cursor-pointer"
              >
                {resetMutation.isPending ? (
                  <Loader className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <span>Send Reset Link</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {!success && (
            <div className="mt-8 pt-6 border-t border-white/10 text-center text-sm text-slate-400">
              Remember your password?{' '}
              <Link href="/login" className="font-semibold text-white hover:text-indigo-300 transition-colors">
                Sign In
              </Link>
            </div>
          )}
        </GlassCard>
      </SlideUp>
    </div>
  );
}

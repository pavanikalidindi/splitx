'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { SlideUp } from '@/components/animations';

const signupSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  username: z.string()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-z0-9_]+$/, 'Username can only contain lowercase letters, numbers, and underscores'),
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type SignupFormValues = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const router = useRouter();
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [emailSentTo, setEmailSentTo] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      setInviteCode(params.get('invite'));
    }
  }, []);

  useEffect(() => {
    async function checkAuth() {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        router.push('/dashboard');
      }
    }
    checkAuth();
  }, [router]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      name: '',
      username: '',
      email: '',
      password: '',
    },
  });

  const signupMutation = useMutation({
    mutationFn: async (values: SignupFormValues) => {
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: {
            name: values.name.trim(),
            username: values.username.trim().toLowerCase(),
          },
        },
      });

      if (error) throw error;
      return data;
    },
    onSuccess: async (data) => {
      if (data.session) {
        // Auto-login active, try joining group if invite code exists
        if (inviteCode) {
          try {
            const { data: groupData } = await supabase
              .from('groups')
              .select('id')
              .eq('invite_code', inviteCode)
              .single();

            if (groupData) {
              await supabase
                .from('group_members')
                .insert({
                  group_id: groupData.id,
                  user_id: data.session.user.id,
                });
              router.push(`/groups/${groupData.id}`);
              return;
            }
          } catch (err) {
            console.error('Failed to auto join group:', err);
          }
        }
        router.push('/dashboard');
        router.refresh();
      } else {
        // Confirmation email required
        setEmailSentTo(data.user?.email || '');
        setSuccess(true);
      }
    },
  });

  const onSubmit = (data: SignupFormValues) => {
    signupMutation.mutate(data);
  };

  return (
    <div className="flex justify-center items-center py-12 md:py-20 relative z-10">
      <SlideUp className="w-full max-w-md">
        <div className="glass-card max-w-md w-full rounded-3xl p-8 relative bg-slate-900/60 shadow-2xl border-white/10 overflow-hidden">
          <div className="absolute -bottom-12 -right-12 w-32 h-32 bg-emerald-500/10 rounded-full filter blur-xl"></div>
          
          <div className="text-center mb-6 relative z-10">
            <h2 className="text-xl font-bold tracking-tight text-white">Create your SplitX Account</h2>
            <p className="text-xs text-slate-400 mt-1">Start optimizing collective group finances flawlessly</p>
          </div>

          {signupMutation.isError && (
            <div className="mb-4 p-3 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs relative z-10 flex items-center gap-2">
              <i className="fa-solid fa-circle-exclamation"></i>
              <span>{(signupMutation.error as any).message || 'Failed to create account.'}</span>
            </div>
          )}

          {success ? (
            <div className="text-center py-6 space-y-4 relative z-10">
              <div className="w-16 h-16 bg-success/25 border border-success/30 text-success rounded-full flex items-center justify-center mx-auto text-2xl font-bold">
                ✓
              </div>
              <h3 className="text-xl font-bold text-white">Check your email</h3>
              <p className="text-slate-300 text-sm">
                We sent a confirmation link to <span className="font-semibold text-white">{emailSentTo}</span>. Click the link to complete registration and start using SplitX.
              </p>
              <div className="pt-4">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 text-accent font-semibold hover:underline"
                >
                  <span>Go to Login</span>
                  <i className="fa-solid fa-arrow-right text-xs"></i>
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 relative z-10">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Full Name</label>
                <input
                  type="text"
                  placeholder="Sarah Jenkins"
                  className={`w-full glass-input rounded-xl px-4 py-3 text-sm text-white placeholder-slate-600 ${
                    errors.name ? 'border-danger focus:ring-danger/25' : ''
                  }`}
                  {...register('name')}
                />
                {errors.name && (
                  <span className="text-[10px] text-danger block mt-1 ml-1">{errors.name.message}</span>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Username</label>
                <input
                  type="text"
                  placeholder="sarah_jenkins"
                  className={`w-full glass-input rounded-xl px-4 py-3 text-sm text-white placeholder-slate-600 ${
                    errors.username ? 'border-danger focus:ring-danger/25' : ''
                  }`}
                  {...register('username')}
                />
                {errors.username && (
                  <span className="text-[10px] text-danger block mt-1 ml-1">{errors.username.message}</span>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Email Address</label>
                <input
                  type="email"
                  placeholder="sarah.j@designx.io"
                  className={`w-full glass-input rounded-xl px-4 py-3 text-sm text-white placeholder-slate-600 ${
                    errors.email ? 'border-danger focus:ring-danger/25' : ''
                  }`}
                  {...register('email')}
                />
                {errors.email && (
                  <span className="text-[10px] text-danger block mt-1 ml-1">{errors.email.message}</span>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">Password</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  className={`w-full glass-input rounded-xl px-4 py-3 text-sm text-white placeholder-slate-600 ${
                    errors.password ? 'border-danger focus:ring-danger/25' : ''
                  }`}
                  {...register('password')}
                />
                {errors.password && (
                  <span className="text-[10px] text-danger block mt-1 ml-1">{errors.password.message}</span>
                )}
              </div>

              <button
                type="submit"
                disabled={signupMutation.isPending}
                className="w-full py-3.5 mt-2 rounded-xl text-xs font-semibold bg-accent hover:bg-accent/80 text-white transition tracking-wide shadow-lg shadow-accent/20 cursor-pointer flex items-center justify-center gap-2"
              >
                {signupMutation.isPending ? (
                  <i className="fa-solid fa-spinner animate-spin"></i>
                ) : (
                  'Register Credentials'
                )}
              </button>
            </form>
          )}

          {!success && (
            <p className="text-center text-xs text-slate-400 mt-6 relative z-10">
              Already using SplitX?{' '}
              <Link href="/login" className="text-accent font-semibold hover:underline">
                Log in
              </Link>
            </p>
          )}
        </div>
      </SlideUp>
    </div>
  );
}

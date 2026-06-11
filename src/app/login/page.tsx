'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { SlideUp } from '@/components/animations';

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();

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
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const loginMutation = useMutation({
    mutationFn: async (values: LoginFormValues) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      router.push('/dashboard');
      router.refresh();
    },
  });

  const onSubmit = (data: LoginFormValues) => {
    loginMutation.mutate(data);
  };

  return (
    <div className="flex justify-center items-center py-12 md:py-20 relative z-10">
      <SlideUp className="w-full max-w-md">
        <div className="glass-card max-w-md w-full rounded-3xl p-8 relative bg-slate-900/60 shadow-2xl border-white/10 overflow-hidden">
          <div className="absolute -top-12 -left-12 w-32 h-32 bg-accent/20 rounded-full filter blur-xl"></div>
          
          <div className="text-center mb-6 relative z-10">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent to-indigo-400 flex items-center justify-center mx-auto mb-3 shadow-lg shadow-accent/20">
              <i className="fa-solid fa-clone text-white text-xs"></i>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-white">Welcome back to SplitX</h2>
            <p className="text-xs text-slate-400 mt-1">Enter your details to sync your dashboards</p>
          </div>

          {loginMutation.isError && (
            <div className="mb-4 p-3 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs relative z-10 flex items-center gap-2">
              <i className="fa-solid fa-circle-exclamation"></i>
              <span>{(loginMutation.error as any).message || 'Failed to sign in.'}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 relative z-10">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Email Address</label>
              <input
                type="email"
                placeholder="name@domain.com"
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
              <div className="flex justify-between items-center mb-1.5">
                <label className="block text-xs font-medium text-slate-400">Password</label>
                <Link href="/reset-password" className="text-[11px] text-accent hover:underline">
                  Forgot?
                </Link>
              </div>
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
              disabled={loginMutation.isPending}
              className="w-full py-3.5 mt-2 rounded-xl text-xs font-semibold bg-accent hover:bg-accent/80 text-white transition tracking-wide shadow-lg shadow-accent/20 cursor-pointer flex items-center justify-center gap-2"
            >
              {loginMutation.isPending ? (
                <i className="fa-solid fa-spinner animate-spin"></i>
              ) : (
                'Authenticate Account'
              )}
            </button>
          </form>

          <p className="text-center text-xs text-slate-400 mt-6 relative z-10">
            Don't have an account?{' '}
            <Link href="/signup" className="text-accent font-semibold hover:underline">
              Sign up
            </Link>
          </p>
        </div>
      </SlideUp>
    </div>
  );
}

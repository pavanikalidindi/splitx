'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { GlassCard } from '@/components/glass-card';
import { SlideUp } from '@/components/animations';
import { User, AtSign, Mail, Shield, Camera, Loader, Check, Copy, AlertCircle } from 'lucide-react';

const profileSchema = z.object({
  display_name: z.string().min(2, 'Name must be at least 2 characters'),
  username: z.string()
    .min(3, 'Username must be at least 3 characters')
    .regex(/^[a-z0-9_]+$/, 'Username can only contain lowercase letters, numbers, and underscores'),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

interface UserProfile {
  id: string;
  display_name: string;
  username: string;
  email: string;
  splitx_id: string;
  avatar_url?: string | null;
}

export default function ProfilePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [success, setSuccess] = useState(false);

  // Fetch profile via TanStack Query
  const { data: profile, isLoading, error: fetchError } = useQuery<UserProfile>({
    queryKey: ['current-user'],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/login');
        throw new Error('Not authenticated');
      }

      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', session.user.id)
        .single();

      if (error) throw error;
      return data as UserProfile;
    },
  });

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      display_name: '',
      username: '',
    },
  });

  // Prefill form when data is loaded
  useEffect(() => {
    if (profile) {
      setValue('display_name', profile.display_name);
      setValue('username', profile.username);
    }
  }, [profile, setValue]);

  // Profile text mutation
  const updateProfileMutation = useMutation({
    mutationFn: async (values: ProfileFormValues) => {
      if (!profile) return;
      const { error } = await supabase
        .from('users')
        .update({
          display_name: values.display_name.trim(),
          username: values.username.trim().toLowerCase(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', profile.id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      setSuccess(true);
      queryClient.invalidateQueries({ queryKey: ['current-user'] });
      setTimeout(() => setSuccess(false), 3000);
    },
  });

  // Avatar upload mutation
  const avatarUploadMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!profile) return;
      const fileExt = file.name.split('.').pop();
      const fileName = `avatars/${profile.id}-${Date.now()}-${Math.random()}.${fileExt}`;

      // Upload to receipts storage bucket
      const { error: uploadError } = await supabase.storage
        .from('receipts')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('receipts')
        .getPublicUrl(fileName);

      // Update users table
      const { error: updateError } = await supabase
        .from('users')
        .update({ avatar_url: publicUrl })
        .eq('id', profile.id);

      if (updateError) throw updateError;
      return publicUrl;
    },
    onSuccess: () => {
      setSuccess(true);
      queryClient.invalidateQueries({ queryKey: ['current-user'] });
      setTimeout(() => setSuccess(false), 3000);
    },
  });

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      avatarUploadMutation.mutate(file);
    }
  };

  const copyCode = async () => {
    if (profile?.splitx_id) {
      await navigator.clipboard.writeText(profile.splitx_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const onSubmit = (data: ProfileFormValues) => {
    updateProfileMutation.mutate(data);
  };

  if (isLoading) {
    return (
      <div className="flex h-[75vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
      </div>
    );
  }

  if (fetchError || !profile) {
    return (
      <div className="flex h-[75vh] items-center justify-center text-rose-400 gap-2">
        <AlertCircle className="w-5 h-5" />
        <span>Failed to load profile. Please sign in again.</span>
      </div>
    );
  }

  const mutating = updateProfileMutation.isPending || avatarUploadMutation.isPending;

  return (
    <div className="flex justify-center items-center py-6 md:py-12">
      <SlideUp className="w-full max-w-lg">
        <GlassCard className="border border-white/10 bg-slate-900/60 p-8 shadow-2xl space-y-6">
          <div className="text-center">
            <h2 className="text-3xl font-extrabold text-white">Your Profile</h2>
            <p className="text-sm text-slate-400 mt-1">Manage your account information and avatar.</p>
          </div>

          {(updateProfileMutation.isError || avatarUploadMutation.isError) && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {((updateProfileMutation.error || avatarUploadMutation.error) as any).message ||
                  'An error occurred.'}
              </span>
            </div>
          )}

          {success && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm text-center font-medium">
              Profile updated successfully!
            </div>
          )}

          {/* Avatar Upload Container */}
          <div className="flex flex-col items-center space-y-4">
            <div className="relative group cursor-pointer w-24 h-24 rounded-full bg-slate-800 border border-white/10 overflow-hidden shadow-inner flex items-center justify-center">
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.avatar_url}
                  alt={profile.display_name}
                  className="w-full h-full object-cover group-hover:opacity-75 transition-opacity"
                />
              ) : (
                <span className="text-3xl font-extrabold text-slate-400 uppercase">
                  {profile.display_name[0]}
                </span>
              )}

              <label
                htmlFor="avatar-file"
                className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity cursor-pointer"
              >
                {avatarUploadMutation.isPending ? (
                  <Loader className="w-6 h-6 text-white animate-spin" />
                ) : (
                  <Camera className="w-6 h-6 text-white" />
                )}
              </label>
              <input
                id="avatar-file"
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                disabled={mutating}
                className="hidden"
              />
            </div>
            <div className="text-center">
              <span className="text-xs text-slate-400">Click on your image to change your avatar</span>
            </div>
          </div>

          <hr className="border-white/10" />

          {/* User Code Box */}
          <div className="glass-panel bg-white/5 border border-white/10 p-4 rounded-2xl flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <Shield className="w-5 h-5 text-indigo-400" />
              <div>
                <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">Unique User ID</span>
                <span className="font-mono text-white font-extrabold">{profile.splitx_id}</span>
              </div>
            </div>
            <button
              onClick={copyCode}
              className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy ID</span>
                </>
              )}
            </button>
          </div>

          {/* Update Profile Form */}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-slate-300 ml-1">Full Name</label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Alex Rivera"
                  className={`w-full pl-11 glass-input ${errors.display_name ? 'border-rose-500 focus:ring-rose-500/25' : ''}`}
                  {...register('display_name')}
                />
              </div>
              {errors.display_name && (
                <span className="text-[10px] text-rose-400 ml-1">{errors.display_name.message}</span>
              )}
            </div>

            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-slate-300 ml-1">Username</label>
              <div className="relative">
                <AtSign className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="alex_rivera"
                  className={`w-full pl-11 glass-input ${errors.username ? 'border-rose-500 focus:ring-rose-500/25' : ''}`}
                  {...register('username')}
                />
              </div>
              {errors.username && (
                <span className="text-[10px] text-rose-400 ml-1">{errors.username.message}</span>
              )}
            </div>

            <div className="flex flex-col space-y-1">
              <label className="text-xs font-semibold text-slate-300 ml-1">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="email"
                  disabled
                  value={profile.email}
                  className="w-full pl-11 glass-input opacity-60 cursor-not-allowed select-none bg-slate-950/20"
                />
              </div>
              <span className="text-[10px] text-slate-500 ml-1">
                Email address is managed securely by Supabase and cannot be changed here.
              </span>
            </div>

            <button
              type="submit"
              disabled={mutating}
              className="w-full flex items-center justify-center space-x-2 py-3.5 px-4 rounded-2xl bg-[#6366F1] hover:bg-[#5053db] disabled:opacity-50 text-white font-semibold shadow-lg shadow-indigo-500/20 border border-indigo-400/20 hover:border-indigo-400/40 transition-all duration-300 cursor-pointer pt-3"
            >
              {updateProfileMutation.isPending ? (
                <Loader className="w-5 h-5 animate-spin" />
              ) : (
                <span>Save Changes</span>
              )}
            </button>
          </form>
        </GlassCard>
      </SlideUp>
    </div>
  );
}

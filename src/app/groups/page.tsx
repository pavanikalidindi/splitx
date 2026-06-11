'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { GlassCard } from '@/components/glass-card';
import { SlideUp, FadeIn } from '@/components/animations';
import { Plus, Users, X, Loader, ChevronRight, AlertCircle } from 'lucide-react';

const groupSchema = z.object({
  name: z.string().min(2, 'Group name must be at least 2 characters'),
  description: z.string().max(200, 'Description cannot exceed 200 characters').optional().or(z.literal('')),
});

type GroupFormValues = z.infer<typeof groupSchema>;

interface Group {
  id: string;
  name: string;
  description: string | null;
  avatar_url: string | null;
  created_at: string;
  created_by: string;
}

export default function GroupsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);

  // Fetch current user id
  const { data: userId } = useQuery<string | null>({
    queryKey: ['current-user-id'],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      return session?.user?.id || null;
    },
  });

  // Fetch groups user is member of
  const { data: groups, isLoading, error } = useQuery<Group[]>({
    queryKey: ['groups'],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/login');
        return [];
      }

      const { data, error } = await supabase
        .from('group_members')
        .select(`
          group_id,
          groups (
            id,
            name,
            description,
            avatar_url,
            created_at,
            created_by
          )
        `)
        .eq('user_id', session.user.id);

      if (error) throw error;
      return (data || []).map((mg: any) => mg.groups).filter(Boolean) as Group[];
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<GroupFormValues>({
    resolver: zodResolver(groupSchema),
    defaultValues: {
      name: '',
      description: '',
    },
  });

  // Create group mutation
  const createGroupMutation = useMutation({
    mutationFn: async (values: GroupFormValues) => {
      if (!userId) throw new Error('User not loaded');

      // 1. Create group
      const { data: groupData, error: groupErr } = await supabase
        .from('groups')
        .insert({
          name: values.name.trim(),
          description: values.description ? values.description.trim() : null,
          created_by: userId,
        })
        .select()
        .single();

      if (groupErr) throw groupErr;

      // 2. Add creator as first member
      const { error: memberErr } = await supabase
        .from('group_members')
        .insert({
          group_id: groupData.id,
          user_id: userId,
        });

      if (memberErr) throw memberErr;
      return groupData;
    },
    onSuccess: (groupData) => {
      reset();
      setShowModal(false);
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      router.push(`/groups/${groupData.id}`);
    },
  });

  const onSubmit = (data: GroupFormValues) => {
    createGroupMutation.mutate(data);
  };

  if (isLoading) {
    return (
      <div className="flex h-[75vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <SlideUp className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-gradient">Groups</h1>
          <p className="text-sm text-slate-400">Manage all your shared expense circles here.</p>
        </div>

        <button
          onClick={() => {
            reset();
            setShowModal(true);
          }}
          className="flex items-center space-x-2 px-5 py-3 rounded-2xl bg-[#6366F1] hover:bg-[#5053db] text-white text-sm font-bold shadow-lg shadow-indigo-500/20 border border-indigo-400/20 hover:border-indigo-400/45 transition-all cursor-pointer"
        >
          <Plus className="w-5 h-5" />
          <span>New Group</span>
        </button>
      </SlideUp>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center gap-2 max-w-2xl mx-auto">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{(error as any).message || 'Failed to load groups.'}</span>
        </div>
      )}

      {/* Group List Grid */}
      <FadeIn delay={0.1}>
        {!groups || groups.length === 0 ? (
          <GlassCard className="text-center py-20 border border-white/10 space-y-6 max-w-2xl mx-auto">
            <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mx-auto text-slate-400">
              <Users className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-bold text-white">Create your first group</h3>
              <p className="text-sm text-slate-400 max-w-sm mx-auto">
                Invite friends using their SplitX ID or share an invite link to track flat rents, trips, or dining bills.
              </p>
            </div>
            <button
              onClick={() => setShowModal(true)}
              className="px-6 py-3 rounded-xl bg-[#6366F1] hover:bg-indigo-600 text-white font-semibold shadow-md transition-all cursor-pointer border border-indigo-400/25"
            >
              Get Started
            </button>
          </GlassCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {groups.map((group) => (
              <Link href={`/groups/${group.id}`} key={group.id} className="block group">
                <GlassCard hoverable className="border border-white/10 p-6 flex flex-col justify-between h-48">
                  <div>
                    <div className="flex items-center space-x-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-[#6366F1] flex items-center justify-center font-extrabold uppercase text-lg shrink-0">
                        {group.name.substring(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-white text-lg group-hover:text-indigo-300 transition-colors truncate">
                          {group.name}
                        </h3>
                        <span className="text-[10px] text-slate-400">Created {new Date(group.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                    {group.description && (
                      <p className="text-xs text-slate-300 mt-4 line-clamp-2 leading-relaxed">
                        {group.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-4 border-t border-white/5 flex items-center justify-end text-xs text-indigo-400 font-bold group-hover:text-indigo-300">
                    <span>View details</span>
                    <ChevronRight className="w-4 h-4 ml-1 group-hover:translate-x-1 transition-transform" />
                  </div>
                </GlassCard>
              </Link>
            ))}
          </div>
        )}
      </FadeIn>

      {/* Creation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <SlideUp className="w-full max-w-md">
            <GlassCard className="border border-white/15 bg-slate-900/90 p-8 shadow-2xl relative">
              <button
                onClick={() => setShowModal(false)}
                className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="mb-6">
                <h3 className="text-2xl font-extrabold text-white">Create Group</h3>
                <p className="text-xs text-slate-400 mt-1">Start a new shared expense ledger.</p>
              </div>

              {createGroupMutation.isError && (
                <div className="mb-4 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{(createGroupMutation.error as any).message || 'Failed to create group.'}</span>
                </div>
              )}

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
                <div className="flex flex-col space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300 ml-1">Group Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Roommates 2026, Summer Trip"
                    className={`w-full glass-input ${errors.name ? 'border-rose-500 focus:ring-rose-500/25' : ''}`}
                    {...register('name')}
                  />
                  {errors.name && (
                    <span className="text-[10px] text-rose-400 ml-1">{errors.name.message}</span>
                  )}
                </div>

                <div className="flex flex-col space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300 ml-1">Description (Optional)</label>
                  <textarea
                    rows={3}
                    placeholder="Describe what this group is for..."
                    className={`w-full glass-input resize-none ${errors.description ? 'border-rose-500 focus:ring-rose-500/25' : ''}`}
                    {...register('description')}
                  />
                  {errors.description && (
                    <span className="text-[10px] text-rose-400 ml-1">{errors.description.message}</span>
                  )}
                </div>

                <div className="flex space-x-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="flex-1 py-3 rounded-xl border border-white/10 hover:bg-white/5 text-slate-300 text-sm font-semibold transition-all cursor-pointer text-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createGroupMutation.isPending}
                    className="flex-1 py-3 rounded-xl bg-[#6366F1] hover:bg-[#5053db] disabled:opacity-50 text-white text-sm font-semibold transition-all cursor-pointer"
                  >
                    {createGroupMutation.isPending ? <Loader className="w-5 h-5 animate-spin mx-auto" /> : 'Create'}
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

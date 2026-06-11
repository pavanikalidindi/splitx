'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { GlassCard } from '@/components/glass-card';
import { SlideUp } from '@/components/animations';
import { Loader, AlertCircle, ArrowRight } from 'lucide-react';
import Link from 'next/link';

interface GroupJoinProps {
  params: Promise<{ code: string }>;
}

export default function GroupJoinPage({ params }: GroupJoinProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { code: inviteCode } = React.use(params);

  // 1. Fetch group by invite code
  const { data: group, isLoading: loadingGroup, error: groupError } = useQuery({
    queryKey: ['invite-group', inviteCode],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('groups')
        .select('*')
        .eq('invite_code', inviteCode)
        .single();

      if (error) throw error;
      return data;
    },
  });

  // 2. Perform membership checking and join
  const joinMutation = useMutation({
    mutationFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        // Redirect to signup preserving invite code
        router.push(`/signup?invite=${inviteCode}`);
        return null;
      }

      if (!group) throw new Error('Group not found');

      // Check if already a member
      const { data: membership } = await supabase
        .from('group_members')
        .select('*')
        .eq('group_id', group.id)
        .eq('user_id', session.user.id)
        .single();

      if (membership) {
        return group.id; // Already joined
      }

      // Join user to group
      const { error: joinErr } = await supabase
        .from('group_members')
        .insert({
          group_id: group.id,
          user_id: session.user.id,
        });

      if (joinErr) throw joinErr;
      return group.id;
    },
    onSuccess: (groupId) => {
      if (groupId) {
        queryClient.invalidateQueries({ queryKey: ['groups'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        router.push(`/groups/${groupId}`);
      }
    },
  });

  useEffect(() => {
    if (group) {
      joinMutation.mutate();
    }
  }, [group]);

  const loading = loadingGroup || joinMutation.isPending;
  const error = groupError || joinMutation.error;

  if (loading) {
    return (
      <div className="flex h-[75vh] flex-col items-center justify-center space-y-4">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent" />
        <p className="text-sm text-slate-400">Processing group invite link...</p>
      </div>
    );
  }

  return (
    <div className="flex justify-center items-center py-12 md:py-20">
      <SlideUp className="w-full max-w-md">
        <GlassCard className="border border-white/10 bg-slate-900/60 p-8 shadow-2xl space-y-6 text-center">
          <div className="w-16 h-16 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-full flex items-center justify-center mx-auto">
            <AlertCircle className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h3 className="text-xl font-bold text-white">Invitation Error</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              {error ? (error as any).message : 'An error occurred while joining this group.'}
            </p>
          </div>

          <div className="pt-4 flex flex-col space-y-3">
            <Link
              href="/dashboard"
              className="w-full py-3.5 px-4 rounded-xl bg-[#6366F1] hover:bg-[#5053db] text-white font-semibold shadow-md transition-all text-sm flex items-center justify-center gap-1.5"
            >
              <span>Go to Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </GlassCard>
      </SlideUp>
    </div>
  );
}

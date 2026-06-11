'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

interface UserProfile {
  id: string;
  display_name: string;
  username: string;
  splitx_id: string;
  avatar_url?: string | null;
}

interface Group {
  id: string;
  name: string;
}

export default function NavBar() {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [showGroupSelector, setShowGroupSelector] = useState(false);

  // Fetch session & profile using TanStack Query
  const { data: userProfile } = useQuery<UserProfile | null>({
    queryKey: ['current-user'],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return null;

      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', session.user.id)
        .single();
      
      if (error) throw error;
      return data as UserProfile;
    },
  });

  // Fetch groups for the Add Expense quick-select when on other pages
  const { data: userGroups } = useQuery<Group[]>({
    queryKey: ['user-groups-nav'],
    enabled: !!userProfile,
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return [];

      const { data, error } = await supabase
        .from('group_members')
        .select('groups(id, name)')
        .eq('user_id', session.user.id);
      
      if (error) return [];
      return (data || []).map((m: any) => m.groups) as Group[];
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await supabase.auth.signOut();
    },
    onSuccess: () => {
      queryClient.setQueryData(['current-user'], null);
      router.push('/');
    },
  });

  const handleAddExpenseClick = () => {
    const isGroupPage = pathname.startsWith('/groups/') && pathname.split('/').length === 3;
    if (isGroupPage) {
      // Dispatch custom event to open modal inside the group details page
      window.dispatchEvent(new CustomEvent('open-add-expense-modal'));
    } else {
      // Toggle group selection list
      setShowGroupSelector(!showGroupSelector);
    }
  };

  const selectGroupForExpense = (groupId: string) => {
    setShowGroupSelector(false);
    router.push(`/groups/${groupId}?addExpense=true`);
  };

  const copyCode = async () => {
    if (userProfile?.splitx_id) {
      await navigator.clipboard.writeText(userProfile.splitx_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const navLinks = userProfile
    ? [
        { href: '/dashboard', label: 'Dashboard' },
        { href: '/groups', label: 'Groups' },
        { href: '/profile', label: 'Profile' },
      ]
    : [];

  const isAuthPage = ['/login', '/signup', '/reset-password'].includes(pathname);

  return (
    <header className="sticky top-0 z-50 w-full glass-panel border-b border-white/5 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between relative">
        {/* Brand Logo */}
        <Link href={userProfile ? '/dashboard' : '/'} className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-accent to-indigo-400 flex items-center justify-center shadow-lg shadow-accent/20">
            <i className="fa-solid fa-clone text-white text-sm"></i>
          </div>
          <span className="text-xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-200 to-slate-400">
            Split<span className="text-accent">X</span>
          </span>
        </Link>

        {/* Desktop Nav Links */}
        {userProfile && (
          <nav className="hidden md:flex items-center gap-1 text-sm font-medium text-slate-400">
            {navLinks.map((link) => {
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`px-4 py-2 rounded-lg transition ${
                    isActive ? 'text-white bg-white/5' : 'hover:text-white hover:bg-white/5'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        )}

        {/* Action Controls */}
        <div className="flex items-center gap-4">
          {userProfile && (
            <>
              {/* Add Expense Button */}
              <button
                onClick={handleAddExpenseClick}
                className="glass-card px-4 py-2 rounded-xl text-xs font-semibold tracking-wide bg-accent text-white border-accent/30 hover:bg-accent/80 flex items-center gap-2 cursor-pointer shadow-lg shadow-accent/20"
              >
                <i className="fa-solid fa-plus"></i> Add Expense
              </button>

              {/* User splitx_id tag */}
              <button
                onClick={copyCode}
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-mono text-slate-300 hover:bg-white/10 hover:border-white/20 transition-all cursor-pointer"
                title="Click to copy SplitX ID"
              >
                <span>{userProfile.splitx_id}</span>
                {copied ? (
                  <i className="fa-solid fa-check text-success"></i>
                ) : (
                  <i className="fa-regular fa-copy text-slate-400"></i>
                )}
              </button>

              {/* Avatar circle */}
              <Link
                href="/profile"
                className="w-9 h-9 rounded-full overflow-hidden border border-white/20 hover:border-white/40 transition flex items-center justify-center bg-slate-900"
              >
                {userProfile.avatar_url ? (
                  <img
                    src={userProfile.avatar_url}
                    alt={userProfile.display_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xs font-bold text-white uppercase">{userProfile.display_name[0]}</span>
                )}
              </Link>

              {/* Logout button */}
              <button
                onClick={() => logoutMutation.mutate()}
                className="hidden sm:flex items-center justify-center w-8 h-8 rounded-lg bg-white/5 hover:bg-danger/10 hover:text-danger border border-white/10 hover:border-danger/20 transition cursor-pointer"
                title="Log Out"
                disabled={logoutMutation.isPending}
              >
                <i className="fa-solid fa-arrow-right-from-bracket text-xs"></i>
              </button>
            </>
          )}

          {!userProfile && !isAuthPage && (
            <div className="flex gap-1.5">
              <Link
                href="/login"
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium border border-white/5 transition text-slate-300 hover:text-white"
              >
                Login
              </Link>
              <Link
                href="/signup"
                className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium border border-accent/20 hover:bg-accent/80 transition"
              >
                Signup
              </Link>
            </div>
          )}
        </div>

        {/* Global Group Selector Dropdown */}
        {showGroupSelector && userProfile && (
          <div className="absolute top-16 right-4 w-64 glass-panel rounded-2xl p-4 shadow-2xl border-white/10 z-50">
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Select Group</span>
              <button onClick={() => setShowGroupSelector(false)} className="text-slate-400 hover:text-white">
                <i className="fa-solid fa-xmark text-xs"></i>
              </button>
            </div>
            {userGroups && userGroups.length > 0 ? (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {userGroups.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => selectGroupForExpense(g.id)}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium hover:bg-white/5 text-slate-200 hover:text-white transition"
                  >
                    {g.name}
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center py-4 text-xs text-slate-500">
                You are not in any groups yet. Create one first!
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

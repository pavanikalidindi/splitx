-- Enable Row Level Security (RLS)
alter table public.users enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements enable row level security;

-- Users: Authenticated users can query users to search by splitx_id/username
create policy "Allow auth read users" on public.users
  for select using (auth.role() = 'authenticated');

-- Users: Users can edit their own profile
create policy "Allow update own profile" on public.users
  for update using (auth.uid() = id);

-- Groups: Allow selection if user is a member or if they created the group
create policy "Allow select groups" on public.groups
  for select using (
    created_by = auth.uid()
    or
    exists (
      select 1 from public.group_members
      where group_members.group_id = groups.id and group_members.user_id = auth.uid()
    )
  );

-- Groups: Allow authenticated users to create groups
create policy "Allow insert groups" on public.groups
  for insert with check (auth.role() = 'authenticated');

-- Groups: Allow group members to edit group details
create policy "Allow update groups" on public.groups
  for update using (
    exists (
      select 1 from public.group_members
      where group_members.group_id = groups.id and group_members.user_id = auth.uid()
    )
  );

-- Group Members: Allow selection for all authenticated users (prevents infinite recursion)
create policy "Allow select membership" on public.group_members
  for select using (auth.role() = 'authenticated');

-- Group Members: Allow joining via invite link or inviting via SplitX ID
create policy "Allow insert membership" on public.group_members
  for insert with check (
    (auth.uid() = user_id) -- Joining self via invite link
    or
    exists (
      select 1 from public.group_members as gm
      where gm.group_id = group_members.group_id and gm.user_id = auth.uid() -- Invited by member
    )
  );

-- Group Members: Allow deleting membership (leaving or removing)
create policy "Allow delete membership" on public.group_members
  for delete using (
    (auth.uid() = user_id)
    or
    exists (
      select 1 from public.group_members as gm
      where gm.group_id = group_members.group_id and gm.user_id = auth.uid()
    )
  );

-- Expenses: Allow group members
create policy "Allow expense actions" on public.expenses
  for all using (
    exists (
      select 1 from public.group_members
      where group_members.group_id = expenses.group_id and group_members.user_id = auth.uid()
    )
  );

-- Expense Splits: Allow group members
create policy "Allow split actions" on public.expense_splits
  for all using (
    exists (
      select 1 from public.expenses
      join public.group_members on group_members.group_id = expenses.group_id
      where expenses.id = expense_splits.expense_id and group_members.user_id = auth.uid()
    )
  );

-- Settlements: Allow group members
create policy "Allow settlement actions" on public.settlements
  for all using (
    exists (
      select 1 from public.group_members
      where group_members.group_id = settlements.group_id and group_members.user_id = auth.uid()
    )
  );

-- Create Receipts storage bucket (public access)
insert into storage.buckets (id, name, public) 
values ('receipts', 'receipts', true)
on conflict (id) do nothing;

-- Drop existing policies if they exist to avoid conflict on re-run
drop policy if exists "Allow upload receipts" on storage.objects;
drop policy if exists "Allow read receipts" on storage.objects;

create policy "Allow upload receipts" on storage.objects
  for insert with check (bucket_id = 'receipts' and auth.role() = 'authenticated');

create policy "Allow read receipts" on storage.objects
  for select using (bucket_id = 'receipts' and auth.role() = 'authenticated');

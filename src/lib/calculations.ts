export interface MemberProfile {
  id: string;
  display_name: string;
  username: string;
  avatar_url?: string | null;
  splitx_id: string;
}

export interface Expense {
  id: string;
  title: string;
  amount: number;
  paid_by: string;
  split_type: 'equal' | 'percentage' | 'exact';
  expense_date: string;
}

export interface ExpenseSplit {
  expense_id: string;
  user_id: string;
  share_amount: number;
}

export interface Settlement {
  id: string;
  payer_id: string;
  payee_id: string;
  amount: number;
  settled_at: string;
}

export interface UserBalance {
  userId: string;
  displayName: string;
  username: string;
  avatarUrl?: string | null;
  splitxId: string;
  paid: number;
  owed: number;
  settlementsPaid: number;
  settlementsReceived: number;
  netBalance: number; // positive means they are owed, negative means they owe
}

export interface Debt {
  fromId: string;
  fromDisplayName: string;
  fromSplitxId: string;
  toId: string;
  toDisplayName: string;
  toSplitxId: string;
  amount: number;
}

/**
 * Calculates the total net balances and individual components for all group members.
 */
export function calculateGroupBalances(
  members: MemberProfile[],
  expenses: Expense[],
  splits: ExpenseSplit[],
  settlements: Settlement[]
): Record<string, UserBalance> {
  const balances: Record<string, UserBalance> = {};

  // Initialize balance sheet for each member
  members.forEach((m) => {
    balances[m.id] = {
      userId: m.id,
      displayName: m.display_name,
      username: m.username,
      avatarUrl: m.avatar_url,
      splitxId: m.splitx_id,
      paid: 0,
      owed: 0,
      settlementsPaid: 0,
      settlementsReceived: 0,
      netBalance: 0,
    };
  });

  // Calculate expense payments (paid)
  expenses.forEach((exp) => {
    if (balances[exp.paid_by]) {
      balances[exp.paid_by].paid += Number(exp.amount);
    }
  });

  // Calculate split shares (owed)
  splits.forEach((split) => {
    if (balances[split.user_id]) {
      balances[split.user_id].owed += Number(split.share_amount);
    }
  });

  // Calculate settlements
  settlements.forEach((settle) => {
    if (balances[settle.payer_id]) {
      balances[settle.payer_id].settlementsPaid += Number(settle.amount);
    }
    if (balances[settle.payee_id]) {
      balances[settle.payee_id].settlementsReceived += Number(settle.amount);
    }
  });

  // Compute net balances
  // netBalance = (paid - owed) + (settlementsPaid - settlementsReceived)
  // Positive means you have put in more than your share (others owe you)
  // Negative means you have put in less than your share (you owe others)
  members.forEach((m) => {
    const b = balances[m.id];
    b.netBalance = (b.paid - b.owed) + (b.settlementsPaid - b.settlementsReceived);
  });

  return balances;
}

/**
 * Simplifies the group debts using a greedy approach matching debtors and creditors.
 */
export function simplifyDebts(
  balances: Record<string, UserBalance>,
  members: MemberProfile[]
): Debt[] {
  const debts: Debt[] = [];
  
  // Create lists of debtors and creditors with non-zero balances
  // We use a precision threshold of $0.01 to avoid floating point issues
  const participants = Object.values(balances).map((b) => ({
    id: b.userId,
    name: b.displayName,
    code: b.splitxId,
    net: b.netBalance,
  }));

  const debtors = participants
    .filter((p) => p.net < -0.009)
    .sort((a, b) => a.net - b.net); // Ascending: most negative first (e.g. -50, -20)
    
  const creditors = participants
    .filter((p) => p.net > 0.009)
    .sort((a, b) => b.net - a.net); // Descending: most positive first (e.g. +60, +10)

  let dIdx = 0;
  let cIdx = 0;

  // Make copies of net balances to mutate during matchings
  const debtorBalances = debtors.map((d) => ({ ...d, net: -d.net })); // Make positive for easier calculation
  const creditorBalances = creditors.map((c) => ({ ...c }));

  while (dIdx < debtorBalances.length && cIdx < creditorBalances.length) {
    const debtor = debtorBalances[dIdx];
    const creditor = creditorBalances[cIdx];

    if (debtor.net < 0.009) {
      dIdx++;
      continue;
    }
    if (creditor.net < 0.009) {
      cIdx++;
      continue;
    }
 
    const settleAmount = Math.min(debtor.net, creditor.net);
    
    debts.push({
      fromId: debtor.id,
      fromDisplayName: debtor.name,
      fromSplitxId: debtor.code,
      toId: creditor.id,
      toDisplayName: creditor.name,
      toSplitxId: creditor.code,
      amount: Math.round(settleAmount * 100) / 100,
    });

    debtor.net -= settleAmount;
    creditor.net -= settleAmount;

    if (debtor.net < 0.009) {
      dIdx++;
    }
    if (creditor.net < 0.009) {
      cIdx++;
    }
  }

  return debts;
}

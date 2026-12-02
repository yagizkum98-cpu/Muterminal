import { testerEmail } from './features';

export function mayViewSubscriptionRequests(session?: { role: string; email: string; canSwitchPanels?: boolean }) {
  const owner = (process.env.MUTERMINAL_ADMIN_EMAIL ?? 'admin@muterminal.com').trim().toLowerCase();
  return session?.role === 'admin' && session.canSwitchPanels === true && session.email === owner && owner !== testerEmail;
}

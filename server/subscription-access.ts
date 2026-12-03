import { testerEmail } from './features';

type Session = { role: string; email: string; canSwitchPanels?: boolean };

const ownerEmail = () => (process.env.MUTERMINAL_ADMIN_EMAIL ?? 'admin@muterminal.com').trim().toLowerCase();

/** Panel switching (admin / manager / staff / warehouse links) belongs to the platform super admins only. */
export function isPlatformAdmin(session?: Session) {
  return session?.canSwitchPanels === true && [testerEmail, ownerEmail()].includes(session.email);
}

/** The tester account works as the super admin; the platform owner admin keeps the same rights. */
export function isSuperAdmin(session?: Session) {
  return session?.role === 'admin' && session.canSwitchPanels === true && [testerEmail, ownerEmail()].includes(session.email);
}

export function mayViewSubscriptionRequests(session?: Session) {
  return isSuperAdmin(session);
}

export function mayManagePaidSubscriptions(session?: Session) {
  return isSuperAdmin(session);
}

import { testerEmail } from './features';

type Session = { role: string; email: string; canSwitchPanels?: boolean };

/** Panel switching (admin / manager / staff / warehouse links) belongs to the super admin only. */
export function isPlatformAdmin(session?: Session) {
  return session?.canSwitchPanels === true && session.email === testerEmail;
}

/** For now the tester account is the only super admin; it signs in on its own page (/super-admin). */
export function isSuperAdmin(session?: Session) {
  return session?.role === 'admin' && isPlatformAdmin(session);
}

export function mayViewSubscriptionRequests(session?: Session) {
  return isSuperAdmin(session);
}

export function mayManagePaidSubscriptions(session?: Session) {
  return isSuperAdmin(session);
}

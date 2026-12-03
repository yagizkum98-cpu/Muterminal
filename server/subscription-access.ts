import { superAdminEmails } from './features';

type Session = { role: string; email: string; canSwitchPanels?: boolean };

/** Panel switching (admin / manager / staff / warehouse links) belongs to the super admin only. */
export function isPlatformAdmin(session?: Session) {
  return session?.canSwitchPanels === true && superAdminEmails.includes(session.email);
}

/** The super admins (tester and superadmin@muterminal.com) sign in on their own page (/super-admin). */
export function isSuperAdmin(session?: Session) {
  return session?.role === 'admin' && isPlatformAdmin(session);
}

export function mayViewSubscriptionRequests(session?: Session) {
  return isSuperAdmin(session);
}

export function mayManagePaidSubscriptions(session?: Session) {
  return isSuperAdmin(session);
}

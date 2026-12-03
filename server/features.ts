export const testerEmail = 'tester@muterminal.com';
/** Platform super admin account; its password comes only from MUTERMINAL_SUPERADMIN_PASSWORD. */
export const superAdminEmail = 'superadmin@muterminal.com';
/** Accounts that sign in on /super-admin and control every panel. */
export const superAdminEmails: readonly string[] = [testerEmail, superAdminEmail];

export function crossDockEnabled() {
  return process.env.MUTERMINAL_CROSS_DOCK_ENABLED === 'true';
}

export function scanEnabled(session?: { email: string; canSwitchPanels?: boolean }) {
  return process.env.MUTERMINAL_SCAN_ENABLED === 'true'
    || (session?.canSwitchPanels === true && session.email === testerEmail);
}

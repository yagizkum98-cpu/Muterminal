import { useEffect, useRef, useState } from 'react';
import { useTranslate } from './LanguagePicker';

const planIds: Record<string, string> = { MuStart: 'start', MuCore: 'core', MuPro: 'pro', MuBusiness: 'business' };

export function upgradeHref(plan: string) {
  const id = planIds[plan];
  return id ? `/pricing?plan=${id}&period=monthly&stores=1#paketler` : '/pricing#ek-moduller';
}

/**
 * Any element with data-locked-feature (and optionally data-locked-plan) opens this dialog,
 * including the locked module buttons that public/app.js renders.
 */
export default function UpgradeDialog({ canUpgrade }: { canUpgrade: boolean }) {
  const t = useTranslate();
  const dialog = useRef<HTMLDialogElement>(null);
  const [locked, setLocked] = useState({ feature: '', plan: '' });

  useEffect(() => {
    function open(event: MouseEvent) {
      const trigger = (event.target as Element | null)?.closest<HTMLElement>('[data-locked-feature]');
      if (!trigger) return;
      event.preventDefault();
      setLocked({ feature: trigger.dataset.lockedFeature ?? '', plan: trigger.dataset.lockedPlan ?? '' });
      dialog.current?.showModal();
    }
    document.addEventListener('click', open);
    return () => document.removeEventListener('click', open);
  }, []);

  return <dialog ref={dialog} className="upgrade-dialog" aria-labelledby="upgrade-title" aria-describedby="upgrade-text">
    <span className="upgrade-lock" aria-hidden="true" />
    <h2 id="upgrade-title">{t('Bu özellik paketinizde yok')}</h2>
    <p id="upgrade-text">{locked.plan
      ? t('{feature} özelliğinden faydalanmak için paketinizi {plan} veya üzeri bir pakete yükseltmeniz gerekir.', { feature: locked.feature, plan: locked.plan })
      : t('{feature} özelliğinden faydalanmak için paketinizi yükseltmeniz gerekir.', { feature: locked.feature })}</p>
    {!canUpgrade && <p className="upgrade-note">{t('Paket yükseltmesi için mağaza yöneticinize başvurun.')}</p>}
    <div className="upgrade-actions">
      {canUpgrade && <a className="upgrade-primary" href={upgradeHref(locked.plan)}>{t('Paketi yükselt')}</a>}
      <button type="button" className="secondary" onClick={() => dialog.current?.close()}>{t('Kapat')}</button>
    </div>
  </dialog>;
}

/** An inline locked state for a feature that is not part of the current package. */
export function LockedFeature({ feature, plan }: { feature: string; plan: string }) {
  const t = useTranslate();
  return <p className="locked-feature">
    <span className="upgrade-lock" aria-hidden="true" />
    <span>{t('{feature} {plan} ve üzeri paketlerde kullanılabilir.', { feature, plan })}</span>{' '}
    <button type="button" className="secondary" data-locked-feature={feature} data-locked-plan={plan}>{t('Paketi yükselt')}</button>
  </p>;
}

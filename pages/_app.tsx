import type { AppProps } from 'next/app';
import { LanguageProvider } from '../components/LanguagePicker';
import MuAssistant from '../components/MuAssistant';
import type { Language } from '../lib/language';

/** MU appears on the public pages and in the panels; scanning and mobile screens keep their full height. */
const publicPages = ['/', '/pricing', '/register', '/kvkk', '/academy/[[...section]]', '/academy/verify/[[...number]]'];
const panelPages = ['/[panel]', '/firma', '/magaza-operasyonlari'];

export default function App({ Component, pageProps, router }: AppProps<{ language?: Language }>) {
  // The academy has its own page for talking to MU.
  const hidden = router.asPath.startsWith('/academy/ai');
  const panel = panelPages.includes(router.pathname);
  return <LanguageProvider initialLanguage={pageProps.language ?? 'tr'}>
    <Component {...pageProps} />
    {!hidden && (panel || publicPages.includes(router.pathname)) && <MuAssistant panel={panel} />}
  </LanguageProvider>;
}

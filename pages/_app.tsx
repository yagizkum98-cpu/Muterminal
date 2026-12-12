import type { AppProps } from 'next/app';
import { LanguageProvider } from '../components/LanguagePicker';
import MuAssistant from '../components/MuAssistant';
import type { Language } from '../lib/language';

/** MU appears on the public pages and in the panels; scanning and mobile screens keep their full height. */
const publicPages = ['/', '/pricing', '/register', '/kvkk', '/academy/[[...section]]'];
const panelPages = ['/[panel]', '/firma', '/magaza-operasyonlari'];

export default function App({ Component, pageProps, router }: AppProps<{ language?: Language }>) {
  const panel = panelPages.includes(router.pathname);
  return <LanguageProvider initialLanguage={pageProps.language ?? 'tr'}>
    <Component {...pageProps} />
    {(panel || publicPages.includes(router.pathname)) && <MuAssistant panel={panel} />}
  </LanguageProvider>;
}

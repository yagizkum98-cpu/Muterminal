import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { useEffect } from 'react';
import { AcademyShell, CertificateCard, VerifyForm, type AcademyProps } from '../../../components/Academy';
import { useLanguage, useTranslate } from '../../../components/LanguagePicker';
import styles from '../../../components/Academy.module.css';
import { languageFromCookie, type Language } from '../../../lib/language';
import { academySession, academyUser, verifyCertificate } from '../../../server/academy';

type Props = { number: string; result: Awaited<ReturnType<typeof verifyCertificate>> | null; user: AcademyProps['user']; language: Language };

export const getServerSideProps: GetServerSideProps<Props> = async ({ req, res, params }) => {
  res.setHeader('Cache-Control', 'no-store');
  const [typed = '', ...rest] = Array.isArray(params?.number) ? params.number : [];
  if (rest.length) return { notFound: true };
  const number = typed.slice(0, 40);
  const session = await academySession(req);
  const language = languageFromCookie(req.headers.cookie);
  const result = number ? await verifyCertificate(req, number, language) : null;
  if (result?.state === 'limit') res.statusCode = 429;
  return { props: { number, result, user: session ? academyUser(session) : null, language } };
};

const messages = {
  unknown: 'Bu numarayla kayıtlı bir sertifika bulunamadı. Numarayı kontrol edin.',
  revoked: 'Bu sertifika iptal edilmiştir ve geçerli değildir.',
  limit: 'Çok fazla sorgu yapıldı. Birkaç dakika sonra tekrar deneyin.',
};

export default function Verify({ number, result, user, language: served }: Props) {
  const t = useTranslate();
  const language = useLanguage();
  const router = useRouter();
  useEffect(() => { if (language !== served) void router.replace(router.asPath, undefined, { scroll: false }); }, [language, served]);
  return <AcademyShell title={t('Sertifika doğrula')} active="verify" user={user}>
    <Head><meta name="robots" content="noindex" /></Head>
    <h1>{t('Sertifika doğrula')}</h1>
    <p className={styles.lead}>{t('Belgedeki QR kodu okutun veya belge numarasını yazın.')}</p>
    <VerifyForm key={number} number={number} />
    {result?.state === 'valid' && result.certificate ? <><p className={styles.valid} role="status">✓ {t('Bu sertifika geçerlidir.')}</p><CertificateCard certificate={result.certificate} /></>
      : result && result.state !== 'valid' && <p className={styles.notice} role="alert">{t(messages[result.state])}</p>}
  </AcademyShell>;
}

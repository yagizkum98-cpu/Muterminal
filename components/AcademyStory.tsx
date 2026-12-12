import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { videoSource, type Frame, type SceneName } from '../lib/academy';
import { useLanguage, useTranslate } from './LanguagePicker';
import styles from './AcademyStory.module.css';

type Motion = 'pop' | 'rise' | 'left' | 'drop' | 'growX' | 'growY' | 'fly' | 'drive' | 'scan' | 'stamp' | 'draw' | 'flash';

/** One moving part. Its resting position is the finished picture, so a still frame is always complete. */
function Move({ by, at = 0, children }: { by: Motion; at?: number; children: ReactNode }) {
  return <g className={`${styles.move} ${styles[by]}`} style={{ animationDelay: `${at}s` }}>{children}</g>;
}

function Text({ x, y, children, size = 13, fill = '#15382d', anchor = 'middle' }: {
  x: number; y: number; children: ReactNode; size?: number; fill?: string; anchor?: 'start' | 'middle';
}) {
  const t = useTranslate();
  return <text x={x} y={y} fontSize={size} fontWeight="700" fill={fill} textAnchor={anchor}>{typeof children === 'string' ? t(children) : children}</text>;
}

function Person({ x, y, color, label }: { x: number; y: number; color: string; label: string }) {
  return <g><circle cx={x} cy={y} r="17" fill="#f2c9a0" /><path d={`M${x - 17} ${y - 3}a17 17 0 0 1 34 0z`} fill="#15382d" />
    <path d={`M${x - 29} ${y + 58}v-14a22 22 0 0 1 22-22h14a22 22 0 0 1 22 22v14z`} fill={color} /><Text x={x} y={y + 78}>{label}</Text></g>;
}

function Carton({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}><path d="M10 30 26 4h48l16 26z" fill="#b9dcf2" /><rect x="10" y="30" width="80" height="100" rx="3" fill="#fff" stroke="#8fbcd8" strokeWidth="2" />
    <rect x="10" y="46" width="80" height="26" fill="#2f8fc4" /><Text x={50} y={65} size={16} fill="#fff">SÜT</Text>
    {[22, 28, 31, 38, 42, 49, 53, 60, 64, 71, 75].map((bar, index) => <rect key={bar} x={bar} y="86" width={index % 3 ? 2 : 4} height="30" fill="#15382d" />)}</g>;
}

function Device({ x, y, children }: { x: number; y: number; children?: ReactNode }) {
  return <g transform={`translate(${x} ${y})`}><rect width="118" height="206" rx="16" fill="#15382d" /><rect x="8" y="16" width="102" height="170" rx="6" fill="#f6fbf8" />
    <rect x="8" y="16" width="102" height="24" rx="6" fill="#17905c" /><Text x={59} y={33} size={12} fill="#fff">MuTerminal</Text><circle cx="59" cy="196" r="5" fill="#3d6253" />{children}</g>;
}

function Sheet({ x, y, title, rows, at = .3 }: { x: number; y: number; title: string; rows: [string, string][]; at?: number }) {
  return <g transform={`translate(${x} ${y})`}><rect width="220" height={50 + rows.length * 38} rx="12" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><Text x={18} y={30} size={15} anchor="start">{title}</Text>
    {rows.map(([name, value], index) => <g key={name}><rect x="18" y={44 + index * 38} width="184" height="30" rx="6" fill="#eef6f1" />
      <Text x={28} y={64 + index * 38} size={12} fill="#486558" anchor="start">{name}</Text>
      <Move by="left" at={at + index * .55}><Text x={104} y={64 + index * 38} size={13} anchor="start">{value}</Text></Move></g>)}</g>;
}

function Chip({ x, y, width, color, children }: { x: number; y: number; width: number; color: string; children: string }) {
  return <g><rect x={x} y={y} width={width} height="32" rx="16" fill={color} /><Text x={x + width / 2} y={y + 21} fill="#fff">{children}</Text></g>;
}

const scenes: Record<SceneName, () => ReactNode> = {
  store: () => <>
    <rect x="160" y="30" width="160" height="72" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><path d="M150 30h180l10 26H140z" fill="#17905c" /><Text x={240} y={49} fill="#fff">MARKET</Text><rect x="224" y="66" width="32" height="36" fill="#b9dcf2" />
    {([[90, '#124c39', 'Firma admini', 0], [240, '#17905c', 'Yönetici', .7], [390, '#e0a233', 'Personel', 1.4]] as const).map(([x, color, label, at]) =>
      <Move key={label} by="rise" at={at}><Person x={x} y={150} color={color} label={label} /></Move>)}
    {[130, 280].map((x, index) => <Move key={x} by="pop" at={.5 + index * .7}><path d={`M${x} 180h66m-12-9 13 9-13 9`} fill="none" stroke="#17905c" strokeWidth="4" strokeLinecap="round" /></Move>)}
  </>,
  scan: () => <>
    <Carton x={60} y={48} scale={1.35} />
    <path d="M300 130 140 160v46z" fill="#e2553d22" /><Move by="scan"><rect x="80" y="180" width="96" height="3" fill="#e2553d" /></Move>
    <Device x={300} y={30}><Move by="pop" at={1.2}><circle cx="59" cy="84" r="24" fill="#d9f4df" /><path d="m48 84 8 9 15-18" fill="none" stroke="#17905c" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></Move>
      <Move by="rise" at={1.6}><Text x={59} y={132}>Ürün bulundu</Text><Text x={59} y={152} size={12} fill="#486558">Süt 1 L</Text></Move></Device>
  </>,
  product: () => <><Move by="left"><Carton x={50} y={56} scale={1.2} /></Move>
    <Sheet x={215} y={36} title="Ürün kartı" rows={[['Ürün', 'Süt 1 L'], ['Barkod', '869…013'], ['Lot', 'MU-001'], ['Miktar', '6 adet']]} /></>,
  form: () => <><Sheet x={60} y={26} title="Yeni kayıt" rows={[['Lot', 'MU-001'], ['Miktar', '6 adet'], ['Gerekçe', 'SKT yakın']]} />
    <Move by="pop" at={2.2}><rect x="78" y="204" width="184" height="36" rx="9" fill="#17905c" /><Text x={170} y={227} size={14} fill="#fff">Kaydet</Text></Move>
    <Move by="rise" at={.1}><Person x={370} y={100} color="#e0a233" label="Personel" /></Move></>,
  calendar: () => <>
    <rect x="50" y="34" width="230" height="200" rx="12" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><path d="M50 72V46a12 12 0 0 1 12-12h206a12 12 0 0 1 12 12v26z" fill="#17905c" /><Text x={165} y={59} size={15} fill="#fff">Son kullanma tarihi</Text>
    {Array.from({ length: 20 }, (_, index) => { const x = 78 + index % 5 * 43; const y = 98 + Math.floor(index / 5) * 36;
      return <g key={index}>{index < 10 && <Move by="pop" at={.15 * index}><circle cx={x} cy={y} r="14" fill="#e3ece7" /></Move>}<Text x={x} y={y + 5} fill={index < 10 ? '#8ba296' : '#15382d'}>{index + 1}</Text></g>; })}
    <Move by="stamp" at={1.7}><circle cx="121" cy="170" r="17" fill="none" stroke="#e2553d" strokeWidth="4" /></Move>
    <Move by="left" at={.2}><Carton x={322} y={44} /></Move><Move by="pop" at={2.2}><Chip x={304} y={196} width={136} color="#c8503a">SKT’ye 2 gün</Chip></Move></>,
  lock: () => <><Carton x={170} y={42} scale={1.35} />
    <Move by="drop" at={.5}><path d="M212 128v-22a26 26 0 0 1 52 0v22" fill="none" stroke="#15382d" strokeWidth="9" /><rect x="198" y="126" width="80" height="62" rx="10" fill="#e0a233" /><circle cx="238" cy="152" r="8" fill="#15382d" /><rect x="235" y="152" width="6" height="20" rx="3" fill="#15382d" /></Move>
    <Move by="pop" at={1.3}><Chip x={330} y={110} width={126} color="#c8503a">Satışa kapalı</Chip></Move><Move by="pop" at={1.8}><Chip x={24} y={110} width={126} color="#124c39">Ayrı alanda</Chip></Move></>,
  send: () => <><Person x={80} y={100} color="#e0a233" label="Personel" /><Person x={400} y={100} color="#17905c" label="Yönetici" />
    <path d="M124 120q116-90 232 0" fill="none" stroke="#9ccfb3" strokeWidth="3" strokeDasharray="7 8" />
    <Move by="fly"><g transform="translate(316 78)"><rect width="44" height="54" rx="5" fill="#fff" stroke="#17905c" strokeWidth="3" /><path d="M10 16h24M10 27h24M10 38h15" stroke="#17905c" strokeWidth="3" /></g></Move>
    <Move by="pop" at={1.9}><Chip x={180} y={196} width={120} color="#17905c">Talep iletildi</Chip></Move></>,
  approve: () => <><rect x="130" y="24" width="220" height="156" rx="12" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><Text x={150} y={54} size={15} anchor="start">Karar talebi</Text><path d="M150 76h170M150 98h170M150 120h110" stroke="#dbe8e1" strokeWidth="8" strokeLinecap="round" />
    <Move by="stamp" at={1.2}><g transform="rotate(-9 260 138)"><rect x="196" y="118" width="134" height="40" rx="7" fill="#fff" stroke="#17905c" strokeWidth="4" /><Text x={263} y={144} size={17} fill="#17905c">ONAYLANDI</Text></g></Move>
    {([[58, '#17905c', 'Onayla'], [182, '#c8503a', 'Reddet'], [306, '#b87a14', 'Ek kontrol']] as const).map(([x, color, label], index) => <Move key={label} by="rise" at={.15 * index}><Chip x={x} y={204} width={116} color={color}>{label}</Chip></Move>)}</>,
  info: () => <><rect x="70" y="36" width="190" height="196" rx="12" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><path d="M92 72h140M92 98h140M92 124h86" stroke="#dbe8e1" strokeWidth="9" strokeLinecap="round" />
    <Move by="pop" at={.4}><rect x="92" y="152" width="146" height="56" rx="8" fill="#fdf0cf" stroke="#e0a233" strokeWidth="2" strokeDasharray="6 5" /><Text x={165} y={185} fill="#704a08">Eksik bilgi</Text></Move>
    <Move by="pop" at={1.1}><path d="M300 52h130a14 14 0 0 1 14 14v62a14 14 0 0 1-14 14h-82l-28 26v-26h-20a14 14 0 0 1-14-14V66a14 14 0 0 1 14-14z" fill="#17905c" /><Text x={365} y={112} size={48} fill="#fff">?</Text></Move>
    <Move by="rise" at={1.8}><Chip x={304} y={190} width={130} color="#b87a14">Kontrol et</Chip></Move></>,
  truck: () => <><rect x="20" y="92" width="92" height="100" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><path d="M14 92h104v-20H14z" fill="#17905c" /><Text x={66} y={87} size={12} fill="#fff">MAĞAZA</Text><path d="M368 108 418 72l50 36v84H368z" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><rect x="392" y="134" width="52" height="58" fill="#124c39" /><Text x={418} y={124} size={12}>DEPO</Text>
    <path d="M10 222h460" stroke="#9db5a9" strokeWidth="4" strokeDasharray="18 12" />
    <Move by="drive"><rect x="212" y="122" width="96" height="66" rx="5" fill="#e0a233" /><Text x={260} y={161} size={15} fill="#15382d">İADE</Text><path d="M308 142h30l20 24v22h-50z" fill="#124c39" /><path d="M318 149h16l12 15h-28z" fill="#b9dcf2" />{[240, 332].map(x => <g key={x}><circle cx={x} cy="192" r="14" fill="#15382d" /><circle cx={x} cy="192" r="6" fill="#e3ece7" /></g>)}</Move></>,
  count: () => <>{([[40, 'Sistem', 20], [260, 'Sayılan', 18]] as const).map(([x, label, amount], side) => <g key={label}><rect x={x} y="24" width="180" height="172" rx="12" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><Text x={x + 78} y={50} size={15}>{label}</Text><Text x={x + 128} y={50} size={15}>{String(amount)}</Text>
    {Array.from({ length: 20 }, (_, index) => { const bx = x + 18 + index % 5 * 30; const by = 64 + Math.floor(index / 5) * 31;
      return index < amount ? <Move key={index} by="pop" at={side * 1 + index * .05}><rect x={bx} y={by} width="24" height="24" rx="4" fill={side ? '#17905c' : '#8fbcd8'} /></Move>
        : <rect key={index} x={bx} y={by} width="24" height="24" rx="4" fill="none" stroke="#c8503a" strokeWidth="2" strokeDasharray="4 3" />; })}</g>)}
    <Move by="stamp" at={2.3}><Chip x={180} y={212} width={120} color="#c8503a">2 adet eksik</Chip></Move></>,
  route: () => <><rect x="24" y="96" width="96" height="76" rx="10" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><Text x={72} y={139} size={15}>GİRİŞ</Text>
    <path d="M120 134h110q30 0 30-30V82q0-24 30-24h50" fill="none" stroke="#dbe8e1" strokeWidth="10" /><path d="M120 134h110q30 0 30 30v22q0 24 30 24h50" fill="none" stroke="#dbe8e1" strokeWidth="10" />
    <Move by="draw" at={.3}><path d="M120 134h110q30 0 30-30V82q0-24 30-24h50" fill="none" stroke="#17905c" strokeWidth="6" pathLength="1" /></Move>
    {([[26, 'Mağaza A', true], [178, 'Mağaza B', false]] as const).map(([y, label, active]) => <g key={label}><rect x="344" y={y} width="112" height="64" rx="10" fill={active ? '#d9f4df' : '#fff'} stroke={active ? '#17905c' : '#c9ded2'} strokeWidth="2" /><Text x={400} y={y + 37} size={14}>{label}</Text></g>)}
    <Move by="pop" at={1.9}><circle cx="446" cy="30" r="16" fill="#17905c" /><path d="m438 30 6 7 11-13" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></Move><Move by="rise" at={.1}><rect x="52" y="54" width="40" height="36" rx="4" fill="#e0a233" /><path d="M72 54v36" stroke="#b87a14" strokeWidth="4" /></Move></>,
  log: () => <><path d="M92 40v194" stroke="#c9ded2" strokeWidth="4" />{([['09:12', 'Kontrol kaydı oluşturuldu', '#8fbcd8'], ['09:15', 'Yöneticiye gönderildi', '#e0a233'], ['09:40', 'Gerekçesiyle onaylandı', '#17905c'], ['10:05', 'Sonuç geçmişe eklendi', '#124c39']] as const).map(([time, label, color], index) =>
    <Move key={time} by="left" at={index * .6}><circle cx="92" cy={52 + index * 56} r="12" fill={color} /><rect x="122" y={32 + index * 56} width="320" height="42" rx="9" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><Text x={138} y={58 + index * 56} fill="#486558" anchor="start">{time}</Text><Text x={190} y={58 + index * 56} size={14} anchor="start">{label}</Text></Move>)}</>,
  chart: () => <><rect x="40" y="26" width="400" height="214" rx="12" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><path d="M70 200h340" stroke="#9db5a9" strokeWidth="3" />
    {([['Kontrol', 138, '#17905c'], ['Karar', 104, '#8fbcd8'], ['Bekleyen', 46, '#e0a233'], ['SKT riski', 34, '#c8503a']] as const).map(([label, height, color], index) => <g key={label}>
      <Move by="growY" at={index * .35}><rect x={88 + index * 82} y={199 - height} width="50" height={height} rx="5" fill={color} /></Move><Text x={113 + index * 82} y={221} size={12}>{label}</Text></g>)}</>,
  shield: () => <><path d="M240 24 330 56v66c0 56-38 96-90 118-52-22-90-62-90-118V56z" fill="#17905c" /><path d="M240 42 314 68v54c0 46-30 79-74 99z" fill="#124c39" opacity=".35" />
    <Move by="draw" at={.4}><path d="m200 128 30 32 54-64" fill="none" stroke="#fff" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" pathLength="1" /></Move>
    <Move by="left" at={1.2}><rect x="22" y="104" width="112" height="46" rx="10" fill="#fff" stroke="#c9ded2" strokeWidth="2" /><Text x={78} y={135} size={20}>••••••</Text></Move><Move by="pop" at={1.6}><Chip x={346} y={110} width={116} color="#124c39">Yalnızca sen</Chip></Move></>,
  camera: () => <><Carton x={70} y={48} scale={1.3} /><path d="M54 74V42h34M214 42h34v32M54 200v32h34M214 232h34v-32" fill="none" stroke="#17905c" strokeWidth="5" />
    <Device x={310} y={30}><Carton x={30} y={58} scale={.6} /><Move by="pop" at={1.2}><circle cx="59" cy="164" r="14" fill="#17905c" /><path d="m52 164 5 6 10-12" fill="none" stroke="#fff" strokeWidth="3" /></Move></Device>
    <Move by="flash" at={.5}><rect width="480" height="270" fill="#fff" opacity="0" /></Move></>,
  logout: () => <><Device x={90} y={30}><Move by="pop" at={.3}><rect x="18" y="92" width="82" height="32" rx="8" fill="#c8503a" /><Text x={59} y={112} size={10} fill="#fff">Oturumu kapat</Text></Move></Device>
    <Move by="left" at={1}><path d="M236 134h70m-18-16 19 16-19 16" fill="none" stroke="#17905c" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /></Move>
    <Move by="drop" at={1.4}><path d="M352 126v-24a28 28 0 0 1 56 0v24" fill="none" stroke="#15382d" strokeWidth="10" /><rect x="334" y="124" width="92" height="72" rx="11" fill="#17905c" /><path d="m362 160 13 14 24-28" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" /></Move></>,
};

/** One caption at a time, so the picture, the text and the voice stay together. */
const sentences = (text: string) => text.replace(/([.!?:]["”’)]?)\s+(?=["“(]?[A-ZÇĞİÖŞÜ0-9])/g, '$1\n').split('\n');
const readingTime = (text: string) => Math.max(2600, 1300 + text.length * 58);
const voiceKey = 'muacademy-voice';

/** The device's own voice for the page language, if it has one. */
function useVoice(language: 'tr' | 'en') {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const read = () => setVoices(speechSynthesis.getVoices());
    read();
    speechSynthesis.addEventListener('voiceschanged', read);
    return () => speechSynthesis.removeEventListener('voiceschanged', read);
  }, []);
  return voices.find(voice => voice.lang.toLowerCase().startsWith(language)) ?? null;
}

/**
 * A narrated, animated film of a course or lesson: pictures, captions and the device's own voice.
 * `autoPlay` starts it silently, because browsers only allow sound after a click; with reduced motion it waits, still and complete.
 */
export default function AcademyStory({ frames, label, autoPlay = false }: { frames: Frame[]; label: string; autoPlay?: boolean }) {
  const t = useTranslate();
  const language = useLanguage();
  const voice = useVoice(language);
  const lines = useMemo(() => frames.flatMap((frame, clip) => sentences(frame.text).map(text => ({ clip, text }))), [frames]);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState(false);
  // Restarts the pictures when the same clip is played again.
  const [run, setRun] = useState(0);
  const [wide, setWide] = useState(false);
  const box = useRef<HTMLElement>(null);
  const line = lines[Math.min(at, lines.length - 1)];
  const frame = frames[line.clip];
  const last = at >= lines.length - 1;

  // iPhones have no full screen for a page element.
  useEffect(() => setWide(document.fullscreenEnabled === true), []);
  useEffect(() => { if (autoPlay) setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches); }, [autoPlay]);
  useEffect(() => {
    if (!playing) return;
    let over = false;
    const next = () => {
      if (over) return;
      over = true;
      if (last) setPlaying(false); else setAt(at + 1);
    };
    const speaking = sound && voice !== null;
    let spoken: SpeechSynthesisUtterance | null = null;
    if (speaking) {
      spoken = new SpeechSynthesisUtterance(line.text);
      spoken.voice = voice;
      spoken.lang = voice.lang;
      spoken.onend = next;
      speechSynthesis.cancel();
      speechSynthesis.speak(spoken);
    }
    // Some browsers never report the end of a sentence, so a timer always continues the film.
    const timer = setTimeout(next, readingTime(line.text) * (speaking ? 2 : 1));
    return () => {
      over = true;
      clearTimeout(timer);
      if (spoken) { spoken.onend = null; speechSynthesis.cancel(); }
    };
  }, [playing, at, last, line.text, sound, voice, run]);

  function play() {
    if (playing) return setPlaying(false);
    if (last) setAt(0);
    let wanted = true;
    try { wanted = localStorage.getItem(voiceKey) !== 'off'; } catch { /* Storage is blocked. */ }
    setSound(wanted);
    setRun(run + 1);
    setPlaying(true);
  }
  function toggleSound() {
    setSound(!sound);
    try { localStorage.setItem(voiceKey, sound ? 'off' : 'on'); } catch { /* Storage is blocked. */ }
  }
  function show(clip: number) {
    setAt(lines.findIndex(item => item.clip === clip));
    setRun(run + 1);
  }

  return <section ref={box} className={styles.story} aria-label={label}>
    <div className={styles.stage} data-playing={playing || undefined} aria-hidden="true">
      <svg key={`${line.clip}-${run}`} viewBox="0 0 480 270">{scenes[frame.scene]()}</svg>
      <span className={styles.timer} style={{ width: `${(at + 1) / lines.length * 100}%` }} />
    </div>
    <div className={styles.caption}>
      <p className={styles.count}>{label} · {line.clip + 1} / {frames.length}</p>
      <div aria-live={playing ? 'off' : 'polite'}><h2>{frame.title}</h2><p>{playing || frame.text.length > 220 ? line.text : frame.text}</p></div>
      <div className={styles.controls}>
        <button type="button" className={styles.play} onClick={play}>{playing ? `❚❚ ${t('Duraklat')}` : `▶ ${t(last && at > 0 ? 'Baştan oynat' : 'Oynat')}`}</button>
        {voice && <button type="button" aria-pressed={sound} aria-label={t('Sesli anlatım')} title={t('Sesli anlatım')} onClick={toggleSound}>{sound ? '🔊' : '🔇'}</button>}
        {wide && <button type="button" aria-label={t('Tam ekran')} title={t('Tam ekran')} onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen())}>⛶</button>}
        {frames.map((item, number) => <button key={number} type="button" aria-current={number === line.clip ? 'step' : undefined}
          aria-label={`${number + 1}. ${item.title}`} onClick={() => show(number)}>{number + 1}</button>)}
      </div>
    </div>
  </section>;
}

/** A video added by link. Nothing is loaded from the video site before the click. */
export function LinkedVideo({ link, title }: { link: string; title: string }) {
  const t = useTranslate();
  const [open, setOpen] = useState(false);
  const source = videoSource(link);
  if (!source) return null;
  return <div className={styles.video}>{!open ? <button type="button" onClick={() => setOpen(true)}><span aria-hidden="true">▶</span>{t('Videoyu izle')}: {title}</button>
    : source.kind === 'file' ? <video src={source.src} controls autoPlay playsInline />
      : <iframe src={source.src} title={title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}</div>;
}

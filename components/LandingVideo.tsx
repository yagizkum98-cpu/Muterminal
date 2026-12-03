import { useEffect, useRef, useState } from 'react';
import { useTranslate } from './LanguagePicker';

const poster = '/muterminal-video-poster.webp';
const source = '/muterminal-video-anlatim.mp4';

export default function LandingVideo() {
  const t = useTranslate();
  const player = useRef<HTMLVideoElement>(null);
  const [showCover, setShowCover] = useState(false);

  useEffect(() => {
    setShowCover(true);
  }, []);

  function playVideo() {
    const video = player.current;
    if (!video) return;
    setShowCover(false);
    void video.play().catch(() => {
      // Native controls remain available for a second play attempt.
    });
    requestAnimationFrame(() => video.focus({ preventScroll: true }));
  }

  // Shown beside the hero text: one simple video area instead of a separate video section.
  return <figure className="hero-video" id="video-anlatim" aria-labelledby="video-title">
      <div className="video-frame">
        <div className="video-player">
          <video ref={player} className="intro-video" controls playsInline preload="none" inert={showCover}
            poster={poster} aria-labelledby="video-title">
            <source src={source} type="video/mp4" />
            <a href={source}>{t("Video dosyasını aç")}</a>
          </video>
          {showCover && <button className="video-cover" type="button" onClick={playVideo} aria-label={t("Videoyu izle")}>
            <img src={poster} alt="" width="960" height="540" />
            <span className="video-play-icon" aria-hidden="true" />
          </button>}
        </div>
      </div>
      <figcaption className="video-heading">
        <span id="video-title">{t("MuTerminal'i 32 saniyede izleyin")}</span>
        <time className="video-duration" dateTime="PT32S" aria-label={t("32 saniye")}>0:32</time>
      </figcaption>
  </figure>;
}

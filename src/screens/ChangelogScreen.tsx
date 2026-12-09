import { tr } from '../i18n';
import { useEffect } from 'react';
import { Badge } from '../components/Chip';
import { Screen, TopBar } from '../components/Screen';
import { CHANGELOG, releaseDate } from '../changelog';
import { useStore } from '../store';
import { APP_VERSION } from '../version';

/** Настройки → Что нового: история релизов. Открытие экрана снимает пометку «новое». */
export function ChangelogScreen() {
  const patchSettings = useStore((s) => s.patchSettings);
  useEffect(() => {
    patchSettings({ seenVersion: APP_VERSION });
  }, [patchSettings]);

  return (
    <Screen>
      <TopBar title={tr("Что нового")} />
      {CHANGELOG.map((r) => (
        <div key={r.version} className="card release">
          <div className="release__head">
            <b>{r.title}</b>
            {r.version === APP_VERSION && <Badge tone="accent">{tr("сейчас")}</Badge>}
          </div>
          <div className="muted small">
            {tr("Версия ")}{r.version} · {releaseDate(r.date)}
          </div>
          <ul className="release__items">
            {r.items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
          {r.images?.map((img) => (
            <figure key={img.src} className="release__figure">
              <img src={img.src} alt={img.caption ?? r.title} loading="lazy" />
              {img.caption && <figcaption className="muted small">{img.caption}</figcaption>}
            </figure>
          ))}
        </div>
      ))}
    </Screen>
  );
}

import { useEffect } from 'react';
import { AchievementIconSvg } from '../components/AchievementBadges';
import { Screen, TopBar } from '../components/Screen';
import { ACHIEVEMENTS, type AchievementDef } from '../domain/achievements';
import { tr } from '../i18n';

// Справка «Ачивки» (Настройки → Справка → Ачивки; «Все ачивки» у значка в итогах): все ачивки из ACHIEVEMENTS —
// значок, название, за что и точное условие. Тексты не дублируются: всё из описаний ачивок.

const defs = ACHIEVEMENTS as readonly AchievementDef[];
const isSoft = (a: AchievementDef) => a.tone === 'soft';
const isSeries = (a: AchievementDef) => a.scope === 'series';

const GROUPS: { title: string; note?: string; items: AchievementDef[] }[] = [
  { title: 'За партию', items: defs.filter((a) => !isSoft(a) && !isSeries(a)) },
  { title: 'За серию', note: 'Показываются и в итогах той партии, которой пара их добилась.', items: defs.filter((a) => isSeries(a)) },
  { title: 'Мягкие', note: 'Серые, без злорадства: просто напоминание, что сдача не задалась.', items: defs.filter((a) => isSoft(a)) },
];

export function AchievementsHelpScreen({ focus }: { focus?: string }) {
  useEffect(() => {
    if (!focus) return;
    // После кадра: App при смене экрана прокручивает страницу в начало (его эффект идёт после нашего).
    const frame = requestAnimationFrame(() => document.getElementById(`ach-${focus}`)?.scrollIntoView?.({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  return (
    <Screen>
      <TopBar title={tr('Ачивки')} />
      <div className="muted small">
        {tr('Значки в итогах партии: паре — за то, как прошла партия. Считаются по записанным сдачам, правка сдачи их пересчитывает.')}
      </div>
      {GROUPS.filter((g) => g.items.length > 0).map((g) => (
        <section key={g.title} className="ach-help" aria-label={tr(g.title)}>
          <div className="label">{tr(g.title)}</div>
          {g.note && <div className="muted small">{tr(g.note)}</div>}
          <ul className="card ach-help__list">
            {g.items.map((a) => (
              <li
                key={a.id}
                id={`ach-${a.id}`}
                className={[isSoft(a) ? 'ach-help__item ach-help__item--soft' : 'ach-help__item', a.id === focus ? 'ach-help__item--focus' : '']
                  .filter(Boolean)
                  .join(' ')}
                data-achievement={a.id}
              >
                <span className="ach-help__icon">
                  <AchievementIconSvg icon={a.icon ?? 'medal'} size={24} />
                </span>
                <span className="ach-help__text">
                  <b>{tr(a.title)}</b>
                  <span>{tr(a.description)}</span>
                  <span className="muted small">{tr(a.condition)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Screen>
  );
}

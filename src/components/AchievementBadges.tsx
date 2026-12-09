import { useState } from 'react';
import { achievementDef, achievements, type AchievementIcon, type AchievementId } from '../domain/achievements';
import type { Match, TeamId } from '../domain/types';
import { t } from '../i18n';
import { ICONS } from './marks/icons';

// Значки ачивок — в том же стиле, что линейные пометки записки (marks/icons.ts): контур, currentColor.
// Лыжа, белла и болт — те же значки, что в записке.
const L = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';

const ACHIEVEMENT_ICONS: Record<AchievementIcon, string> = {
  ski: ICONS.line.ski,
  bella: ICONS.line.bella,
  bolt: ICONS.line.bait,
  // Планета с кольцом.
  mars: `<g ${L}><circle cx="12" cy="12" r="5.5"/><path d="M7 14.8c-2.6 1.6-4.1 3-3.6 3.8.8 1.2 5.3-.3 10.1-3.4s8-6.5 7.2-7.7c-.5-.8-2.5-.5-5.1.6"/></g>`,
  // Перечёркнутая капля.
  dry: `<g ${L}><path d="M12 3.5c3 3.6 5.5 6.6 5.5 10a5.5 5.5 0 0 1-11 0c0-3.4 2.5-6.4 5.5-10z"/><path d="M5 5l14 14"/></g>`,
  // Щит с галочкой.
  shield: `<g ${L}><path d="M12 3l7 2.5V11c0 4.4-2.9 7.9-7 10-4.1-2.1-7-5.6-7-10V5.5z"/><path d="M8.8 12l2.3 2.3 4.2-4.6"/></g>`,
  // Просели и поднялись.
  comeback: `<g ${L}><path d="M3 7l5 9.5 5-4.5 7-6"/><path d="M15.5 6H20v4.5"/></g>`,
  // Подкова.
  lucky: `<g ${L}><path d="M6 20.5h3.2V12a2.8 2.8 0 0 1 5.6 0v8.5H18V12a6 6 0 0 0-12 0z"/></g>`,
  medal: `<g ${L}><circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 3.5L11 9M15.5 3.5L13 9"/></g>`,
};

function AchievementIconSvg({ icon }: { icon: AchievementIcon }) {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ flex: 'none' }}
      // Значки — статичные строки, пользовательских данных в них нет.
      dangerouslySetInnerHTML={{ __html: ACHIEVEMENT_ICONS[icon] }}
    />
  );
}

/**
 * Блок «Ачивки» на экране итогов: у каждой пары — ряд спокойных значков.
 * Нажали на значок — под рядом появляется, за что он. Пары без ачивок не показываются;
 * ачивок нет ни у кого — блока нет совсем.
 */
export function AchievementBadges({ match }: { match: Match }) {
  const [open, setOpen] = useState<{ team: TeamId; id: AchievementId } | null>(null);
  const earned = achievements(match);
  const teams = (['A', 'B'] as const).filter((team) => earned[team].length > 0);
  if (teams.length === 0) return null;

  return (
    <>
      <div className="label">{t('Ачивки')}</div>
      <div className="card ach-card">
        {teams.map((team) => {
          const shown = open?.team === team ? open.id : null;
          return (
            <div key={team} className="ach-team" role="group" aria-label={`${t('Ачивки')} — ${match.teams[team].name}`}>
              <span className="label">{match.teams[team].name}</span>
              <div className="ach-list">
                {earned[team].map((id) => {
                  const def = achievementDef(id);
                  return (
                    <button
                      key={id}
                      className={def.tone === 'soft' ? 'ach ach--soft' : 'ach'}
                      aria-pressed={shown === id}
                      title={t(def.description)}
                      onClick={() => setOpen(shown === id ? null : { team, id })}
                    >
                      <AchievementIconSvg icon={def.icon ?? 'medal'} />
                      {t(def.title)}
                    </button>
                  );
                })}
              </div>
              {shown && <div className="muted small">{t(achievementDef(shown).description)}</div>}
            </div>
          );
        })}
      </div>
    </>
  );
}

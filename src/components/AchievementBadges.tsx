import { useState } from 'react';
import { achievementDef, achievements, type AchievementIcon, type AchievementId } from '../domain/achievements';
import { ACHIEVEMENT_ICONS } from './achievementIcons';
import type { Match, TeamId } from '../domain/types';
import { t } from '../i18n';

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
 * Ачивки одной пары на экране итогов: ряд спокойных значков внутри её секции статистики.
 * Нажали на значок — под рядом появляется, за что он. У пары без ачивок ничего не рисуется.
 */
export function AchievementBadges({ match, team }: { match: Match; team: TeamId }) {
  const [shown, setShown] = useState<AchievementId | null>(null);
  const earned = achievements(match)[team];
  if (earned.length === 0) return null;

  return (
    <div className="ach-team" role="group" aria-label={`${t('Ачивки')} — ${match.teams[team].name}`}>
      <div className="ach-list">
        {earned.map((id) => {
          const def = achievementDef(id);
          return (
            <button
              key={id}
              className={def.tone === 'soft' ? 'ach ach--soft' : 'ach'}
              aria-pressed={shown === id}
              title={t(def.description)}
              onClick={() => setShown(shown === id ? null : id)}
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
}

import { useState } from 'react';
import { useStore } from '../store';
import { LinkButton } from './Button';
import type { AchievementIcon, AchievementId } from '../domain/achievements';
import { ACHIEVEMENT_ICONS } from './achievementIcons';
import type { EndAchievement } from './endSummary';
import { t } from '../i18n';

export function AchievementIconSvg({ icon, size = 18 }: { icon: AchievementIcon; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ flex: 'none' }}
      // Значки — статичные строки, пользовательских данных в них нет.
      dangerouslySetInnerHTML={{ __html: ACHIEVEMENT_ICONS[icon] }}
    />
  );
}

/**
 * Ачивки одной пары на экране итогов (и в статистике серии): ряд спокойных значков внутри её секции статистики.
 * Нажали на значок — под рядом появляется, за что он, и ссылка «Все ачивки» (справка, прокрученная к этой ачивке).
 * В серии у ачивки из нескольких партий — «×N».
 * У пары без ачивок ничего не рисуется.
 */
export function AchievementBadges({ items, name }: { items: EndAchievement[]; name: string }) {
  const [shown, setShown] = useState<AchievementId | null>(null);
  const go = useStore((s) => s.go);
  if (items.length === 0) return null;
  const open = items.find((a) => a.id === shown);

  return (
    <div className="ach-team" role="group" aria-label={`${t('Ачивки')} — ${name}`}>
      <div className="ach-list">
        {items.map((a) => (
          <button
            key={a.id}
            className={a.soft ? 'ach ach--soft' : 'ach'}
            aria-pressed={shown === a.id}
            title={a.description}
            onClick={() => setShown(shown === a.id ? null : a.id)}
          >
            <AchievementIconSvg icon={a.icon} />
            {a.title}
            {a.count > 1 && <span className="ach__count"> ×{a.count}</span>}
          </button>
        ))}
      </div>
      {open && (
        <div className="ach-note">
          <span className="muted small">{open.description}</span>
          <LinkButton small onClick={() => go({ name: 'helpAchievements', focus: open.id })}>
            {`${t('Все ачивки')} ›`}
          </LinkButton>
        </div>
      )}
    </div>
  );
}

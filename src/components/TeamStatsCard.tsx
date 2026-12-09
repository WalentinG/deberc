import { tr } from '../i18n';
import { AchievementBadges } from './AchievementBadges';
import { statMarkStyle, type EndMark, type StatHand, type StatTeam } from './endSummary';
import { Mark } from './marks/Mark';
import type { MarkStyle } from './marks/icons';

/**
 * Секция статистики пары: «Сыграли игр» с полоской, пометки как в записке («значок ×N»), «за слово»,
 * лучшая и худшая сдача, ачивки. Одна и та же на итогах партии и на экране серии (там — суммой по партиям).
 */
export function TeamStatsCard({ team, markStyle }: { team: StatTeam; markStyle: MarkStyle }) {
  const share = team.played.of > 0 ? team.played.made / team.played.of : 0;
  return (
    <section className="card team-stats__team" role="group" aria-label={`${tr('Статистика')} — ${team.name}`}>
      <div className={team.winner ? 'team-stats__name success' : 'team-stats__name'}>{team.name}</div>
      <div className="team-stats__played" data-stat="played">
        <div className="team-stats__played-row">
          <span className="stat-label">{tr('Сыграли игр')}</span>
          <b className="stat-value">{team.played.text}</b>
        </div>
        <div className="meter" aria-hidden="true">
          <span className="meter__fill" style={{ width: `${Math.round(share * 100)}%` }} />
        </div>
      </div>
      {team.marks.length > 0 && (
        <ul className="end-marks">
          {team.marks.map((m) => (
            <EndMarkItem key={m.kind} mark={m} style={statMarkStyle(markStyle)} />
          ))}
        </ul>
      )}
      <div className="team-stats__extra">
        <span data-stat="word">
          {tr('За слово')} <b>{team.wordPoints}</b>
        </span>
        <HandLine label={tr('Лучшая сдача')} hand={team.best} stat="best" />
        <HandLine label={tr('Худшая сдача')} hand={team.worst} sign="−" stat="worst" />
      </div>
      <AchievementBadges items={team.achievements} name={team.name} />
    </section>
  );
}

/** «Лучшая сдача 263 №4»; в серии — «… партия 2, №4». Нет такой сдачи — «—». */
function HandLine({ label, hand, sign = '', stat }: { label: string; hand: StatHand | null; sign?: string; stat: string }) {
  return (
    <span data-stat={stat}>
      {label} <b>{hand ? `${sign}${hand.points}` : '—'}</b>
      {hand && <span className="muted"> {hand.game ? `${tr(`партия ${hand.game}`)}, №${hand.no}` : `№${hand.no}`}</span>}
    </span>
  );
}

/** Пометка записки (тем же компонентом Mark) и сколько раз: «[терц] ×3», у штрафов — «−200». */
function EndMarkItem({ mark, style }: { mark: EndMark; style: MarkStyle }) {
  const label = `${mark.label}: ${mark.value}`;
  return (
    <li className="end-mark" data-stat={mark.kind} aria-label={label} title={label}>
      <Mark kind={mark.kind} style={style} />
      <b className="stat-value">{mark.value}</b>
    </li>
  );
}

import { isPairName, shortTeamName } from '../domain/roundRobin';
import type { ReactNode } from 'react';
import { tr } from '../i18n';
import type { Match, TeamId } from '../domain/types';
import { Icon } from './Icon';
import { dayMonth } from '../format';

/**
 * Строка партии в списке (история, «Недавние» и «На паузе» на главной):
 * крупный счет, под ним мелкая строка (партия N, пары, сдачи), справа — метка итога и «›».
 */
export function MatchCard({
  match,
  totals,
  winner,
  sub,
  lead,
  extra,
  className,
  onClick,
}: {
  match: Match;
  totals: Record<TeamId, number>;
  winner: TeamId | null;
  /** Мелкая строка под счетом. */
  sub: ReactNode;
  /** Слева от счета (в истории — дата). */
  lead?: ReactNode;
  /** Перед меткой итога (аватарки общей партии). */
  extra?: ReactNode;
  className?: string;
  onClick: () => void;
}) {
  const { teams } = match;
  return (
    <button
      type="button"
      className={className ? `match-card ${className}` : 'match-card'}
      aria-label={`${teams.A.name} — ${teams.B.name} ${totals.A} : ${totals.B}`}
      onClick={onClick}
    >
      {lead}
      <span className="match-card__main">
        <b className="match-card__score">
          {totals.A} : {totals.B}
        </b>
        <span className="match-card__sub">{sub}</span>
      </span>
      {extra}
      <ResultChip match={match} winner={winner} />
      <span className="list-row__chevron" aria-hidden="true">
        <Icon name="chevron" size={18} />
      </span>
    </button>
  );
}

/** Короткое имя пары для строк «На паузе» / «Недавние»: свое название — как есть (длинное — обрезано без точек); названия нет — первые буквы имен «П·В». */
export function shortName(match: Match, t: TeamId): string {
  const team = match.teams[t];
  const all = [...(match.teams.A.players ?? []), ...(match.teams.B.players ?? [])];
  // Своего названия нет (оно составлено из имен игроков) — первыми буквами имен; свое название — как есть,
  // если влезает (до 10 знаков), иначе обрезаем.
  if (isPairName(team)) return shortTeamName({ ...team, name: team.players.join('·') }, all);
  const name = team.name.trim();
  if ([...name].length <= ROW_NAME_MAX) return name;
  // Длинное — по словам, сколько влезает («Мастера деберца» → «Мастера»), слово длиннее — обрезаем.
  let out = '';
  for (const w of name.split(/\s+/)) {
    const next = out ? `${out} ${w}` : w;
    if ([...next].length > ROW_NAME_MAX) break;
    out = next;
  }
  return out || [...name].slice(0, ROW_NAME_MAX).join('');
}
const ROW_NAME_MAX = 10;

/** Метка итога: идет — зеленая «идет»; победа — кубок и имя победителя (без слова «победа»); ничья — «без победителя». */
export function ResultChip({ match, winner }: { match: Match; winner: TeamId | null }) {
  if (match.finishedAt === null) return <span className="match-chip match-chip--live">{tr('идет')}</span>;
  if (winner === null) return <span className="match-chip">{tr('без победителя')}</span>;
  return (
    <span className="match-chip" data-winner={winner}>
      <span className="match-chip__cup" role="img" aria-label={tr('победа')}>
        <Icon name="trophy" size={14} />
      </span>
      <span className="match-chip__name">{shortName(match, winner)}</span>
    </span>
  );
}

/** Дата партии колонкой слева: число и месяц («10 / дек»). */
export function MatchDate({ at }: { at: number }) {
  const { day, month } = dayMonth(at);
  return (
    <span className="match-card__date">
      <b>{day}</b>
      <span>{month}</span>
    </span>
  );
}

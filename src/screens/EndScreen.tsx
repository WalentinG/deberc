import { tr } from '../i18n';
import { AchievementBadges } from '../components/AchievementBadges';
import { IconButton, LinkButton, PrimaryButton } from '../components/Button';
import { endSummary, type EndTeam, type EndTile } from '../components/endSummary';
import { ICONS } from '../components/marks/icons';
import { SeriesTotals } from '../components/SeriesBits';
import { Screen, TopBar } from '../components/Screen';
import type { Match } from '../domain/types';
import { useStore } from '../store';
import { shareEndImage } from '../share/shareImage';

/**
 * 07 · Конец партии: победитель, счёт, расчёт, серия, статистика пар плитками, ачивки.
 * Внизу — только «Реванш»; вверху — «Закрыть» и капсула «Поделиться» (картинка итогов) + «Записка».
 * Что показывать, решает endSummary — то же рисует картинка итогов (share/endImage.ts).
 */
export function EndScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const matches = useStore((s) => s.matches);
  const go = useStore((s) => s.go);
  const back = useStore((s) => s.back);
  const startDraft = useStore((s) => s.startDraft);

  if (!match) {
    return (
      <Screen>
        <TopBar title={tr("Партия окончена")} />
        <div className="muted center">{tr("Партия не найдена")}</div>
      </Screen>
    );
  }

  const sum = endSummary(match, matches, Date.now());
  const { winner } = sum;

  const rematch = () => {
    startDraft(match);
    go({ name: 'newMatch' });
  };

  return (
    <Screen footer={<PrimaryButton onClick={rematch}>{tr("Реванш")}</PrimaryButton>}>
      {/*
        Вверху: слева «Закрыть» (туда, откуда пришли), справа — капсула со значками «Поделиться» и «Записка».
        Действий меньше трёх — без «⋯». Разметка простая (кнопки-иконки с aria-label) — под общий ActionBar.
      */}
      <TopBar
        small
        title={tr("Партия окончена")}
        left={
          <span className="topbar__balance">
            <IconButton icon="close" label={tr("Закрыть")} accent onClick={back} />
          </span>
        }
        right={
          <span className="action-pill" role="group" aria-label={tr("Действия")}>
            <IconButton icon="share" label={tr("Поделиться")} accent onClick={() => void shareEndImage(match, matches)} />
            <IconButton icon="sheet" label={tr("Посмотреть записку")} accent onClick={() => go({ name: 'scoresheet', matchId })} />
          </span>
        }
      />

      <div className="hero">
        <div className="hero__title">{sum.status}</div>
        {sum.facts && <div className="muted">{sum.facts}</div>}
      </div>

      <div className="card end-score">
        {(['A', 'B'] as const).map((t) => (
          <span key={t} className={winner === t ? 'end-score__team end-score__team--win' : 'end-score__team'} style={{ order: t === 'A' ? 0 : 2 }}>
            <span className="end-score__name">{sum.names[t]}</span>
            <span className="end-score__total">{sum.totals[t]}</span>
          </span>
        ))}
        <span className="end-score__colon" aria-hidden="true">
          :
        </span>
      </div>

      {sum.settlement && (
        <section className="card card--pad center" role="group" aria-label={tr('Расчёт')} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="label">{tr('Расчёт')}</span>
          {sum.settlement.settled ? <b className="settlement__main">{sum.settlement.main}</b> : <span>{sum.settlement.main}</span>}
          {sum.settlement.lines.map((line) => (
            <span key={line} className="muted small">
              {line}
            </span>
          ))}
        </section>
      )}

      {sum.series && (
        <section className="card card--pad center series-card" role="group" aria-label={tr('Серия')}>
          <span className="label">{sum.series.label}</span>
          <b className="settlement__main">{sum.series.score}</b>
          <SeriesTotals series={sum.series.summary} />
          <LinkButton small onClick={() => go({ name: 'series', seriesId: sum.series!.summary.id })}>
            {tr('Все партии серии ›')}
          </LinkButton>
        </section>
      )}

      <div className="label">{tr('Статистика')}</div>
      <div className="team-stats">
        {sum.teams.map((team) => (
          <TeamCard key={team.team} team={team} match={match} />
        ))}
      </div>
    </Screen>
  );
}

/** Секция пары: «Сыграли игр» с полоской, плитки со значками, «за слово» и лучшая сдача, ачивки. */
function TeamCard({ team, match }: { team: EndTeam; match: Match }) {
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
      <ul className="stat-tiles">
        {team.tiles.map((tile) => (
          <Tile key={tile.kind} tile={tile} />
        ))}
      </ul>
      <div className="team-stats__extra">
        <span>
          {tr('За слово')} <b>{team.wordPoints}</b>
        </span>
        <span>
          {tr('Лучшая сдача')} <b>{team.best ? team.best.points : '—'}</b>
          {team.best && <span className="muted"> №{team.best.no}</span>}
        </span>
      </div>
      <AchievementBadges match={match} team={team.team} />
    </section>
  );
}

function Tile({ tile }: { tile: EndTile }) {
  const cls = ['stat-tile', `stat-tile--${tile.tone}`, tile.zero && 'stat-tile--zero', tile.value.length > 3 && 'stat-tile--long']
    .filter(Boolean)
    .join(' ');
  const label = `${tile.label}: ${tile.value}${tile.note ? ` · ${tile.note}` : ''}`;
  return (
    <li className={cls} data-stat={tile.kind} aria-label={label} title={label}>
      <span className="stat-tile__top">
        <svg
          className="stat-tile__icon"
          width={16}
          height={16}
          viewBox="0 0 24 24"
          aria-hidden="true"
          // Значки — статичные строки из marks/icons.ts, пользовательских данных в них нет.
          dangerouslySetInnerHTML={{ __html: ICONS.line[tile.kind] }}
        />
        <b className="stat-value">{tile.value}</b>
      </span>
      <span className="stat-label">{tile.label}</span>
      {tile.note && <span className="stat-tile__note">{tile.note}</span>}
    </li>
  );
}

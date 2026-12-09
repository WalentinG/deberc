import { tr } from '../i18n';
import { IconButton, PrimaryButton, SecondaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Icon } from '../components/Icon';
import { ListSection, Row } from '../components/List';
import { Screen, TopBar } from '../components/Screen';
import { computeMatch } from '../domain/scoring';
import { duration, handsCount } from '../format';
import { useStore } from '../store';
import { notify } from '../telegram';

/** 07 · Конец партии: победитель, счёт, статистика, реванш. */
export function EndScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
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

  const state = computeMatch(match);
  const { teams } = match;
  const winner = state.winner;
  const players = winner ? teams[winner].players.filter(Boolean).join(' и ') : '';
  const facts = [
    players,
    handsCount(match.hands.length),
    match.finishedAt !== null ? duration(match.finishedAt - match.createdAt) : '',
  ].filter(Boolean);

  const rematch = () => {
    startDraft(match);
    go({ name: 'newMatch' });
  };

  return (
    <Screen
      footer={
        <>
          <SecondaryButton onClick={() => go({ name: 'scoresheet', matchId })}>{tr("Посмотреть записку")}</SecondaryButton>
          {/* TODO: «Поделиться в чат» — результат партии картинкой/текстом (см. идеи продвижения в SPEC). */}
          <SecondaryButton plain onClick={() => notify('Скоро: поделиться результатом в чат')}>
            <span style={{ color: 'var(--dn-accent)', display: 'flex' }}>
              <Icon name="share" size={20} />
            </span>
            {tr("Поделиться в чат")}
          </SecondaryButton>
          <PrimaryButton onClick={rematch}>{tr("Реванш")}</PrimaryButton>
        </>
      }
    >
      <TopBar
        title={tr("Партия окончена")}
        left={null}
        right={<IconButton icon="close" label={tr("Закрыть")} accent onClick={back} />}
      />

      <div className="hero">
        <span className="trophy">
          <Icon name="trophy" size={56} />
        </span>
        <div className="hero__title">{winner ? tr(`Победа «${teams[winner].name}»`) : tr('Партия завершена')}</div>
        <div className="muted">{facts.join(' · ')}</div>
      </div>

      <div className="card row-flex" style={{ justifyContent: 'space-around', padding: 16 }}>
        {(['A', 'B'] as const).map((t) => (
          <span key={t} className="center" style={{ order: t === 'A' ? 0 : 2 }}>
            <span className="label">{teams[t].name}</span>
            <div className={winner === t ? 'success' : undefined} style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }}>
              {state.totals[t]}
            </div>
          </span>
        ))}
        <span className="muted" style={{ fontSize: 24, order: 1 }}>
          :
        </span>
      </div>

      {/*
        TODO: статистика партии. Сейчас из домена есть только число бэйтов (MatchState.baits).
        «Сыграли», «Лыжа» и «Лучшая сдача» — заглушки: нужна чистая функция в src/domain (с тестом),
        которая соберёт их из computeMatch(match).rows.
      */}
      <ListSection title={<span className="row-flex">{tr("Статистика ")}<Badge>{tr("скоро")}</Badge></span>}>
        {(['A', 'B'] as const).map((t) => (
          <Row
            key={t}
            label={<span className="muted">{tr("Сыграли / бэйтов — ")}{teams[t].name}</span>}
            right={
              <b>
                — / <span className={state.baits[t] > 0 ? 'danger' : undefined}>{state.baits[t]}</span>
              </b>
            }
          />
        ))}
        <Row label={<span className="muted">{tr("Лыжа")}</span>} right={<b>—</b>} />
        <Row label={<span className="muted">{tr("Лучшая сдача")}</span>} right={<b>—</b>} />
      </ListSection>
    </Screen>
  );
}

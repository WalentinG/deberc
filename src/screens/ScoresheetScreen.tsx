import { tr } from '../i18n';
import { PrimaryButton } from '../components/Button';
import { Icon } from '../components/Icon';
import { MarkIcon } from '../components/marks/Mark';
import { ScoreHeader } from '../components/ScoreHeader';
import { ActionBar, type BarAction } from '../components/ActionBar';
import { Screen, TopBar } from '../components/Screen';
import { dealers } from '../domain/match';
import { matchDealers } from '../domain/dealer';
import { computeMatch } from '../domain/scoring';
import { matchSeries, resolveSeriesPrefs } from '../domain/series';
import { SeriesChip } from '../components/SeriesBits';
import { RoundRobinChip } from '../components/RoundRobinBits';
import { matchRoundRobin } from '../domain/roundRobin';
import { Ledger } from '../components/Ledger';
import { ledgerFontFamily, resolveDealBar, resolveLedgerView, resolveScoreHeader, useFont } from '../components/ledgerView';
import { DealStrokes, roundOf } from '../components/DealStrokes';
import { activeTheme } from '../themes/themes';
import { stakeSummary } from '../format';
import { canRedo, setting, useStore } from '../store';
import { askDeleteMatch } from '../actions';
import { haptic } from '../telegram';
import { shareMatchImage } from '../share/lazyShare';
import { useEffect } from 'react';
import { Badge } from '../components/Chip';
import { canWrite, hasBackend, setLiveSync, useLiveMatch, useMatchRole } from '../api';
import { shareAction } from '../components/ShareBits';
import { track } from '../analytics';

/** 04 · Записка: счёт, прогресс, бэйты и таблица сдач с нарастающим итогом. */
/** Сколько первых партий под запиской показываем подсказку по цветам. */
export const LEGEND_MATCHES = 2;

export function ScoresheetScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const matches = useStore((s) => s.matches);
  const confirmUndo = useStore((s) => s.settings.confirmUndo);
  const settings = useStore((s) => s.settings);
  const view = resolveLedgerView(settings);
  const patchSettings = useStore((s) => s.patchSettings);
  const headerMode = resolveScoreHeader(settings);
  // Подсказку «зелёный — сыграли» видят только в первых партиях: дальше она уже не нужна.
  const beginner = useStore((s) => s.matches.length <= LEGEND_MATCHES);
  const showHeader = headerMode !== 'off';
  const collapsed = setting(settings, 'ledgerCollapsed');
  const dealBar = resolveDealBar(settings);
  useFont(view.font);
  const themeNumFont = activeTheme(useStore((s) => s.themeId)).fonts?.num;
  const go = useStore((s) => s.go);
  const reset = useStore((s) => s.reset);
  const goHome = useStore((s) => s.goHome);
  const undoHand = useStore((s) => s.undoHand);
  const redoHand = useStore((s) => s.redoHand);
  // После «Отменить» и до любой другой правки — вместо «Настроек партии» стрелка «Вернуть сдачу».
  const redoable = useStore((s) => canRedo(s.undone, s.matches.find((m) => m.id === matchId)));
  const finishMatch = useStore((s) => s.finishMatch);
  // Общий доступ: зритель только смотрит; общая записка сверяется с сервером часто, пока открыта.
  const role = useMatchRole(match);
  const writable = canWrite(role);
  const shared = useLiveMatch(match);
  useEffect(() => {
    if (!shared) return;
    setLiveSync(true);
    return () => setLiveSync(false);
  }, [shared]);

  if (!match) {
    return (
      <Screen>
        <TopBar title={tr("Записка")} />
        <div className="muted center">{tr("Партия не найдена")}</div>
      </Screen>
    );
  }

  const state = computeMatch(match);
  const { teams, hands } = match;
  const finished = match.finishedAt !== null;
  // Чип серии — если серии включены и «Строка серии в записке» не выключена (Настройки → Серии).
  const seriesPrefs = resolveSeriesPrefs(settings);
  const inSeries = seriesPrefs.enabled && seriesPrefs.ledgerLine ? matchSeries(matches, match, Date.now(), seriesPrefs.idleMs) : null;
  const inRoundRobin = matchRoundRobin(matches, match);
  const lastHand = hands[hands.length - 1];
  // Кто сдаёт: пара, а в круговой с «Порядком за столом» — конкретный игрок.
  const who = matchDealers(match);
  const nextDealer = who.next;
  const dealer = teams[nextDealer].name;
  const dealerPlayer = who.players?.next ?? null;

  const undoLast = () => {
    if (!lastHand) return;
    const undo = () => {
      track('hand_undone', { hand_no: hands.length, confirm_on: confirmUndo });
      if (finished) track('match_reopened', { via: 'undo' });
      undoHand(matchId);
      haptic.warning();
    };
    if (confirmUndo) useStore.getState().ask({ title: tr(`Отменить сдачу ${hands.length}?`), okLabel: tr('Отменить сдачу'), danger: true, onOk: undo });
    else undo();
  };

  const finish = () => {
    finishMatch(matchId);
    haptic.success();
    reset({ name: 'end', matchId });
  };

  // Пришли с итогов этой партии — возвращаемся на них (под ними остаётся то, откуда открыли итоги).
  const showEnd = () => {
    const stack = useStore.getState().stack;
    const prev = stack[stack.length - 2];
    if (prev?.name === 'end' && prev.matchId === matchId) useStore.getState().back();
    else reset({ name: 'end', matchId });
  };

  // Под заголовком — только итог (окончена / победа). Кто сдаёт — жёлтой плашкой у истории сдач.
  const subtitle = finished ? 'партия окончена' : state.winner ? `победа «${teams[state.winner].name}»` : undefined;
  const nextDeal = dealerPlayer ? `Сдача ${hands.length + 1} · сдаёт ${dealerPlayer}` : `Сдача ${hands.length + 1} · сдают ${dealer}`;
  // Плашка «кто сдаёт» — пока партия идёт; видна только при свёрнутой истории (или если строки следующей сдачи
  // в записке нет). Развёрнуто — та же строка в записке с колодой, плашка остаётся только для чтения с экрана.
  const showNextDeal = !finished && !state.winner;
  const nextDealVisible = showNextDeal && (collapsed || !view.nextDealer || hands.length === 0);

  // Значками — «Отменить последнюю сдачу» и «Настройки партии»; «Поделиться», общие «Настройки» и остальное — в «⋯».
  // Зрителю — только «Поделиться», «Общий доступ» и «Настройки»; удалить партию может только владелец.
  const allActions: (BarAction & { write?: boolean; owner?: boolean })[] = [
    {
      icon: 'undo',
      label: tr('Отменить последнюю сдачу'),
      hint: lastHand ? tr(`сдача ${hands.length}`) : tr('сдач пока нет'),
      disabled: !lastHand,
      onClick: undoLast,
      write: true,
    },
    redoable
      ? {
          icon: 'redo' as const,
          label: tr('Вернуть сдачу'),
          hint: tr(`сдача ${hands.length + 1}`),
          onClick: () => {
            track('hand_redone', { hand_no: hands.length + 1 });
            redoHand(matchId);
            haptic.success();
          },
          write: true,
        }
      : {
          icon: 'sliders' as const,
          label: tr('Настройки партии'),
          hint: match.roundRobin ? tr('кто сдаёт, расчёт') : tr('правила, расчёт, кто сдаёт'),
          onClick: () => {
            useStore.getState().startMatchEdit(matchId);
            go({ name: 'matchSettings', matchId });
          },
          write: true,
        },
    {
      icon: 'share',
      label: tr('Поделиться'),
      hint: finished ? tr('итог партии и сдачи') : tr('текущий счёт и сдачи'),
      onClick: () => void shareMatchImage(match),
    },
    // Партия круговой — ссылка на всю круговую (доступ сразу ко всем её партиям).
    ...(hasBackend() ? [shareAction(match.roundRobin ? 'roundRobin' : 'match', match.roundRobin?.id ?? match.id, go)] : []),
    {
      icon: 'flag',
      label: tr('Завершить партию'),
      hint: state.winner ? tr(`победа «${teams[state.winner].name}»`) : tr('победителя ещё нет'),
      disabled: finished,
      onClick: () =>
        useStore.getState().ask({
          title: tr('Завершить партию?'),
          text: state.winner ? tr(`Победа «${teams[state.winner].name}».`) : tr('Победителя пока нет — партия закончится досрочно.'),
          okLabel: tr('Завершить'),
          onOk: finish,
        }),
      write: true,
    },
    {
      icon: 'settings',
      label: tr('Настройки'),
      hint: tr('вид записки, значки, оформление'),
      onClick: () => go({ name: 'settings' }),
    },
    { icon: 'trash', label: tr('Удалить партию'), danger: true, onClick: () => askDeleteMatch(match, goHome), owner: true },
  ];
  const actions: BarAction[] = allActions
    .filter((a) => (a.write ? writable : true) && (a.owner ? role === 'owner' : true))
    .map(({ write: _w, owner: _o, ...a }) => a);

  const footer = finished ? (
    <PrimaryButton onClick={showEnd}>{tr("Итоги партии")}</PrimaryButton>
  ) : !writable ? null : state.winner ? (
    <PrimaryButton onClick={finish}>{tr("Завершить партию")}</PrimaryButton>
  ) : (
    <PrimaryButton onClick={() => go({ name: 'hand', matchId })}>{tr("+ Сдача")}</PrimaryButton>
  );

  return (
    <Screen footer={footer}>
      <TopBar
        small
        // Вверху — только серия / круговая (чипом) или итог партии; «До 1001 · Клабор» не нужен — это в «Настройках партии».
        title={
          inSeries ? (
            <SeriesChip series={inSeries.series} no={inSeries.no} />
          ) : inRoundRobin ? (
            <RoundRobinChip summary={inRoundRobin.summary} no={inRoundRobin.no} />
          ) : (
            (subtitle ?? '')
          )
        }
        subtitle={inSeries || inRoundRobin ? subtitle : undefined}
        right={<ActionBar actions={actions} />}
      />

      {showHeader && <ScoreHeader match={match} state={state} showNeeded={!finished} big={headerMode === 'big' || (headerMode === 'auto' && collapsed && hands.length > 0)} fill={headerMode === 'auto'} />}

      {state.hanging && (
        <div className="muted small center">
          {tr("Висяк: ")}{state.hanging.points} {tr("у «")}{teams[state.hanging.team].name}{tr("» — решится в следующей сдаче")}
        </div>
      )}

      {!writable && (
        <div className="center" data-testid="viewer-badge">
          <Badge tone="plain">{tr('Зритель · только смотрите')}</Badge>
        </div>
      )}

      {match.stake && (
        <div className="muted small center" data-testid="stake-line">
          {tr('Расчёт')}: {stakeSummary(match.stake)}
        </div>
      )}

      {(hands.length > 0 || showNextDeal) && dealBar === 'strokes' && (
        // Строка сдач со штрихами: слева — кто сдаёт (развёрнуто — только круг: сдающий виден в строке записки),
        // справа — штрихи сдач по кругам и «развернуть / свернуть».
        <div className="deal-bar ledger-bar">
          {nextDealVisible ? (
            <button type="button" className="deal-bar__main" onClick={writable ? () => go({ name: 'hand', matchId }) : undefined} disabled={!writable}>
              <MarkIcon kind="dealer" style="line" size={18} />
              <span className="deal-bar__text">
                <span className="deal-bar__title" data-testid="next-deal">
                  {tr(nextDeal)}
                </span>
                <span className="deal-bar__sub">{tr(`круг ${roundOf(hands.length + 1)}`)}</span>
              </span>
            </button>
          ) : (
            <span className="deal-bar__main">
              {showNextDeal && (
                <span className="sr-only" data-testid="next-deal">
                  {tr(nextDeal)}
                </span>
              )}
              <span className="deal-bar__sub">{tr(`круг ${roundOf(Math.max(1, hands.length + (showNextDeal ? 1 : 0)))}`)}</span>
            </span>
          )}
          {hands.length > 0 && (
            <button
              type="button"
              className="deal-bar__toggle"
              aria-expanded={!collapsed}
              aria-label={collapsed ? tr(`Все сдачи · ${hands.length}`) : tr('Свернуть')}
              onClick={() => patchSettings({ ledgerCollapsed: !collapsed })}
            >
              <DealStrokes rows={state.rows} withNext={showNextDeal} />
              <Icon name={collapsed ? 'expand' : 'collapse'} size={14} />
            </button>
          )}
        </div>
      )}

      {(hands.length > 0 || showNextDeal) && dealBar === 'calm' && (
        <div className="row-flex between ledger-bar">
          {/* Слева — кто сдаёт (жёлтая плашка с колодой, как строка следующей сдачи в записке), справа — история текстом. */}
          {showNextDeal && !nextDealVisible ? (
            <span className="sr-only" data-testid="next-deal">
              {tr(nextDeal)}
            </span>
          ) : showNextDeal ? (
            <button
              type="button"
              className="next-deal"
              data-testid="next-deal"
              onClick={writable ? () => go({ name: 'hand', matchId }) : undefined}
              disabled={!writable}
            >
              <MarkIcon kind="dealer" style="line" size={18} />
              <span>{tr(nextDeal)}</span>
            </button>
          ) : (
            <span />
          )}
          {hands.length > 0 && (
            <button
              type="button"
              className="ledger-toggle"
              aria-expanded={!collapsed}
              onClick={() => patchSettings({ ledgerCollapsed: !collapsed })}
            >
              {collapsed ? tr(`Все сдачи · ${hands.length}`) : tr('Свернуть')}
              <Icon name={collapsed ? 'expand' : 'collapse'} size={14} />
            </button>
          )}
        </div>
      )}

      {/* Свернули историю: со счётом вверху записку прячем целиком, без счёта — оставляем последнюю сдачу. */}
      {!(collapsed && showHeader && hands.length > 0) && (
      <Ledger
        onlyLast={collapsed && !showHeader}
        bigLast={!showHeader}
        match={match}
        state={state}
        markStyle={view.markStyle}
        hiddenMarks={view.hiddenMarks}
        format={view.format}
        fontFamily={ledgerFontFamily(view, themeNumFont)}
        newestFirst={view.newestFirst}
        align={view.align}
        dealers={view.dealerStyle !== 'off' ? dealers(match.firstDealer, match.hands, match.rules).perHand : undefined}
        dealerStyle={view.dealerStyle}
        onRowClick={finished || !writable ? undefined : (row) => go({ name: 'hand', matchId, handId: row.handId })}
        // «Кто сдаёт следующим» (настройка, по умолчанию выкл.): партия идёт — внизу строка следующей сдачи
        // с колодой у пары, которая сдаёт (как на бумаге).
        next={finished || !view.nextDealer ? undefined : { dealer: nextDealer, player: dealerPlayer ?? undefined, onClick: writable ? () => go({ name: 'hand', matchId }) : undefined }}
      />
      )}

      {/* Подсказка по цветам — только новичкам (первые партии) и рядом с историей сдач. */}
      {beginner && !(collapsed && hands.length > 0) && (
        <div className="legend">
          <span className="success">{tr("зелёный — сыграли")}</span>
          <span className="danger">{tr("0 (56) — бэйт")}</span>
        </div>
      )}
    </Screen>
  );
}

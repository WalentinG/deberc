import { tr } from '../i18n';
import { Toggle } from '../components/Controls';
import { ListSection, Row } from '../components/List';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { useSeriesPrefs } from '../components/SeriesBits';
import { SERIES_AUTO_CLOSE, type SeriesAutoClose } from '../domain/series';
import { seriesAutoCloseTitle } from '../format';
import { useStore } from '../store';

/**
 * Настройки → Серии партий. Выключили серии — их нигде нет (новые партии в серии не встают, строки и блоки серий
 * скрыты), но номера серий у партий остаются: включили обратно — всё вернётся.
 */
export function SeriesSettingsScreen() {
  const prefs = useSeriesPrefs();
  const patchSettings = useStore((s) => s.patchSettings);

  return (
    <Screen>
      <TopBar title={tr('Серии партий')} />
      <div className="muted small settings-intro">
        {tr('Серия — несколько партий подряд одних и тех же пар: общий счёт по партиям и общий расчёт.')}
      </div>

      <ListSection>
        <Row
          label={tr('Серии партий')}
          hint={prefs.enabled ? tr('реванш и новая партия тех же пар продолжают серию') : tr('каждая партия сама по себе; сыгранные серии не пропадут')}
          right={<Toggle label={tr('Серии партий')} on={prefs.enabled} onChange={(seriesEnabled) => patchSettings({ seriesEnabled })} />}
        />
      </ListSection>

      {prefs.enabled && (
        <>
          <ListSection title={tr('Новая партия')}>
            <Row
              label={tr('Реванш продолжает серию')}
              hint={tr('тумблер «Серия» в новой партии включён сам, если есть что продолжить')}
              right={<Toggle label={tr('Реванш продолжает серию')} on={prefs.rematch} onChange={(seriesRematch) => patchSettings({ seriesRematch })} />}
            />
          </ListSection>

          <div className="muted small settings-intro">
            {tr('Значения по умолчанию для новых серий; у серии можно поменять в новой партии.')}
          </div>
          <div className="label">{tr('Серия заканчивается сама через')}</div>
          <SegmentedControl<SeriesAutoClose>
            label={tr('Серия заканчивается сама через')}
            value={prefs.autoClose}
            options={SERIES_AUTO_CLOSE.map((v) => ({ value: v, label: seriesAutoCloseTitle(v) }))}
            onChange={(seriesAutoClose) => patchSettings({ seriesAutoClose })}
          />
          <div className="muted small settings-intro">
            {prefs.autoClose === 'never'
              ? tr('Серия идёт, пока её не закончат кнопкой «Закончить серию».')
              : tr('Если столько времени не было новых партий и сдач. Закончить раньше — флажок на экране серии.')}
          </div>

          <ListSection title={tr('Показывать')}>
            <Row
              label={tr('Общий расчёт в серии')}
              hint={tr('иначе — только счёт по партиям')}
              right={<Toggle label={tr('Общий расчёт в серии')} on={prefs.totals} onChange={(seriesTotals) => patchSettings({ seriesTotals })} />}
            />
            <Row
              label={tr('Строка серии в записке')}
              hint={tr('«Серия · партия 3 · 2 : 1» под счётом')}
              right={
                <Toggle label={tr('Строка серии в записке')} on={prefs.ledgerLine} onChange={(seriesLedgerLine) => patchSettings({ seriesLedgerLine })} />
              }
            />
          </ListSection>
        </>
      )}
    </Screen>
  );
}

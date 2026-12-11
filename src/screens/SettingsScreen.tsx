import { getLang, LANGS, tr, type Lang } from '../i18n';
import { SegmentedControl } from '../components/SegmentedControl';
import { Badge } from '../components/Chip';
import { Toggle } from '../components/Controls';
import { APP_COMMIT, APP_VERSION } from '../version';
import { ListSection, Row } from '../components/List';
import { HomeScreenRow } from '../components/HomeScreenRow';
import { supportsWakeLock } from '../hooks/useWakeLock';
import { supportsFullscreen } from '../telegram';
import { SecondaryButton } from '../components/Button';
import { Screen, TopBar } from '../components/Screen';
import { presetName, storageNote } from '../format';
import { useStore } from '../store';
import { openExternal } from '../telegram';
import { AUTHOR_LINK } from '../links';
import { track } from '../analytics';
import { THEMES } from '../themes/themes';
import { MARK_STYLES } from '../components/marks/icons';
import { useSeriesPrefs } from '../components/SeriesBits';
import { hasBackend, useAccount } from '../api';
import { connectionText, fullName } from '../components/Avatar';
import { DEALER_STYLES, HAND_ORDERS, handOrder, LEDGER_ALIGNS, LEDGER_FORMATS, resolveLedgerView, resolveScoreHeader, SCORE_HEADERS } from '../components/ledgerView';

/** 09 · Настройки (меню). */
export function SettingsScreen() {
  const go = useStore((s) => s.go);
  const defaultRules = useStore((s) => s.defaultRules);
  const settings = useStore((s) => s.settings);
  const patchSettings = useStore((s) => s.patchSettings);
  const themeId = useStore((s) => s.themeId);
  const cloud = useStore((s) => s.cloud);
  const syncEnabled = useStore((s) => s.sync.enabled);
  const view = resolveLedgerView(settings);
  const headerMode = resolveScoreHeader(settings);
  const lang = getLang();
  const formatTitle = LEDGER_FORMATS.find((f) => f.id === view.format)?.title ?? '';
  const markTitle = view.paper ? 'словами' : (MARK_STYLES.find((m) => m.id === view.markStyle)?.title ?? '');
  const fontTitle = view.paper ? 'рукописный' : view.font.title;
  const seriesPrefs = useSeriesPrefs();
  const seriesValue = seriesPrefs.enabled ? tr('включены') : tr('выключены');
  const themeTitle = THEMES.find((t) => t.id === themeId)?.title ?? THEMES[0]!.title;

  const openRules = () => go({ name: 'rules', scope: 'defaults' });
  // Редкое действие: внизу экрана и только через подтверждение.
  const askReset = () =>
    useStore.getState().ask({
      title: 'Сбросить настройки?',
      text: 'Вид записки, оформление и правила по умолчанию вернутся к исходным. Партии и язык останутся как есть.',
      okLabel: 'Сбросить',
      danger: true,
      onOk: () => useStore.getState().resetSettings(),
    });

  return (
    <Screen>
      <TopBar title={tr("Настройки")} />

      {hasBackend() && <AccountSection />}

      <ListSection title={tr("Игра")}>
        <Row label={tr("Правила по умолчанию")} value={presetName(defaultRules)} onClick={openRules} />
        <Row label={tr("Серии партий")} value={seriesValue} onClick={() => go({ name: 'seriesSettings' })} />
      </ListSection>

      <ListSection title={tr("Вид записки")}>
        {/* Первым — как вводить «за слово» в сдаче; дальше — в том порядке, в каком это видно на записке сверху вниз. */}
        <Row
          label={tr('За слово')}
          value={tr(settings.wordInput === 'game' ? 'Номером игры' : 'Комбинациями')}
          onClick={() => go({ name: 'wordInput' })}
        />
        <Row
          label={tr('Счёт над «Записать»')}
          hint={tr('при вводе сдачи — счёт партии крупно: сейчас и каким станет')}
          right={
            <Toggle
              label={tr('Счёт над «Записать»')}
              on={settings.handScore ?? false}
              onChange={(handScore) => patchSettings({ handScore })}
            />
          }
        />
        <Row label="Счёт вверху" value={SCORE_HEADERS.find((h) => h.id === headerMode)?.title} onClick={() => go({ name: 'scoreHeader' })} />
        <Row
          label="Порядок сдач"
          value={HAND_ORDERS.find((o) => o.id === handOrder(view.newestFirst))?.title}
          onClick={() => go({ name: 'handOrder' })}
        />
        <Row label={tr("Формат счёта")} value={formatTitle} onClick={() => go({ name: 'ledgerFormat' })} />
        <Row
          label="Расположение цифр"
          value={LEDGER_ALIGNS.find((a) => a.id === view.align)?.title}
          onClick={() => go({ name: 'ledgerFormat' })}
        />
        <Row
          label="Кто сдавал"
          value={DEALER_STYLES.find((d) => d.id === view.dealerStyle)?.title}
          onClick={() => go({ name: 'dealerStyle' })}
        />
        <Row label={tr("Значки")} value={markTitle} onClick={() => go({ name: 'markStyle' })} />
        <Row label={tr("Шрифт")} value={fontTitle} onClick={() => go({ name: 'ledgerFont' })} />
      </ListSection>

      <ListSection title={tr("Приложение")}>
        <Row label={tr("Оформление")} value={themeTitle} onClick={() => go({ name: 'appearance' })} />
        <Row
          label={tr("Вибрация при записи")}
          right={<Toggle label={tr("Вибрация при записи")} on={settings.haptics} onChange={(haptics) => patchSettings({ haptics })} />}
        />
        <Row
          label={tr("Своя цифровая клавиатура")}
          hint={tr("иначе — цифровая клавиатура телефона")}
          right={
            <Toggle
              label={tr("Своя цифровая клавиатура")}
              on={settings.showKeypad ?? false}
              onChange={(showKeypad) => patchSettings({ showKeypad })}
            />
          }
        />
        <Row
          label={tr("Голосовой ввод")}
          hint={tr("кнопка «Сказать сдачу» — диктовка с клавиатуры телефона")}
          right={
            <Toggle
              label={tr("Голосовой ввод")}
              on={settings.voiceInput ?? false}
              onChange={(voiceInput) => patchSettings({ voiceInput })}
            />
          }
        />
        {supportsFullscreen() && (
          <Row
            label={tr("Полноэкранный режим")}
            hint={tr("записка на весь экран, без шапки Telegram")}
            right={
              <Toggle
                label={tr("Полноэкранный режим")}
                on={settings.fullscreen ?? false}
                onChange={(fullscreen) => patchSettings({ fullscreen })}
              />
            }
          />
        )}
        <Row
          label={tr("Экран не гаснет в партии")}
          hint={supportsWakeLock() ? tr("пока открыта записка или ввод сдачи") : tr("не поддерживается на этом устройстве")}
          right={
            <Toggle
              label={tr("Экран не гаснет в партии")}
              on={supportsWakeLock() && (settings.keepAwake ?? false)}
              disabled={!supportsWakeLock()}
              onChange={(keepAwake) => patchSettings({ keepAwake })}
            />
          }
        />
        <HomeScreenRow />
        <Row
          label="Язык"
          right={
            <SegmentedControl<Lang>
              label="Язык интерфейса"
              compact
              value={lang}
              options={LANGS.map((l) => ({ value: l.id, label: l.short, ariaLabel: l.title }))}
              onChange={(language) => patchSettings({ language })}
            />
          }
        />
        <Row
          label={tr("Спрашивать перед «Отменить»")}
          right={
            <Toggle
              label={tr("Спрашивать перед «Отменить»")}
              on={settings.confirmUndo}
              onChange={(confirmUndo) => patchSettings({ confirmUndo })}
            />
          }
        />
        <Row
          label={tr('Отправлять анонимную статистику')}
          hint={tr('без имён и ников — помогает улучшать приложение')}
          right={
            <Toggle
              label={tr('Отправлять анонимную статистику')}
              on={settings.analytics !== false}
              onChange={(analytics) => patchSettings({ analytics })}
            />
          }
        />
      </ListSection>

      <ListSection title={tr("О приложении")}>
        <Row
          label={tr("Что нового")}
          value={settings.seenVersion === APP_VERSION ? APP_VERSION : <Badge tone="accent">{tr("новое")}</Badge>}
          onClick={() => go({ name: 'changelog' })}
        />
        <Row label={tr('QR-код приложения')} hint={tr('показать другу — откроет Klabor сразу')} onClick={() => go({ name: 'appQr' })} />
      </ListSection>

      <ListSection title={tr("Справка")}>
        <Row label={tr("Как вести записку")} onClick={() => go({ name: 'helpHowTo' })} />
        <Row label={tr("Правила деберца и клабора")} onClick={() => go({ name: 'helpRules' })} />
        <Row
          label={tr("Помощник для спорных сдач")}
          hint={tr("как обычно считают и что нажать в приложении")}
          onClick={() => go({ name: 'helpDisputes' })}
        />
        <Row label={tr("Ачивки")} hint={tr("за что дают значки в итогах партии")} onClick={() => go({ name: 'helpAchievements' })} />
        <Row
          label={tr("Написать автору")}
          onClick={() => {
            track('external_link', { target: 'author' });
            openExternal(AUTHOR_LINK);
          }}
        />
      </ListSection>

      <SecondaryButton plain onClick={askReset}>
        {tr("Сбросить настройки")}
      </SecondaryButton>
      {/* Где хранится и версия — мелко в самом низу списка. */}
      <div className="muted small center settings-foot">
        <div>{storageNote(cloud, syncEnabled)}</div>
        {tr("Klabor · версия ")}{APP_VERSION}
        {APP_COMMIT && ` (${APP_COMMIT})`}
      </div>
    </Screen>
  );
}

/** Настройки → Аккаунт: строка «Профиль» (только когда сервер настроен). */
function AccountSection() {
  const go = useStore((s) => s.go);
  const { profile, connection } = useAccount();
  return (
    <ListSection title={tr("Аккаунт")}>
      <Row
        label={tr("Профиль")}
        hint={profile ? fullName(profile) : undefined}
        value={profile ? connectionText(connection) : tr("не выполнен вход")}
        onClick={() => go({ name: 'profile' })}
      />
    </ListSection>
  );
}

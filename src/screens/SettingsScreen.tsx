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
import { setting, useStore, type ToggleSetting } from '../store';
import { openExternal } from '../telegram';
import { AUTHOR_LINK } from '../links';
import { FEATURES } from '../features';
import { track } from '../analytics';
import { THEMES } from '../themes/themes';
import { useSeriesPrefs } from '../components/SeriesBits';
import { hasBackend, useAccount } from '../api';
import { connectionText, fullName } from '../components/Avatar';

/** 09 · Настройки (меню). Вид записки — не здесь: он под глазом на записке (ViewSettingsScreen). */
export function SettingsScreen() {
  const go = useStore((s) => s.go);
  const defaultRules = useStore((s) => s.defaultRules);
  const settings = useStore((s) => s.settings);
  const patchSettings = useStore((s) => s.patchSettings);
  const themeId = useStore((s) => s.themeId);
  const cloud = useStore((s) => s.cloud);
  const syncEnabled = useStore((s) => s.sync.enabled);
  const lang = getLang();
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

      <ListSection title={tr("Приложение")}>
        <Row label={tr("Оформление")} value={themeTitle} onClick={() => go({ name: 'appearance' })} />
        <ToggleRow k="haptics" label={tr("Вибрация при записи")} />
        {FEATURES.voiceInput && <ToggleRow k="voiceInput" label={tr("Голосовой ввод")} hint={tr("кнопка «Сказать сдачу» — диктовка с клавиатуры телефона")} />}
        {supportsFullscreen() && (
          <ToggleRow k="fullscreen" label={tr("Полноэкранный режим")} hint={tr("записка на весь экран, без шапки Telegram")} />
        )}
        <ToggleRow
          k="keepAwake"
          label={tr("Экран не гаснет в партии")}
          hint={supportsWakeLock() ? tr("пока открыта записка или ввод сдачи") : tr("не поддерживается на этом устройстве")}
          unavailable={!supportsWakeLock()}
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
        <ToggleRow k="confirmUndo" label={tr("Спрашивать перед «Отменить»")} />
        <ToggleRow k="analytics" label={tr('Отправлять анонимную статистику')} hint={tr('без имен и ников — помогает улучшать приложение')} />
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

/**
 * Строка-тумблер простой настройки (UNSET_SETTINGS в store/appSettings.ts): подпись, подсказка, переключатель.
 * unavailable — устройство так не умеет: тумблер выключен и не нажимается.
 */
function ToggleRow({ k, label, hint, unavailable = false }: { k: ToggleSetting; label: string; hint?: string; unavailable?: boolean }) {
  const on = useStore((s) => setting(s.settings, k));
  const patchSettings = useStore((s) => s.patchSettings);
  return (
    <Row
      label={label}
      hint={hint}
      right={<Toggle label={label} on={!unavailable && on} disabled={unavailable || undefined} onChange={(value) => patchSettings({ [k]: value })} />}
    />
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

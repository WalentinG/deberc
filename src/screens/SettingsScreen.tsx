import { Badge } from '../components/Chip';
import { Toggle } from '../components/Controls';
import { APP_COMMIT, APP_VERSION } from '../version';
import { ListSection, Row } from '../components/List';
import { Screen, TopBar } from '../components/Screen';
import { presetName } from '../format';
import { useStore } from '../store';
import { notify } from '../telegram';
import { THEMES } from '../themes/themes';
import { MARK_STYLES } from '../components/marks/icons';
import { LEDGER_FORMATS, resolveLedgerView } from '../components/ledgerView';

/** 09 · Настройки (меню). */
export function SettingsScreen() {
  const go = useStore((s) => s.go);
  const defaultRules = useStore((s) => s.defaultRules);
  const settings = useStore((s) => s.settings);
  const patchSettings = useStore((s) => s.patchSettings);
  const themeId = useStore((s) => s.themeId);
  const view = resolveLedgerView(settings);
  const formatTitle = LEDGER_FORMATS.find((f) => f.id === view.format)?.title ?? '';
  const markTitle = view.paper ? 'словами' : (MARK_STYLES.find((m) => m.id === view.markStyle)?.title ?? '');
  const fontTitle = view.paper ? 'рукописный' : view.font.title;
  const themeTitle = THEMES.find((t) => t.id === themeId)?.title ?? THEMES[0]!.title;

  const openRules = () => go({ name: 'rules', scope: 'defaults' });

  return (
    <Screen
      footer={
        <div className="muted small center">
          Deberts Notes · версия {APP_VERSION}
          {APP_COMMIT && ` (${APP_COMMIT})`}
        </div>
      }
    >
      <TopBar title="Настройки" />

      <ListSection title="Игра">
        <Row label="Правила по умолчанию" value={presetName(defaultRules)} onClick={openRules} />
        <Row label="Играем до" value={defaultRules.target} onClick={openRules} />
      </ListSection>

      <ListSection title="Вид записки">
        <Row label="Формат счёта" value={formatTitle} onClick={() => go({ name: 'ledgerFormat' })} />
        <Row label="Значки" value={markTitle} onClick={() => go({ name: 'markStyle' })} />
        <Row label="Шрифт" value={fontTitle} onClick={() => go({ name: 'ledgerFont' })} />
      </ListSection>

      <ListSection title="Приложение">
        <Row label="Оформление" value={themeTitle} onClick={() => go({ name: 'appearance' })} />
        <Row
          label="Вибрация при записи"
          right={<Toggle label="Вибрация при записи" on={settings.haptics} onChange={(haptics) => patchSettings({ haptics })} />}
        />
        <Row
          label="Своя цифровая клавиатура"
          hint="иначе — цифровая клавиатура телефона"
          right={
            <Toggle
              label="Своя цифровая клавиатура"
              on={settings.showKeypad ?? false}
              onChange={(showKeypad) => patchSettings({ showKeypad })}
            />
          }
        />
        {/* TODO: другие языки интерфейса. */}
        <Row label="Язык" value="Русский" onClick={() => notify('Скоро: другие языки')} />
        <Row
          label="Спрашивать перед «Отменить»"
          right={
            <Toggle
              label="Спрашивать перед «Отменить»"
              on={settings.confirmUndo}
              onChange={(confirmUndo) => patchSettings({ confirmUndo })}
            />
          }
        />
      </ListSection>

      <ListSection title="О приложении">
        <Row
          label="Что нового"
          value={settings.seenVersion === APP_VERSION ? APP_VERSION : <Badge tone="accent">новое</Badge>}
          onClick={() => go({ name: 'changelog' })}
        />
      </ListSection>

      {/* TODO: справочные экраны и ссылка на автора. */}
      <ListSection title="Справка">
        <Row label="Как вести записку" onClick={() => notify('Скоро: как вести записку')} />
        <Row label="Правила деберца и клабора" onClick={() => notify('Скоро: правила деберца и клабора')} />
        <Row label="Написать автору" onClick={() => notify('Скоро: написать автору')} />
      </ListSection>
    </Screen>
  );
}

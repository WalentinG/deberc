import { ListSection, Row } from '../components/List';
import { DEALER_STYLES, HAND_ORDERS, handOrder, LEDGER_ALIGNS, LEDGER_FORMATS, resolveLedgerView } from '../components/ledgerView';
import { MARK_STYLES } from '../components/marks/icons';
import { Screen, TopBar } from '../components/Screen';
import { tr } from '../i18n';
import { setting, useStore } from '../store';

/**
 * «Вид записки»: все настройки вида, у каждой строки — свой экран с превью. Открывается только из шторки «Вид»
 * (глаз на записке и на вводе сдачи → шестеренка); в общих настройках этого раздела нет.
 */
export function ViewSettingsScreen() {
  const go = useStore((s) => s.go);
  const settings = useStore((s) => s.settings);
  const view = resolveLedgerView(settings);
  const formatTitle = LEDGER_FORMATS.find((f) => f.id === view.format)?.title ?? '';
  const markTitle = view.paper ? 'словами' : (MARK_STYLES.find((m) => m.id === view.markStyle)?.title ?? '');
  const fontTitle = view.paper ? 'рукописный' : view.font.title;

  return (
    <Screen>
      <TopBar title={tr('Вид записки')} />
      <ListSection>
        {/* Первым — ввод сдачи (за слово и счет над «Записать» — одним экраном с примером); дальше — в том порядке,
            в каком это видно на записке сверху вниз. */}
        <Row
          label={tr('Ввод сдачи')}
          value={tr(setting(settings, 'wordInput') === 'game' ? 'Номером игры' : 'Комбинациями')}
          onClick={() => go({ name: 'wordInput' })}
        />
        <Row
          label="Порядок сдач"
          value={HAND_ORDERS.find((o) => o.id === handOrder(view.newestFirst))?.title}
          onClick={() => go({ name: 'handOrder' })}
        />
        <Row label={tr("Формат счета")} value={formatTitle} onClick={() => go({ name: 'ledgerFormat' })} />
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
    </Screen>
  );
}

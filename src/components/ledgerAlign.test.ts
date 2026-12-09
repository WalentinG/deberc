import { describe, expect, it } from 'vitest';
import { resolveLedgerView } from './ledgerView';

describe('расположение цифр', () => {
  it('по умолчанию слева, неизвестное значение — тоже слева', () => {
    expect(resolveLedgerView({}).align).toBe('left');
    expect(resolveLedgerView({ ledgerAlign: 'diagonal' as never }).align).toBe('left');
  });
  it('зеркально и по центру сохраняются в любом формате', () => {
    for (const ledgerFormat of ['stacked', 'side', 'classic', 'paper', 'symbols']) {
      expect(resolveLedgerView({ ledgerFormat, ledgerAlign: 'mirror' }).align).toBe('mirror');
      expect(resolveLedgerView({ ledgerFormat, ledgerAlign: 'center' }).align).toBe('center');
    }
  });
  it('по умолчанию новые сдачи снизу, кто сдавал — не показываем', () => {
    expect(resolveLedgerView({}).newestFirst).toBe(false);
    expect(resolveLedgerView({}).dealerStyle).toBe('off');
  });
  it('старая настройка showDealer=true превращается в «значком»', () => {
    expect(resolveLedgerView({ showDealer: true }).dealerStyle).toBe('icon');
    expect(resolveLedgerView({ showDealer: true, dealerStyle: 'tint' }).dealerStyle).toBe('tint');
  });
});

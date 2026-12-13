import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { computeMatch } from '../domain/scoring';
import { match } from '../test/builders';
import { Ledger } from './Ledger';
import { DEFAULT_LEDGER_FORMAT, LEDGER_FORMATS, resolveLedgerView } from './ledgerView';

const plain = (n: number) => Array.from({ length: n }, () => ({ playing: 'A' as const, cardsA: 100 }));
const NAMES = ['Петрович', 'Костя', 'Валик', 'Саша'];
const names = (n: number) => Array.from({ length: n }, (_, i) => NAMES[i % 4]!);
const titles = () => [...document.querySelectorAll('.rounds__title')].map((n) => n.textContent);
const rows = () => [...document.querySelectorAll('.rounds__row')].map((r) => [...r.children].map((c) => c.textContent).join(' | '));

describe('формат «По кругам»', () => {
  it('первый в списке форматов, но по умолчанию — прежний', () => {
    expect(LEDGER_FORMATS[0]!.id).toBe('rounds');
    expect(resolveLedgerView({}).format).toBe(DEFAULT_LEDGER_FORMAT);
    expect(resolveLedgerView({ ledgerFormat: 'нет такого' }).format).toBe(DEFAULT_LEDGER_FORMAT);
  });

  it('сдачи по кругам: номер, кто сдавал, прибавка каждой пары; следующая сдача — в своем круге', () => {
    const m = match(plain(5));
    render(<Ledger match={m} state={computeMatch(m)} markStyle="words" format="rounds" dealerNames={names(5)} next={{ dealer: 'B', player: 'Костя' }} />);
    expect(titles()).toEqual(['Круг 1', 'Круг 2']);
    expect(rows()).toEqual(['1 | Петрович | +100 | +62', '2 | Костя | +100 | +62', '3 | Валик | +100 | +62', '4 | Саша | +100 | +62', '5 | Петрович | +100 | +62', '6 | Костя | — | —']);
  });

  it('новые сверху: сначала последний круг и следующая сдача', () => {
    const m = match(plain(5));
    render(<Ledger match={m} state={computeMatch(m)} markStyle="words" format="rounds" dealerNames={names(5)} newestFirst next={{ dealer: 'B' }} />);
    expect(titles()).toEqual(['Круг 2', 'Круг 1']);
    expect(rows().map((r) => r.split(' | ')[0])).toEqual(['6', '5', '4', '3', '2', '1']);
    expect(rows()[0]).toBe('6 | Вы | — | —');
    // Справа от имени сдающего — значок сдачи карт.
    expect(document.querySelector('.rounds__row--next .rounds__who svg')).toBeTruthy();
  });

  it('нажатие на сдачу — исправить, на следующую — записать', async () => {
    const m = match(plain(2));
    const onRowClick = vi.fn();
    const onNext = vi.fn();
    render(<Ledger match={m} state={computeMatch(m)} markStyle="words" format="rounds" dealerNames={names(2)} onRowClick={onRowClick} next={{ dealer: 'A', onClick: onNext }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Сдача 2, исправить' }));
    expect(onRowClick.mock.calls[0]![0].index).toBe(1);
    await userEvent.click(screen.getByRole('button', { name: 'Сдача 3 — записать' }));
    expect(onNext).toHaveBeenCalled();
  });

  it('только последняя сдача — без заголовков кругов', () => {
    const m = match(plain(6));
    render(<Ledger match={m} state={computeMatch(m)} markStyle="words" format="rounds" dealerNames={names(6)} onlyLast next={{ dealer: 'A' }} />);
    expect(titles()).toEqual([]);
    expect(rows()).toEqual(['6 | Костя | +100 | +62']);
  });
});

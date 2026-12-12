import { useState, type ReactNode } from 'react';
import { tr } from '../i18n';
import { useStore } from '../store';
import { systemScheme } from '../telegram';
import { PREVIEW_TOKENS, resolveScheme, tokensStyle } from '../themes/themes';
import { SegmentedControl } from './SegmentedControl';

/**
 * Превью в настройках — одинаково на всех экранах: вверху «Светлая | Тёмная» (открывается в схеме приложения),
 * под ним липкое превью в токенах выбранной схемы. Сами настройки — ниже, под превью.
 */
export function PreviewFrame({
  children,
  className = '',
  testId,
  sticky = true,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
  /** Липкое превью (по умолчанию); высокое — не липнет, чтобы настройки под ним были видны. */
  sticky?: boolean;
}) {
  const colorScheme = useStore((s) => s.settings.colorScheme);
  const [scheme, setScheme] = useState<'light' | 'dark'>(() => resolveScheme(colorScheme, systemScheme()));
  return (
    <div className={sticky ? 'preview-sticky' : 'preview-block'}>
      <SegmentedControl<'light' | 'dark'>
        label={tr('Тема превью')}
        value={scheme}
        options={[
          { value: 'light', label: tr('Светлая') },
          { value: 'dark', label: tr('Тёмная') },
        ]}
        onChange={setScheme}
      />
      <div className={`preview-area ${className}`.trim()} style={tokensStyle(PREVIEW_TOKENS[scheme])} data-testid={testId}>
        {children}
      </div>
    </div>
  );
}

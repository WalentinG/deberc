import { useState } from 'react';
import { LinkButton, SoftButton } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { tr } from '../../i18n';

/** Голосовой ввод сдачи: кнопка «Сказать сдачу» → поле для диктовки с клавиатуры телефона → onApply(фраза). */
export function VoiceInput({ onApply }: { onApply: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');

  if (!open) {
    return (
      <SoftButton
        onClick={() => {
          setText('');
          setOpen(true);
        }}
      >
        <span className="row-flex" style={{ gap: 8, justifyContent: 'center' }}>
          <Icon name="mic" size={20} />
          {tr('Сказать сдачу')}
        </span>
      </SoftButton>
    );
  }
  return (
    <form
      className="card panel"
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        onApply(text);
      }}
    >
      <label className="label" htmlFor="voice-text">
        {tr('Скажите сдачу')}
      </label>
      <input
        id="voice-text"
        className="voice-input"
        type="text"
        autoFocus
        enterKeyHint="done"
        autoComplete="off"
        placeholder={tr('мы сто двенадцать терц')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="muted small">
        {tr('Нажмите микрофон на клавиатуре телефона и скажите, например: «мы сто двенадцать терц» или «вы пятьдесят шесть бэйт».')}
      </div>
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <LinkButton type="button" onClick={() => setOpen(false)}>
          {tr('Отмена')}
        </LinkButton>
        <SoftButton type="submit">{tr('Готово')}</SoftButton>
      </div>
    </form>
  );
}

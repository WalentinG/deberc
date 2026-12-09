import { useState } from 'react';
import { Icon } from '../components/Icon';
import { ListSection, Row } from '../components/List';
import { Screen, TopBar } from '../components/Screen';
import { HOUSE_RULES_NOTE, HOW_TO, RULES_REFERENCE, type HelpSection } from '../help/content';
import { DISPUTES } from '../help/disputes';
import { loc, tr } from '../i18n';
import { useStore } from '../store';

// Справка (Настройки → Справка): как вести записку, правила игры, помощник для спорных сдач.
// Тексты — в src/help/, экраны их только показывают.

function Sections({ sections }: { sections: HelpSection[] }) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.title.ru} className="help">
          <div className="label">{loc(section.title)}</div>
          <ul className="card help__list">
            {section.items.map((item) => (
              <li key={item.ru}>{loc(item)}</li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Как записать сдачу в приложении. */
export function HowToScreen() {
  const go = useStore((s) => s.go);
  return (
    <Screen>
      <TopBar title={tr('Как вести записку')} />
      <Sections sections={HOW_TO} />
      <ListSection>
        <Row label={tr('Помощник для спорных сдач')} onClick={() => go({ name: 'helpDisputes' })} />
      </ListSection>
    </Screen>
  );
}

/** Короткий справочник правил. */
export function RulesHelpScreen() {
  const go = useStore((s) => s.go);
  return (
    <Screen>
      <TopBar title={tr('Правила деберца и клабора')} />
      <Sections sections={RULES_REFERENCE} />
      <div className="muted small">{loc(HOUSE_RULES_NOTE)}</div>
      <ListSection>
        <Row
          label={tr('Правила по умолчанию')}
          hint={tr('штрафы, сотня, «Партия!» — для новых партий')}
          onClick={() => go({ name: 'rules', scope: 'defaults' })}
        />
        <Row label={tr('Помощник для спорных сдач')} onClick={() => go({ name: 'helpDisputes' })} />
      </ListSection>
    </Screen>
  );
}

/** Помощник для спорных сдач: вопрос → как обычно считают и что нажать в приложении. */
export function DisputesScreen() {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <Screen>
      <TopBar title={tr('Спорные сдачи')} />
      <div className="muted small">{loc(HOUSE_RULES_NOTE)}</div>
      <div className="card list">
        {DISPUTES.map((d) => {
          const open = d.id === openId;
          return (
            <div key={d.id} className="faq">
              <button
                className="list-row"
                aria-expanded={open}
                aria-controls={`faq-${d.id}`}
                onClick={() => setOpenId(open ? null : d.id)}
              >
                <span className="list-row__text">{loc(d.question)}</span>
                <span className={open ? 'list-row__chevron faq__chevron faq__chevron--open' : 'list-row__chevron faq__chevron'}>
                  <Icon name="chevron" size={18} />
                </span>
              </button>
              {open && (
                <div className="faq__answer" id={`faq-${d.id}`}>
                  <p>{loc(d.answer)}</p>
                  {d.inApp && (
                    <p>
                      <span className="label">{tr('В приложении')}</span>
                      {loc(d.inApp)}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Screen>
  );
}

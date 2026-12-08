import { useState } from 'react';
import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Stepper, Toggle } from '../components/Controls';
import { ListSection, Row } from '../components/List';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { DEFAULT_PRESET, RULE_PRESETS, findPreset, setBurn, setTarget } from '../domain/rules';
import type { Rules } from '../domain/types';
import { useStore } from '../store';

const TARGETS = [301, 501, 1001];
const penalty = (n: number) => `−${n}`;

/** Пометка у настроек, которые нарисованы по макету, но ещё не влияют на подсчёт. */
const SOON = <Badge>скоро</Badge>;

/**
 * 03 · Правила игры: пресеты и тонкая настройка.
 *
 * Работают только пункты, которые уже есть в `Rules` (src/domain/types.ts): цель партии, сгорание,
 * штраф за бэйты и с какого бэйта, штраф за лыжу. Остальные пункты — заглушки с пометкой «скоро»:
 * они показывают, как приложение считает сейчас, и выключены. Чтобы оживить пункт, нужно добавить
 * поле в `Rules`, учесть его в scoring.ts (с тестом) и описать в docs/RULES.md.
 */
export function RulesScreen({ scope }: { scope: 'draft' | 'defaults' }) {
  const stored = useStore((s) => (scope === 'draft' ? s.draft?.rules : s.defaultRules) ?? s.defaultRules);
  const patchDraft = useStore((s) => s.patchDraft);
  const setDefaultRules = useStore((s) => s.setDefaultRules);
  const back = useStore((s) => s.back);

  // Правим копию; в стор она попадает только по «Сохранить».
  const [rules, setRules] = useState<Rules>(stored);
  const preset = findPreset(rules);

  const save = () => {
    if (scope === 'draft') patchDraft({ rules });
    else setDefaultRules(rules);
    back();
  };

  const nextTarget = () => {
    const i = TARGETS.indexOf(rules.target);
    setRules(setTarget(rules, TARGETS[(i + 1) % TARGETS.length]!));
  };

  return (
    <Screen footer={<PrimaryButton onClick={save}>Сохранить</PrimaryButton>}>
      <TopBar
        title={scope === 'draft' ? 'Правила игры' : 'Правила по умолчанию'}
        right={
          <LinkButton small onClick={() => setRules({ ...DEFAULT_PRESET.rules })}>
            Сброс
          </LinkButton>
        }
      />

      <SegmentedControl
        label="Пресет правил"
        value={preset?.shortTitle ?? 'Свои'}
        options={[
          { value: 'Клабор', label: 'Клабор' },
          { value: 'Харьков', label: 'Харьков' },
          // TODO: пресета «Классика» пока нет в src/domain/rules.ts.
          { value: 'Классика', label: 'Классика', disabled: true },
          { value: 'Свои', label: 'Свои', disabled: preset !== null },
        ]}
        onChange={(title) => {
          const p = RULE_PRESETS.find((x) => x.shortTitle === title);
          if (p) setRules({ ...p.rules });
        }}
      />
      <div className="muted small">Пресет заполняет всё сразу. Измените любой пункт — пресет станет «Свои».</div>

      <ListSection title="Партия">
        {/* TODO: выбор своего числа; пока по нажатию перебираем 301 → 501 → 1001. */}
        <Row label="Играем до" value={<b style={{ color: 'var(--dn-accent)' }}>{rules.target}</b>} onClick={nextTarget} />
        <Row
          label={`Сгорание на ровно ${rules.target - 1}`}
          hint="счёт команды обнуляется"
          right={<Toggle label="Сгорание" on={rules.burnAt !== null} onChange={(on) => setRules(setBurn(rules, on))} />}
        />
        {/* TODO: досрочное «Партия!» — нет в домене. */}
        <Row
          label="Можно закрыть досрочно"
          hint="«Партия!» до конца сдачи"
          value={SOON}
          right={<Toggle label="Можно закрыть досрочно" on={false} disabled />}
        />
      </ListSection>

      <ListSection title="Бэйт (болт) — играющие набрали меньше">
        <Row
          label="Штраф за бэйты"
          right={
            <Stepper
              label="Штраф за бэйты"
              value={rules.baitPenalty}
              format={penalty}
              step={50}
              min={0}
              max={500}
              onChange={(baitPenalty) => setRules({ ...rules, baitPenalty })}
            />
          }
        />
        <Row
          label="Срабатывает на"
          hint="считаются за всю партию, не подряд"
          right={
            <Stepper
              label="На каком бэйте штраф"
              value={rules.baitPenaltyFrom}
              format={(n) => `${n}-м`}
              step={1}
              min={1}
              max={9}
              onChange={(baitPenaltyFrom) => setRules({ ...rules, baitPenaltyFrom })}
            />
          }
        />
        {/* TODO: сейчас в домене всегда «да» — сделать настройкой. */}
        <Row
          label="Каждый следующий тоже"
          hint={`дальше — ещё по −${rules.baitPenalty}`}
          value={SOON}
          right={<Toggle label="Каждый следующий тоже" on disabled />}
        />
      </ListSection>

      {/* TODO: вариант «Вистующие» — нет в домене, сейчас висяк забирает победитель следующей сдачи. */}
      <div className="label row-flex">Висяк — очки поровну, забирает {SOON}</div>
      <SegmentedControl
        label="Кто забирает висяк"
        value="next"
        options={[
          { value: 'next', label: 'Победитель след. сдачи' },
          { value: 'defenders', label: 'Вистующие', disabled: true },
        ]}
        onChange={() => {}}
      />

      <ListSection title="Лыжа — ни одной взятки">
        <Row
          label="Штраф"
          right={
            <Stepper
              label="Штраф за лыжу"
              value={rules.skiPenalty}
              format={penalty}
              step={50}
              min={0}
              max={500}
              onChange={(skiPenalty) => setRules({ ...rules, skiPenalty })}
            />
          }
        />
      </ListSection>

      {/* TODO: варианты беллы — нет в домене; сейчас беллу записывают той команде, которую выбрали при вводе. */}
      <div className="label row-flex">Белла — козырные К + Д, 20 очков {SOON}</div>
      <SegmentedControl
        label="Кому белла"
        value="taken"
        options={[
          { value: 'declared', label: 'Объявившим', disabled: true },
          { value: 'taken', label: 'Взявшим взятку' },
          { value: 'strict', label: 'Строгач', disabled: true },
        ]}
        onChange={() => {}}
      />
      <div className="muted small">
        Клабор: 20 очков тем, кто забрал взятку с беллой. Строгач — нужно взять обе карты.
      </div>

      {/* TODO: все три пункта — заглушки; первый показывает текущее поведение домена. */}
      <ListSection title={<span className="row-flex">Комбинации {SOON}</span>}>
        <Row
          label="Только если взяли взятку"
          hint="терц и полтина без взятки не пишутся"
          right={<Toggle label="Комбинации только со взяткой" on disabled />}
        />
        <Row label="Сотня — 5 подряд" right={<Toggle label="Сотня — 5 подряд" on={false} disabled />} />
        <Row
          label="Клабор / деберц = победа"
          hint="6 подряд с туза сразу при сдаче"
          right={<Toggle label="Клабор / деберц = победа" on={false} disabled />}
        />
      </ListSection>

      {/* TODO: ручные штрафы — нет ни в домене, ни во вводе сдачи (кнопка «Штраф»). */}
      <ListSection title={<span className="row-flex">Штрафы (вводятся вручную) {SOON}</span>}>
        <Row
          label="Ренонс — не в масть"
          right={<Stepper label="Штраф за ренонс" value={100} format={penalty} step={50} min={0} max={500} disabled />}
        />
        <Row
          label="Не дал на срез"
          right={<Stepper label="Штраф за срез" value={100} format={penalty} step={50} min={0} max={500} disabled />}
        />
      </ListSection>
    </Screen>
  );
}

import { tr } from '../i18n';
import { useState } from 'react';
import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Stepper, Toggle } from '../components/Controls';
import { ListSection, Row } from '../components/List';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { DEFAULT_PRESET, RULE_PRESETS, applyPreset, findPreset, setTarget } from '../domain/rules';
import { RULE_DEFAULTS, type Rules } from '../domain/types';
import { useStore } from '../store';

const TARGETS = [301, 501, 1001];
const penalty = (n: number) => `−${n}`;

/** Пометка у настроек, которые нарисованы по макету, но ещё не влияют на подсчёт. */
const SOON = <Badge>{tr("скоро")}</Badge>;

/**
 * 03 · Правила игры: пресеты и тонкая настройка.
 *
 * Работают только пункты, которые уже есть в `Rules` (src/domain/types.ts): цель партии,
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
    <Screen footer={<PrimaryButton onClick={save}>{tr("Сохранить")}</PrimaryButton>}>
      <TopBar
        title={scope === 'draft' ? tr('Правила игры') : tr('Правила по умолчанию')}
        right={
          <LinkButton small onClick={() => setRules({ ...DEFAULT_PRESET.rules })}>
            {tr("Сброс")}
          </LinkButton>
        }
      />

      <SegmentedControl
        label={tr("Пресет правил")}
        value={preset?.shortTitle ?? tr('Свои')}
        options={[
          { value: 'Клабор', label: tr('Клабор') },
          { value: 'Харьков', label: tr('Харьков') },
          // TODO: пресета «Классика» пока нет в src/domain/rules.ts.
          { value: 'Классика', label: tr('Классика'), disabled: true },
          { value: 'Свои', label: tr('Свои'), disabled: preset !== null },
        ]}
        onChange={(title) => {
          const p = RULE_PRESETS.find((x) => x.shortTitle === title);
          if (p) setRules(applyPreset(rules, p));
        }}
      />
      <div className="muted small">{tr("Пресет заполняет всё сразу. Измените любой пункт — пресет станет «Свои».")}</div>

      <ListSection title={tr("Партия")}>
        {/* TODO: выбор своего числа; пока по нажатию перебираем 301 → 501 → 1001. */}
        <Row label={tr("Играем до")} value={<b style={{ color: 'var(--dn-accent)' }}>{rules.target}</b>} onClick={nextTarget} />
        <Row
          label={tr("Можно закрыть досрочно")}
          hint={tr("«Партия!» до конца сдачи")}
          right={
            <Toggle
              label={tr("Можно закрыть досрочно")}
              on={rules.allowClosing ?? RULE_DEFAULTS.allowClosing}
              onChange={(allowClosing) => setRules({ ...rules, allowClosing })}
            />
          }
        />
      </ListSection>

      <ListSection title={tr("Бэйт (болт) — играющие набрали меньше")}>
        <Row
          label={tr("Штраф за бэйты")}
          right={
            <Stepper
              label={tr("Штраф за бэйты")}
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
          label={tr("Срабатывает на")}
          hint={tr("считаются за всю партию, не подряд")}
          right={
            <Stepper
              label={tr("На каком бэйте штраф")}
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
          label={tr("Каждый следующий тоже")}
          hint={tr(`дальше — ещё по −${rules.baitPenalty}`)}
          value={SOON}
          right={<Toggle label={tr("Каждый следующий тоже")} on disabled />}
        />
      </ListSection>

      {/* TODO: вариант «Вистующие» — нет в домене (hanging.ts). */}
      <div className="label row-flex">{tr('Висяк — очки поровну, забирает ')}{SOON}</div>
      <div className="muted small">
        {tr('Пара с висяком обязана играть следующую сдачу: сыграли — забирают висяк, бэйт — он уходит соперникам.')}
      </div>
      <SegmentedControl
        label={tr("Кто забирает висяк")}
        value="next"
        options={[
          { value: 'next', label: tr('Сама пара в след. сдаче') },
          { value: 'defenders', label: tr('Вистующие'), disabled: true },
        ]}
        onChange={() => {}}
      />

      <ListSection title={tr("Лыжа — ни одной взятки")}>
        <Row
          label={tr("Штраф")}
          right={
            <Stepper
              label={tr("Штраф за лыжу")}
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
      <div className="label row-flex">{tr("Белла — козырные К + Д, 20 очков ")}{SOON}</div>
      <SegmentedControl
        label={tr("Кому белла")}
        value="taken"
        options={[
          { value: 'declared', label: tr('Объявившим'), disabled: true },
          { value: 'taken', label: tr('Взявшим взятку') },
          { value: 'strict', label: tr('Строгач'), disabled: true },
        ]}
        onChange={() => {}}
      />
      <div className="muted small">
        {tr("Клабор: 20 очков тем, кто забрал взятку с беллой. Строгач — нужно взять обе карты.")}
      </div>

      <ListSection title={tr("Комбинации")}>
        {/* TODO: сейчас в домене всегда «да» — сделать настройкой. */}
        <Row
          label={tr("Только если взяли взятку")}
          hint={tr("терц и полтина без взятки не пишутся")}
          value={SOON}
          right={<Toggle label={tr("Комбинации только со взяткой")} on disabled />}
        />
        <Row
          label={tr("Сотня — 5 подряд, 100")}
          right={
            <Toggle
              label={tr("Сотня — 5 подряд")}
              on={rules.hundred ?? RULE_DEFAULTS.hundred}
              onChange={(hundred) => setRules({ ...rules, hundred })}
            />
          }
        />
        {/* TODO: клабор/деберц как мгновенная победа — нет в домене. */}
        <Row
          label={tr("Клабор / деберц = победа")}
          hint={tr("6 подряд с туза сразу при сдаче")}
          value={SOON}
          right={<Toggle label={tr("Клабор / деберц = победа")} on={false} disabled />}
        />
      </ListSection>

      <ListSection title={tr("Штраф (кнопка «Штраф» при вводе сдачи)")}>
        <Row
          label={tr("По умолчанию")}
          hint={tr("ренонс, не дал на срез и т.п.")}
          right={
            <Stepper
              label={tr("Штраф по умолчанию")}
              value={rules.manualPenalty ?? RULE_DEFAULTS.manualPenalty}
              format={penalty}
              step={50}
              min={50}
              max={1000}
              onChange={(manualPenalty) => setRules({ ...rules, manualPenalty })}
            />
          }
        />
        <Row
          label={tr("После штрафа пересдаёт")}
          right={
            <SegmentedControl<'same' | 'next'>
              label={tr("Кто пересдаёт после штрафа")}
              value={rules.penaltyRedeal ?? RULE_DEFAULTS.penaltyRedeal}
              options={[
                { value: 'same', label: tr('тот же') },
                { value: 'next', label: tr('следующий') },
              ]}
              onChange={(penaltyRedeal) => setRules({ ...rules, penaltyRedeal })}
            />
          }
        />
        <Row
          label={tr("Можно записать и сдачу")}
          hint={tr("иначе штраф и пересдача")}
          right={
            <Toggle
              label={tr("Можно записать и сдачу")}
              on={rules.penaltyWithScore ?? RULE_DEFAULTS.penaltyWithScore}
              onChange={(penaltyWithScore) => setRules({ ...rules, penaltyWithScore })}
            />
          }
        />
      </ListSection>
    </Screen>
  );
}

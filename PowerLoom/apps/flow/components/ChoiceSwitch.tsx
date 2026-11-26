"use client";

interface ChoiceSwitchProps<Choice extends string> {
  /** The group's name for a screen reader. */
  label: string;
  /** What hovering the switch says. */
  title: string;
  choices: readonly Choice[];
  labels: Readonly<Record<Choice, string>>;
  current: Choice;
  disabled?: boolean;
  className?: string;
  /** Called only for a choice other than the current one, so a default left unsaved stays unsaved. */
  onChoose(choice: Choice): void;
}

// The canvas's small pill switch, first made for the flow's Ask | Auto (its class names): the current choice is lit.
export function ChoiceSwitch<Choice extends string>({ label, title, choices, labels, current, disabled, className, onChoose }: ChoiceSwitchProps<Choice>) {
  const choose = (choice: Choice) => {
    if (choice !== current) {
      onChoose(choice);
    }
  };

  return (
    <div className={`approval-switch nodrag${className ? ` ${className}` : ""}`} role="group" aria-label={label} title={title}>
      {choices.map((choice) => (
        <button key={choice} type="button" className={`approval-option${choice === current ? " active" : ""}`} aria-pressed={choice === current} disabled={disabled} onClick={() => choose(choice)}>
          {labels[choice]}
        </button>
      ))}
    </div>
  );
}

interface ChoiceBarProps<T extends string> {
  legend: string;
  name: string;
  choices: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}

/** 一覧の見せ方を 1 つ選ぶ */
export function ChoiceBar<T extends string>(props: ChoiceBarProps<T>) {
  const { legend, name, choices, value, onChange } = props;
  return (
    <fieldset className="choices">
      <legend className="visually-hidden">{legend}</legend>
      {(Object.keys(choices) as T[]).map((choice) => (
        <label key={choice}>
          <input
            type="radio"
            name={name}
            checked={value === choice}
            onChange={() => onChange(choice)}
          />
          {choices[choice]}
        </label>
      ))}
    </fieldset>
  );
}

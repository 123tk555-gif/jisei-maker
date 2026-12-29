import { useRef, useState, type FormEvent } from 'react';
import { PERSONA_IDS, PERSONA_NAMES, type PersonaId } from '../../shared/personas';
import { countCharacters, WORRY_MAX_LENGTH, type GenerateRequest } from '../../shared/schema';

const EXAMPLES = [
  '寝坊して遅刻した',
  'ダイエット中にラーメンを食べた',
  '会議中に居眠りした',
  '傘を電車に忘れた',
];

const TONES: Record<PersonaId, string> = {
  nobunaga: '豪快・強気',
  hideyoshi: '陽気・名古屋弁',
  ieyasu: '忍耐・教訓',
  ryoma: '前向き・土佐弁',
  saigo: 'おおらか・薩摩弁',
  basho: '風流・五七五',
  hokusai: '短気・べらんめえ',
  murasaki: '古風・おしとやか',
  sei: 'をかし・毒舌',
};

interface VerseFormProps {
  isComposing: boolean;
  /** 句を載せている間など、頼ませないとき */
  disabled: boolean;
  onSubmit: (request: GenerateRequest) => void;
}

/** 出来事と人物を入れる欄 */
export function VerseForm({ isComposing, disabled, onSubmit }: VerseFormProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [personaId, setPersonaId] = useState<PersonaId>('nobunaga');
  const [problem, setProblem] = useState('');

  const worry = text.trim();
  const length = countCharacters(worry);

  const change = (value: string) => {
    // 貼り付けた文に混ざるタブなどは、サーバーが断るので空白にする
    setText(value.replace(/[\p{Cc}\u2028\u2029]/gu, ' '));
    setProblem('');
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isComposing || disabled) return;
    if (length === 0 || length > WORRY_MAX_LENGTH) {
      setProblem(
        length === 0
          ? '今日の出来事を入れてください。'
          : `${WORRY_MAX_LENGTH} 文字までにしてください（今は ${length} 文字）。`,
      );
      inputRef.current?.focus();
      return;
    }
    // スマートフォンのキーボードを閉じ、結果が見えるようにする
    inputRef.current?.blur();
    onSubmit({ worry, personaId });
  };

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="worry">今日の出来事</label>
      <input
        ref={inputRef}
        id="worry"
        type="text"
        autoComplete="off"
        enterKeyHint="go"
        placeholder="例：寝坊して遅刻した"
        value={text}
        aria-invalid={problem !== ''}
        aria-describedby="worry-note worry-problem"
        onChange={(event) => change(event.target.value)}
      />
      <p id="worry-problem" className="problem">
        {problem}
      </p>
      <p id="worry-note" className="note">
        {WORRY_MAX_LENGTH} 文字まで（今は {length} 文字）。個人名や秘密は書かないでください。入力は
        Google の AI に送られます。
      </p>
      <div className="examples" role="group" aria-label="入力の例">
        {EXAMPLES.map((example) => (
          <button key={example} type="button" className="chip" onClick={() => change(example)}>
            {example}
          </button>
        ))}
      </div>

      <fieldset>
        <legend>誰に詠んでもらう？</legend>
        <div className="personas">
          {PERSONA_IDS.map((id) => (
            <label key={id} className="persona">
              <input
                type="radio"
                name="persona"
                value={id}
                checked={personaId === id}
                onChange={() => setPersonaId(id)}
              />
              <span>
                <strong>{PERSONA_NAMES[id]}</strong>
                <small>{TONES[id]}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <button type="submit" className="primary" disabled={isComposing || disabled}>
        {isComposing ? '詠んでいます…' : '一句詠む'}
      </button>
    </form>
  );
}

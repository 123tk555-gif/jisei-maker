/** 相談先。番号は厚生労働省「まもろうよ こころ」で確かめた（2026 年 12 月 26 日） */
const LINES = [
  { name: '#いのちSOS', number: '0120-061-338', note: '24 時間・無料' },
  {
    name: 'よりそいホットライン',
    number: '0120-279-338',
    note: '24 時間・無料。福島県からは 0120-279-226',
  },
];

const callLink = (number: string) => <a href={`tel:${number.replaceAll('-', '')}`}>{number}</a>;

/** 句を作れず、深刻な悩みかどうかを見分けられなかったときに添える */
export function HelplineNote() {
  const { name, number, note } = LINES[0]!;
  return (
    <p className="note">
      もし今つらいなら、{name}：{callLink(number)}（{note}）
    </p>
  );
}

export function Helplines() {
  return (
    <>
      <ul>
        {LINES.map(({ name, number, note }) => (
          <li key={number}>
            {name}：{callLink(number)}（{note}）
          </li>
        ))}
        <li>
          ほかの相談先（SNS での相談など）：
          <a href="https://www.mhlw.go.jp/mamorouyokokoro/" target="_blank" rel="noreferrer">
            厚生労働省「まもろうよ こころ」
          </a>
        </li>
      </ul>
      <p>命の危険が迫っているときは、119 番か 110 番に電話してください。</p>
    </>
  );
}

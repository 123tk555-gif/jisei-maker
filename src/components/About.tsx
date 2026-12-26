import { Helplines } from './Helplines';

export function About() {
  return (
    <details className="about">
      <summary>このアプリについて</summary>
      <h2>創作です</h2>
      <p>
        句や名言は、AI が人物の口調をまねて作った創作（パロディ）で、本人の言葉ではありません。顔も
        AI が描いたオリジナルのイラストで、肖像画や写真は使っていません。絵には、AI
        で作ったことを示す、目に見えない印（SynthID）が入ります。
      </p>
      <h2>入力の扱い</h2>
      <p>
        入れた出来事は、句を作るために Google の
        AI（Gemini）に送ります。できた句は、顔を描くために、もう一度 Google の AI
        に送ります。このアプリのサーバーには、出来事・句・絵を保存しません。Google
        の側では、不正な利用を見つけるため、一定の期間残ることがあります。
      </p>
      <h2>つらいときは</h2>
      <Helplines />
      <h2>使った字体</h2>
      <ul>
        <li>
          <a href="https://github.com/Kinutafontfactory/Yuji">Yuji Syuku</a>（
          <a href="/licenses/yuji-syuku.txt">SIL Open Font License 1.1</a>）
        </li>
        <li>
          <a href="https://github.com/fontdasu/ShipporiMincho">しっぽり明朝</a>（
          <a href="/licenses/shippori-mincho.txt">SIL Open Font License 1.1</a>）
        </li>
      </ul>
    </details>
  );
}

import { Helplines } from './Helplines';

export function About({ onOpenMine }: { onOpenMine: () => void }) {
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
        に送ります。ギャラリーに載せないかぎり、このアプリのサーバーには、出来事・句・絵を保存しません。Google
        の側では、不正な利用を見つけるため、一定の期間残ることがあります。
      </p>
      <h2>ギャラリー</h2>
      <p>
        載せた句は、URL
        を知っている人のだれからも見えます。だれかを傷つける内容や個人情報は載せないでください。不適切な句は、管理者が消すことがあります。
      </p>
      <p>
        載せると、句・人物・表情・日時・呼び名・顔の絵を保存します。出来事は、「出来事も見せる」を選んだときだけ保存します。取り下げたときと管理者が消したときに、中身ごと消します。提出の確認が終わったら、すべて消します。
      </p>
      <p>
        あっぱれや通報を 1 人 1 回にするため、ブラウザに Cookie（でたらめな番号）を置きます。番号と
        IP アドレスは、元に戻せない形に変えて使います。IP
        アドレスのほうは、使いすぎを防ぐためのもので、およそ 1 日で消します。
      </p>
      <button type="button" onClick={onOpenMine}>
        自分が載せた句を見る
      </button>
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

import { useEffect, useRef } from 'react';
import { About } from './components/About';
import { Helplines } from './components/Helplines';
import { Scroll } from './components/Scroll';
import { VerseForm } from './components/VerseForm';
import { useVerse, type Portrait } from './useVerse';

export function App() {
  const { result, isComposing, error, compose, drawPortrait } = useVerse();
  const headingRef = useRef<HTMLHeadingElement>(null);

  /** 顔が届いただけでは変わらず、新しい句か案内が届いたときに変わる */
  const arrival = result?.kind === 'ku' ? result.verse : result;
  useEffect(() => {
    if (!arrival) return;
    // 次の出来事を書いている途中なら、じゃまをしない。ただし相談の案内は、見落とさないよう必ず見せる
    const isTyping = document.activeElement?.id === 'worry';
    if (isTyping && !('kind' in arrival)) return;
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: 'start' });
  }, [arrival]);

  let progress = '';
  if (isComposing) progress = '句を詠んでいます…';
  else if (result && !error) {
    progress = result.kind === 'ku' ? '句ができました。' : 'ご案内があります。';
  }

  return (
    <>
      <main>
        <header>
          <h1>歴史的「辞世の句・名言」メーカー</h1>
          <p>今日の失敗や悩みを、歴史上の人物風の重々しい一句に変えます。</p>
          <p className="note">18 歳以上の受講生向けのアプリです。</p>
        </header>

        <VerseForm isComposing={isComposing} onSubmit={(request) => void compose(request)} />

        {result?.kind === 'ku' && (
          <section className="result" aria-labelledby="result-heading">
            <h2 id="result-heading" ref={headingRef} tabIndex={-1}>
              詠み上げた一句
            </h2>
            <Scroll
              personaId={result.verse.personaId}
              lines={result.verse.lines}
              face={result.portrait.status === 'done' ? result.portrait.face : null}
            />
            <p role="status">{describePortrait(result.portrait)}</p>
            {result.portrait.status === 'failed' && result.portrait.canRetry && (
              <button type="button" onClick={() => void drawPortrait(result.verse)}>
                顔をもう一度描く
              </button>
            )}
            <button
              type="button"
              className="primary"
              disabled={isComposing}
              onClick={() => {
                const { worry, personaId, lines } = result.verse;
                void compose({ worry, personaId, previousLines: lines });
              }}
            >
              もう一句
            </button>
          </section>
        )}

        {result?.kind === 'care' && (
          <section className="care" aria-labelledby="care-heading">
            <h2 id="care-heading" ref={headingRef} tabIndex={-1}>
              つらい気持ちを抱えていませんか
            </h2>
            <p>
              書いてくださって、ありがとうございます。大切なことかもしれないので、句にはしませんでした。もし今つらいなら、ひとりで抱えずに、話を聞いてくれる人や窓口を頼ってください。
            </p>
            <Helplines />
            <p className="note">
              そうでなければ、行きちがいをお許しください。別の書き方で、もう一度お試しください。
            </p>
          </section>
        )}

        <div className="notice">
          {/* 詠み終わったことは見れば分かるので、読み上げだけにする */}
          <p role="status" className={isComposing ? undefined : 'visually-hidden'}>
            {progress}
          </p>
          <p role="alert">{error}</p>
        </div>
      </main>
      <footer>
        <p>AI が作った創作です。実在の人物の発言ではありません。</p>
        <About />
      </footer>
    </>
  );
}

function describePortrait(portrait: Portrait): string {
  switch (portrait.status) {
    case 'resting':
      return '絵師はお休みです。句だけでお楽しみください。';
    case 'drawing':
      return '絵師が顔を描いています…（1 分ほどかかることがあります）';
    case 'done':
      return '顔が入りました。';
    case 'failed':
      return portrait.message;
  }
}

import { useEffect, useRef, useState } from 'react';
import type { GenerateRequest } from '../shared/schema';
import { About } from './components/About';
import { Gallery } from './components/Gallery';
import { HelplineNote, Helplines } from './components/Helplines';
import { MyPosts } from './components/MyPosts';
import { PublishForm } from './components/PublishForm';
import { Scroll } from './components/Scroll';
import { VerseForm } from './components/VerseForm';
import { useGallery } from './useGallery';
import { useVerse, type Portrait } from './useVerse';

type View = 'verse' | 'gallery' | 'mine';

export function App() {
  const [view, setView] = useState<View>('verse');
  const gallery = useGallery();
  const { result, isComposing, error, compose, drawPortrait } = useVerse();
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** 見出しへ移ったことのある結果 */
  const visited = useRef<object | null>(null);

  /** 顔が届いただけでは変わらず、新しい句か案内が届いたときに変わる */
  const arrival: object | null = result?.kind === 'ku' ? result.verse : result;
  useEffect(() => {
    // ほかの画面を開いている間は待ち、戻ったときに移る
    if (!arrival || view !== 'verse' || visited.current === arrival) return;
    visited.current = arrival;
    // 次の出来事を書いている途中なら、じゃまをしない。ただし相談の案内は、見落とさないよう必ず見せる
    const isTyping = document.activeElement?.id === 'worry';
    if (isTyping && !('kind' in arrival)) return;
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: 'start' });
  }, [arrival, view]);

  /** ほかの画面へ移ったときの結果。これと違えば、見ていない結果が届いている */
  const [leftWith, setLeftWith] = useState<object | null>(null);
  const isUnseen = view !== 'verse' && arrival !== leftWith;

  const request = async (verse: GenerateRequest) => {
    // 相談の案内は、ほかの画面を開いていても見落とさないようにする
    if ((await compose(verse)) === 'care') switchTo('verse');
  };

  const [isPublishing, setIsPublishing] = useState(false);
  /** ギャラリーでの操作の結果。画面を切り替えたら消す */
  const [message, setMessage] = useState('');

  const switchTo = (next: View) => {
    setView(next);
    setMessage('');
  };
  const leaveTo = (next: View) => {
    if (view === 'verse') setLeftWith(arrival);
    switchTo(next);
    window.scrollTo({ top: 0 });
  };
  const openGallery = () => {
    void gallery.prepare();
    leaveTo('gallery');
  };
  const openMine = () => {
    leaveTo('mine');
  };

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

        {(gallery.isOpen || view !== 'verse') && (
          <nav aria-label="画面の切り替え">
            <button
              type="button"
              aria-current={view === 'verse' ? 'page' : undefined}
              onClick={() => switchTo('verse')}
            >
              句を詠む
            </button>
            {gallery.isOpen && (
              <button
                type="button"
                aria-current={view === 'gallery' ? 'page' : undefined}
                onClick={openGallery}
              >
                みんなの辞世の句
              </button>
            )}
          </nav>
        )}

        {view === 'gallery' && (
          <section aria-labelledby="gallery-heading">
            <h2 id="gallery-heading" tabIndex={-1} ref={focusOnMount}>
              みんなの辞世の句
            </h2>
            <Gallery
              cheered={gallery.cheered}
              onCheered={gallery.markCheered}
              onMessage={setMessage}
            />
          </section>
        )}
        {view === 'mine' && (
          <section aria-labelledby="mine-heading">
            <h2 id="mine-heading" tabIndex={-1} ref={focusOnMount}>
              自分が載せた句
            </h2>
            <MyPosts onMessage={setMessage} />
          </section>
        )}

        {/* 書きかけの入力と、できた句を残すため、隠すだけにする */}
        <div hidden={view !== 'verse'}>
          <VerseForm
            isComposing={isComposing}
            disabled={isPublishing}
            onSubmit={(verse) => void request(verse)}
          />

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
                disabled={isComposing || isPublishing}
                onClick={() => {
                  const { worry, personaId, lines } = result.verse;
                  void request({ worry, personaId, previousLines: lines });
                }}
              >
                もう一句
              </button>
              {gallery.isOpen && result.verse.galleryToken && (
                <PublishForm
                  key={result.verse.galleryToken}
                  verse={{ ...result.verse, galleryToken: result.verse.galleryToken }}
                  portrait={result.portrait}
                  disabled={isComposing}
                  onSending={setIsPublishing}
                  onPrepare={gallery.prepare}
                  onOpenGallery={openGallery}
                  onOpenMine={openMine}
                />
              )}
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
        </div>

        <div className="notice">
          {/* 詠み終わったことは見れば分かるので、読み上げだけにする */}
          <p role="status" className={isComposing || isUnseen ? undefined : 'visually-hidden'}>
            {progress}
          </p>
          {/* 相談先も、エラーの文と一緒に読み上げさせる */}
          <div role="alert">
            {error && (
              <>
                <p>{error}</p>
                <HelplineNote />
              </>
            )}
          </div>
          {message && <p role="alert">{message}</p>}
        </div>
      </main>
      <footer>
        <p>AI が作った創作です。実在の人物の発言ではありません。</p>
        <About onOpenMine={openMine} />
      </footer>
    </>
  );
}

const focusOnMount = (element: HTMLElement | null) => element?.focus();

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

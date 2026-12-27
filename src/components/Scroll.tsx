import { useEffect, useRef, useState } from 'react';
import { PERSONA_NAMES, type PersonaId } from '../../shared/personas';
import { loadScrollFonts } from '../lib/fonts';
import {
  drawScroll,
  SCROLL_HEIGHT,
  SCROLL_WIDTH,
  scrollText,
  type ScrollContent,
} from '../lib/scroll';
import { buildXPostUrl, canShare, copyImage, saveImage, shareImage } from '../lib/share';

/** 字体をこれより長く待つなら、先に端末の字体で描く */
const FONT_TIMEOUT_MS = 8_000;

interface ScrollProps {
  personaId: PersonaId;
  lines: string[];
  face: HTMLImageElement | null;
}

/** 描き終えた掛け軸。どの中身を描いたものかも覚える */
interface Drawn extends Omit<ScrollProps, 'face'> {
  file: File | null;
  message: string;
}

/** 句と顔を掛け軸として見せ、画像で保存・共有できるようにする */
export function Scroll({ personaId, lines, face }: ScrollProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);

  const [isSharing, setIsSharing] = useState(false);
  /** 共有に失敗した句。待つ間に顔が届いて画像が変わっても、失敗を伝えられるように句で覚える */
  const [unsharedLines, setUnsharedLines] = useState<string[] | null>(null);

  /** X に付ける画像を用意した句と画像。顔が届いて画像が変わっても、同じ句の間は案内を残す */
  const [prepared, setPrepared] = useState<{
    lines: string[];
    file: File;
    isCopied: boolean;
  } | null>(null);

  useEffect(() => {
    let isCurrent = true;

    const draw = async () => {
      const file = await makeImage(canvasRef.current, { personaId, lines, face });
      if (!isCurrent) return;
      setDrawn((previous) => {
        if (file) return { personaId, lines, file, message: '' };
        // 描き直しに失敗しても、同じ句の前の画像があれば、保存できるままにする
        const isSameVerse = previous?.personaId === personaId && previous.lines === lines;
        const oldFile = isSameVerse ? previous.file : null;
        const message = oldFile
          ? '画像を作り直せませんでした。その前の画像は保存できます。'
          : '画像を作れませんでした。画面の写真で残してください。';
        return { personaId, lines, file: oldFile, message };
      });
    };

    const prepare = async () => {
      const fonts = loadScrollFonts(scrollText(personaId, lines)).then(() => true);
      const hasFonts = await Promise.race([fonts, wait(FONT_TIMEOUT_MS)]);
      if (isCurrent) await draw();
      if (hasFonts) return;
      // 遅れて届いた字体で描き直す
      await fonts;
      if (isCurrent) await draw();
    };

    void prepare();
    return () => {
      isCurrent = false;
    };
  }, [personaId, lines, face]);

  /** 顔だけが変わったときは、描き直すまで今の掛け軸を見せ、保存も共有もできるままにする */
  const isVerseDrawn = drawn?.personaId === personaId && drawn.lines === lines;
  const file = isVerseDrawn ? drawn.file : null;
  let message = isVerseDrawn ? drawn.message : '掛け軸を用意しています…';
  if (file && unsharedLines === lines) {
    message = '共有できませんでした。画像を保存してから送ってください。';
  }

  const share = async (target: File) => {
    setUnsharedLines(null);
    setIsSharing(true);
    const isDone = await shareImage(target);
    setIsSharing(false);
    if (!isDone) setUnsharedLines(lines);
  };

  const prepareXPost = async (target: File) => {
    setPrepared({ lines, file: target, isCopied: await copyImage(target) });
  };

  return (
    <section className="scroll" aria-label="できた掛け軸">
      <canvas
        ref={canvasRef}
        width={SCROLL_WIDTH}
        height={SCROLL_HEIGHT}
        aria-hidden="true"
        style={{
          width: '100%',
          maxWidth: 480,
          height: 'auto',
          visibility: isVerseDrawn ? 'visible' : 'hidden',
        }}
      />
      {/* 掛け軸ができるまでと、画像にできなかったときは、文章で読めるようにする */}
      <figure className={file ? 'visually-hidden' : undefined}>
        <blockquote>
          {lines.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </blockquote>
        <figcaption>{PERSONA_NAMES[personaId]}</figcaption>
      </figure>
      <button type="button" disabled={!file} onClick={() => file && saveImage(file)}>
        画像を保存
      </button>
      {file && canShare(file) && (
        <button type="button" disabled={isSharing} onClick={() => void share(file)}>
          共有する
        </button>
      )}
      <button type="button" disabled={!file} onClick={() => file && void prepareXPost(file)}>
        X にポスト
      </button>
      {prepared?.lines === lines && (
        <div className="x-guide">
          <p id="x-guide">
            {prepared.isCopied
              ? '画像をコピーしました。投稿画面の文章の欄を長押しし（パソコンでは Ctrl か ⌘ と V）、「貼り付け」を選んでください。貼り付けられないときは、画像を端末に残してから、投稿画面の画像のボタンで選んでください。'
              : '画像をコピーできませんでした。画像を端末に残してから、投稿画面の画像のボタンで選んでください。'}
            {file && canShare(file)
              ? '画像は、iPhone や iPad では「共有する」を押して「画像を保存」を選び、ほかの端末では「画像を保存」を押して残します。'
              : '画像は「画像を保存」を押して残します。'}
            残せないときは、Safari か Chrome でこのページを開き直すか、画面の写真を撮ってください。
          </p>
          <p role="status">
            {prepared.file !== file &&
              (prepared.isCopied
                ? '顔が入るなどして、画像が新しくなりました。もう一度「X にポスト」を押してください。端末に残した画像があれば、残し直してください。'
                : '顔が入るなどして、画像が新しくなりました。もう一度、画像を端末に残してください。')}
          </p>
          <a
            href={buildXPostUrl(personaId, lines)}
            target="_blank"
            rel="noreferrer"
            aria-describedby="x-guide"
            // 押したあと、続けて開けるようにする
            ref={focusOnMount}
          >
            X の投稿画面を開く
          </a>
        </div>
      )}
      <p role="status">{message}</p>
    </section>
  );
}

const focusOnMount = (element: HTMLElement | null) => element?.focus();

const wait = (ms: number) =>
  new Promise<false>((resolve) => window.setTimeout(() => resolve(false), ms));

/**
 * 掛け軸を描き、PNG の画像にする。できなければ null を返す。
 * スマートフォンでは、押した直後でないと共有の画面を出せないので、押される前に作っておく。
 */
async function makeImage(
  canvas: HTMLCanvasElement | null,
  content: ScrollContent,
): Promise<File | null> {
  try {
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return null;
    drawScroll(context, content);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    return blob && new File([blob], `jisei-${content.personaId}.png`, { type: 'image/png' });
  } catch (error) {
    console.error('掛け軸を描けません', error);
    return null;
  }
}

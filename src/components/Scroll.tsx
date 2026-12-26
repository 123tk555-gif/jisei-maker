import { useEffect, useRef, useState } from 'react';
import { PERSONA_NAMES, type PersonaId } from '../../shared/personas';
import type { PortraitResponse } from '../../shared/schema';
import { loadScrollFonts } from '../lib/fonts';
import {
  drawScroll,
  SCROLL_HEIGHT,
  SCROLL_WIDTH,
  scrollText,
  type ScrollContent,
} from '../lib/scroll';
import { canShare, saveImage, shareImage } from '../lib/share';

/** 字体をこれより長く待つなら、先に端末の字体で描く */
const FONT_TIMEOUT_MS = 8_000;

interface ScrollProps {
  personaId: PersonaId;
  lines: string[];
  face: PortraitResponse | null;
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

  useEffect(() => {
    let isCurrent = true;

    const draw = async (image: HTMLImageElement | null) => {
      const file = await makeImage(canvasRef.current, { personaId, lines, face: image });
      if (!isCurrent) return;
      setDrawn((previous) => {
        if (file) {
          const message = face && !image ? '顔の絵を表示できませんでした。' : '';
          return { personaId, lines, file, message };
        }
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
      const [image, hasFonts] = await Promise.all([
        face && decodeFace(face),
        Promise.race([fonts, wait(FONT_TIMEOUT_MS)]),
      ]);
      if (isCurrent) await draw(image);
      if (hasFonts) return;
      // 遅れて届いた字体で描き直す
      await fonts;
      if (isCurrent) await draw(image);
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
      <p role="status">{message}</p>
    </section>
  );
}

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

async function decodeFace({ mimeType, data }: PortraitResponse): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = `data:${mimeType};base64,${data}`;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

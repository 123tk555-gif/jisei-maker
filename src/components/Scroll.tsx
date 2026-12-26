import { useEffect, useRef, useState } from 'react';
import { PERSONA_NAMES, type PersonaId } from '../../shared/personas';
import type { PortraitResponse } from '../../shared/schema';
import { loadScrollFonts } from '../lib/fonts';
import { drawScroll, SCROLL_HEIGHT, SCROLL_WIDTH, scrollText } from '../lib/scroll';
import { canShare, saveImage, shareImage } from '../lib/share';

interface ScrollProps {
  personaId: PersonaId;
  lines: string[];
  face: PortraitResponse | null;
}

/** 描き終えた掛け軸。どの中身を描いたものかも覚える */
interface Drawn extends ScrollProps {
  file: File | null;
  message: string;
}

/** 句と顔を掛け軸として見せ、画像で保存・共有できるようにする */
export function Scroll({ personaId, lines, face }: ScrollProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);

  useEffect(() => {
    let isCurrent = true;
    const prepare = async () => {
      const [image] = await Promise.all([
        face && decodeFace(face),
        loadScrollFonts(scrollText(personaId, lines)),
      ]);
      const canvas = canvasRef.current;
      const context = canvas?.getContext('2d');
      if (!isCurrent || !canvas || !context) return;
      drawScroll(context, { personaId, lines, face: image });

      // スマートフォンでは、押した直後でないと共有の画面を出せないので、画像を先に作っておく
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
      if (!isCurrent) return;
      const file = blob && new File([blob], `jisei-${personaId}.png`, { type: 'image/png' });
      let message = '';
      if (face && !image) message = '顔の絵を表示できませんでした。';
      if (!file) message = '画像を作れませんでした。画面の写真で残してください。';
      setDrawn({ personaId, lines, face, file, message });
    };
    void prepare();
    return () => {
      isCurrent = false;
    };
  }, [personaId, lines, face]);

  const isLatest = drawn?.personaId === personaId && drawn.lines === lines && drawn.face === face;
  const file = isLatest ? drawn.file : null;

  const share = async () => {
    if (!file || !drawn || (await shareImage(file))) return;
    const message = '共有できませんでした。画像を保存してから送ってください。';
    setDrawn((now) => (now === drawn ? { ...now, message } : now));
  };

  return (
    <section aria-label="できた掛け軸">
      <canvas
        ref={canvasRef}
        width={SCROLL_WIDTH}
        height={SCROLL_HEIGHT}
        aria-hidden="true"
        style={{ width: '100%', maxWidth: 480, height: 'auto' }}
      />
      <figure>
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
        <button type="button" onClick={() => void share()}>
          共有する
        </button>
      )}
      <p role="status">{isLatest ? drawn.message : ''}</p>
    </section>
  );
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

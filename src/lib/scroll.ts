import { PERSONA_NAMES, PERSONA_SEALS, type PersonaId } from '../../shared/personas';
import { toVerticalGlyphs, type Glyph } from './vertical';

export const SCROLL_WIDTH = 1080;
export const SCROLL_HEIGHT = 1920;
export const DISCLAIMER = 'AI が作った創作です。実在の人物の発言ではありません。';

/** 筆文字にない字は、次の明朝で補う */
export const SCROLL_FONTS = ['"Yuji Syuku"', '"Shippori Mincho"'];
const FONT_FAMILY = [...SCROLL_FONTS, 'serif'].join(', ');

const INK = '#1f1a17';
const SEAL_RED = '#b3261e';
const PAPER = { x: 110, y: 170, width: 860, height: 1580 };
const VERSE = { top: 240, width: 740, minPitch: 1.5, maxPitch: 1.8 };
const FACE = { x: 140, y: 880, width: 588, height: 784 };
const NAME = { x: 850, y: 1050, size: 46 };
const SEAL = { x: 805, y: 1430, width: 90, height: 234, size: 60 };

export interface ScrollContent {
  personaId: PersonaId;
  lines: string[];
  face: HTMLImageElement | null;
}

/** 掛け軸に出てくるすべての字（全角に直すなどしたあとの形）。字体を先に読み込むために使う */
export const scrollText = (personaId: PersonaId, lines: string[]) =>
  [...lines, PERSONA_NAMES[personaId], PERSONA_SEALS[personaId]]
    .flatMap(toVerticalGlyphs)
    .map(({ char }) => char)
    .join('') + DISCLAIMER;

/** 句・名前・落款・顔を、掛け軸として描く */
export function drawScroll(
  context: CanvasRenderingContext2D,
  { personaId, lines, face }: ScrollContent,
) {
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  drawMount(context);
  if (face) drawFace(context, face);
  drawVerse(context, lines.map(toVerticalGlyphs), face !== null);
  context.fillStyle = INK;
  drawColumn(context, toVerticalGlyphs(PERSONA_NAMES[personaId]), NAME.x, NAME.y, NAME.size);
  drawSeal(context, PERSONA_SEALS[personaId]);
  context.fillStyle = INK;
  context.font = `26px ${FONT_FAMILY}`;
  context.fillText(DISCLAIMER, SCROLL_WIDTH / 2, 1712);
}

/** 布と和紙と軸 */
function drawMount(context: CanvasRenderingContext2D) {
  context.fillStyle = '#34452f';
  context.fillRect(0, 0, SCROLL_WIDTH, SCROLL_HEIGHT);
  context.strokeStyle = 'rgb(214 184 112 / 0.18)';
  context.lineWidth = 2;
  for (let y = 0; y < SCROLL_HEIGHT; y += 60) {
    for (let x = y % 120 === 0 ? 0 : 30; x <= SCROLL_WIDTH; x += 60) {
      context.beginPath();
      context.arc(x, y, 34, 0, Math.PI * 2);
      context.stroke();
    }
  }

  const { x, y, width, height } = PAPER;
  context.fillStyle = '#c9a961';
  context.fillRect(x - 12, y - 12, width + 24, height + 24);
  context.fillStyle = '#f3e9d2';
  context.fillRect(x, y, width, height);

  for (const top of [0, SCROLL_HEIGHT - 64]) {
    const wood = context.createLinearGradient(0, top, 0, top + 64);
    wood.addColorStop(0, '#2b1a10');
    wood.addColorStop(0.4, '#7a4e2d');
    wood.addColorStop(1, '#2b1a10');
    context.fillStyle = wood;
    context.fillRect(0, top, SCROLL_WIDTH, 64);
  }
}

function drawFace(context: CanvasRenderingContext2D, face: HTMLImageElement) {
  const scale = Math.min(FACE.width / face.width, FACE.height / face.height);
  const width = face.width * scale;
  const height = face.height * scale;
  // 絵の背景は生成り色なので、そのまま重ねると和紙になじむ
  context.drawImage(face, FACE.x, FACE.y + FACE.height - height, width, height);
}

function drawVerse(context: CanvasRenderingContext2D, columns: Glyph[][], hasFace: boolean) {
  const longest = Math.max(...columns.map((column) => column.length));
  const size = Math.min(
    hasFace ? 104 : 136,
    (hasFace ? 610 : 780) / longest,
    VERSE.width / (columns.length * VERSE.minPitch),
  );
  const pitch = Math.min(VERSE.width / columns.length, size * VERSE.maxPitch);
  const right = SCROLL_WIDTH / 2 + ((columns.length - 1) * pitch) / 2;
  context.fillStyle = INK;
  columns.forEach((column, index) =>
    drawColumn(context, column, right - index * pitch, VERSE.top, size),
  );
}

function drawSeal(context: CanvasRenderingContext2D, text: string) {
  const { x, y, width, height, size } = SEAL;
  context.fillStyle = SEAL_RED;
  context.beginPath();
  // 古い Safari には roundRect がない
  if (context.roundRect) context.roundRect(x, y, width, height, 10);
  else context.rect(x, y, width, height);
  context.fill();
  context.strokeStyle = '#f3e9d2';
  context.lineWidth = 3;
  context.strokeRect(x + 8, y + 8, width - 16, height - 16);
  context.fillStyle = '#f3e9d2';
  const top = y + (height - size * text.length) / 2;
  drawColumn(context, toVerticalGlyphs(text), x + width / 2, top, size);
}

/** 上から下へ 1 列を描く。x は列の真ん中、top は 1 字目の上の端 */
function drawColumn(
  context: CanvasRenderingContext2D,
  glyphs: Glyph[],
  x: number,
  top: number,
  size: number,
) {
  context.font = `${size}px ${FONT_FAMILY}`;
  glyphs.forEach(({ char, isRotated, dx, dy }, index) => {
    context.save();
    context.translate(x + dx * size, top + (index + 0.5 + dy) * size);
    if (isRotated) context.rotate(Math.PI / 2);
    context.fillText(char, 0, 0);
    context.restore();
  });
}

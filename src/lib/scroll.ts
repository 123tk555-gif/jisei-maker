import { PERSONA_NAMES, PERSONA_SEALS, type PersonaId } from '../../shared/personas';
import { toVerticalGlyphs, type Glyph } from './vertical';

/** 4:5。SNS のサムネイルで句が小さくならず、正方形に切り取られても句と顔と落款が残る */
export const SCROLL_WIDTH = 1080;
export const SCROLL_HEIGHT = 1350;
export const DISCLAIMER = 'AI が作った創作です。実在の人物の発言ではありません。';

/** 筆文字にない字は、次の明朝で補う */
export const SCROLL_FONTS = ['"Yuji Syuku"', '"Shippori Mincho"'];
const FONT_FAMILY = [...SCROLL_FONTS, 'serif'].join(', ');

const INK = '#1f1a17';
const SEAL_RED = '#b3261e';
const ROD_HEIGHT = 48;
const PAPER = { x: 56, y: 100, width: 968, height: 1150 };
const VERSE = { top: 156, height: 850, maxSize: 150, minPitch: 1.25, maxPitch: 1.6 };
const FACE = { x: 72, y: 572, width: 468, height: 624 };
const NAME = { y: 166, size: 48 };
const SEAL = { x: 922, y: 1024, width: 74, height: 180, size: 48 };

/** 顔があれば句を右に寄せ、なければ全体に広げる。x は真ん中の位置 */
const WITH_FACE = { verse: { x: 772, width: 450 }, nameX: 492 };
const WITHOUT_FACE = { verse: { x: 590, width: 760 }, nameX: 130 };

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
  const layout = face ? WITH_FACE : WITHOUT_FACE;
  drawVerse(context, lines.map(toVerticalGlyphs), layout.verse);
  context.fillStyle = INK;
  drawColumn(context, toVerticalGlyphs(PERSONA_NAMES[personaId]), layout.nameX, NAME.y, NAME.size);
  drawSeal(context, PERSONA_SEALS[personaId]);
  context.fillStyle = INK;
  context.font = `26px ${FONT_FAMILY}`;
  context.fillText(DISCLAIMER, SCROLL_WIDTH / 2, 1224);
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

  for (const top of [0, SCROLL_HEIGHT - ROD_HEIGHT]) {
    const wood = context.createLinearGradient(0, top, 0, top + ROD_HEIGHT);
    wood.addColorStop(0, '#2b1a10');
    wood.addColorStop(0.4, '#7a4e2d');
    wood.addColorStop(1, '#2b1a10');
    context.fillStyle = wood;
    context.fillRect(0, top, SCROLL_WIDTH, ROD_HEIGHT);
  }
}

function drawFace(context: CanvasRenderingContext2D, face: HTMLImageElement) {
  const scale = Math.min(FACE.width / face.width, FACE.height / face.height);
  const width = face.width * scale;
  const height = face.height * scale;
  // 絵の背景は生成り色なので、そのまま重ねると和紙になじむ
  context.drawImage(face, FACE.x, FACE.y + FACE.height - height, width, height);
}

function drawVerse(
  context: CanvasRenderingContext2D,
  columns: Glyph[][],
  area: { x: number; width: number },
) {
  const longest = Math.max(...columns.map((column) => column.length));
  const size = Math.min(
    VERSE.maxSize,
    VERSE.height / longest,
    area.width / (columns.length * VERSE.minPitch),
  );
  const pitch = Math.min(area.width / columns.length, size * VERSE.maxPitch);
  const right = area.x + ((columns.length - 1) * pitch) / 2;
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

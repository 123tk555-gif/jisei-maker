import { PERSONA_NAMES, type PersonaId } from '../../shared/personas';

/**
 * X の投稿画面の URL。画像は渡せない決まりなので、句だけを入れておく。
 * アプリの URL は、広まらないよう入れない。
 */
export function buildXPostUrl(personaId: PersonaId, lines: string[]): string {
  const text = [...lines, `― ${PERSONA_NAMES[personaId]}`, '', '※AI が作った創作です'].join('\n');
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
}

/** 画像をクリップボードに写す。できなければ false を返す */
export async function copyImage(file: File): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]);
    return true;
  } catch {
    return false;
  }
}

export const canShare = (file: File) => navigator.canShare?.({ files: [file] }) ?? false;

/** OS の共有の画面を出す。URL が広まらないよう、画像だけを渡す。失敗したら false を返す */
export async function shareImage(file: File): Promise<boolean> {
  try {
    await navigator.share({ files: [file] });
    return true;
  } catch (error) {
    // 利用者が自分でやめたときは、失敗ではない
    return error instanceof DOMException && error.name === 'AbortError';
  }
}

export function saveImage(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // すぐに消すと、保存が始まらないブラウザがある
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

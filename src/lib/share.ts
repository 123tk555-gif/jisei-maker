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

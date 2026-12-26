/** AI の返事の文章を読む。JSON でなければ null を返す */
export function parseReply(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** AI が、深刻な悩みだと判断した返事か */
export const isCare = (reply: unknown) =>
  typeof reply === 'object' && reply !== null && 'kind' in reply && reply.kind === 'care';

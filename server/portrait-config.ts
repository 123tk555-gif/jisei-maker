import { readSecret } from './signed-token.js';

/** 顔を描く機能を動かしているか。初めは止めておき、発表や試すときだけ動かす */
export const isPortraitEnabled = () => process.env.PORTRAIT_ENABLED === 'true';

/** 引換券の署名の鍵 */
export const readTokenSecret = () => readSecret('PORTRAIT_TOKEN_SECRET');

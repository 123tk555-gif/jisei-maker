import { readSecret } from './signed-token.js';

/** ギャラリーを動かしているか */
export const isGalleryEnabled = () => process.env.GALLERY_ENABLED === 'true';

/** 掲載券・利用者の印の署名と、ハッシュに使う鍵 */
export const readGallerySecret = () => readSecret('GALLERY_SECRET');

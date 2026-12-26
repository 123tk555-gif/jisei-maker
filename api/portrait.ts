import { handlePortrait } from '../server/portrait.js';

export const POST = (request: Request) => handlePortrait(request);

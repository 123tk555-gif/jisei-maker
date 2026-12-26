import { handleGenerate } from '../server/generate.js';

export const POST = (request: Request) => handleGenerate(request);

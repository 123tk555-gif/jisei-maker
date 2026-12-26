import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

// jsdom は画面を動かせない
if (typeof Element !== 'undefined') Element.prototype.scrollIntoView = () => {};

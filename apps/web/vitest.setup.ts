import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => cleanup());
// jsdom does not implement layout scrolling; the Select only uses it to keep the active option visible
Element.prototype.scrollIntoView = () => {};

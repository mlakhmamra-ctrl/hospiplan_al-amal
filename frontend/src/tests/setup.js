import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(cleanup);
window.matchMedia ??= () => ({ matches: false });
window.confirm = vi.fn(() => true);
window.alert = vi.fn();

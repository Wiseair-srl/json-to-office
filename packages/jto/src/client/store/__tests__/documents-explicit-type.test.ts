import { describe, expect, it, vi } from 'vitest';

// In-memory stand-in: idb-keyval touches real IndexedDB at import time under
// the persist middleware, which node's test environment doesn't have.
vi.mock('idb-keyval', () => {
  const store = new Map<string, unknown>();
  return {
    get: async (k: string) => store.get(k),
    set: async (k: string, v: unknown) => void store.set(k, v),
    del: async (k: string) => void store.delete(k),
  };
});

import { createDocumentsStore, initDocumentsStore } from '../documents-store';

describe('createDocument with an explicit type', () => {
  it('keeps a report named after a theme a report', () => {
    const store = createDocumentsStore(initDocumentsStore());
    store.getState().createDocument('Theme park.docx.json', '{}', {
      type: 'application/json+report',
    });
    expect(store.getState().documentTypes['Theme park.docx.json']).toBe(
      'application/json+report'
    );
  });

  it('files a theme whatever its name says', () => {
    const store = createDocumentsStore(initDocumentsStore());
    store.getState().createDocument('quarterly.json', '{}', {
      type: 'application/json+theme',
    });
    expect(store.getState().documentTypes['quarterly.json']).toBe(
      'application/json+theme'
    );
  });

  it('still guesses from the name without one', () => {
    const store = createDocumentsStore(initDocumentsStore());
    store.getState().createDocument('Theme park.docx.json', '{}');
    expect(store.getState().documentTypes['Theme park.docx.json']).toBe(
      'application/json+theme'
    );
  });
});

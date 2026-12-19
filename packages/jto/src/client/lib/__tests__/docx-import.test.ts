import { describe, expect, it } from 'vitest';
import {
  dedupeThemeName,
  documentNameFromFile,
  themeNameFromDocumentName,
} from '../docx-import';

const FORM_NAME = /^[a-zA-Z0-9-_. ]+$/;
const SERVER_THEME_NAME = /^[a-z0-9][a-z0-9_-]{0,79}$/;

describe('documentNameFromFile', () => {
  it('drops the extension whatever its case', () => {
    expect(documentNameFromFile('Annual report.docx')).toBe('Annual report');
    expect(documentNameFromFile('ANNUAL.DOCX')).toBe('ANNUAL');
  });

  it('keeps only what the form accepts', () => {
    const name = documentNameFromFile('Quant costa (anar) a la feina?.docx');
    expect(name).toBe('Quant costa anar a la feina');
    expect(name).toMatch(FORM_NAME);
    expect(documentNameFromFile('Crèdits.docx')).toBe('Credits');
    expect(documentNameFromFile('Crèdits (prova).docx')).toBe('Credits prova');
  });

  it('falls back when nothing is left', () => {
    expect(documentNameFromFile('???.docx')).toBe('imported-document');
  });
});

describe('themeNameFromDocumentName', () => {
  it('turns a document name into a theme name the server accepts', () => {
    const name = themeNameFromDocumentName('Annual Report 2026.docx.json');
    expect(name).toBe('annual-report-2026');
    expect(name).toMatch(SERVER_THEME_NAME);
  });

  it('falls back when nothing is left', () => {
    expect(themeNameFromDocumentName('.docx.json')).toBe('imported');
  });

  it('stays within the server limit', () => {
    expect(themeNameFromDocumentName('a'.repeat(120))).toMatch(
      SERVER_THEME_NAME
    );
  });
});

describe('dedupeThemeName', () => {
  it('keeps a free name', () => {
    expect(dedupeThemeName('report', ['other'])).toBe('report');
  });

  it('adds the first free suffix', () => {
    expect(dedupeThemeName('report', ['report'])).toBe('report-2');
    expect(dedupeThemeName('report', ['report', 'report-2'])).toBe('report-3');
  });

  it('steps around a built-in theme', () => {
    expect(dedupeThemeName('minimal', ['minimal', 'consulting'])).toBe(
      'minimal-2'
    );
  });
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { advertisementPositions, generateIssue, validateIssue } from '../scripts/generate-issue.mjs';

const departmentNames = ['Fußball', 'Handball', 'Turnen/Gymnastik', 'Aikido'];

test('requires each department to have current sourced data or an explicit no-update note', () => {
  const issue = {
    issueDate: '2026-12-17',
    season: '2026/27',
    intro: 'Aktuelle Vereinsnachrichten.',
    nextMatches: [],
    departments: departmentNames.map((name) => name === 'Fußball' ? ({
      name,
      status: 'updated',
      items: [{
        title: 'Spielbericht',
        paragraphs: ['Ein belegter Bericht.'],
        table: {
          title: 'Aktuelle Tabelle',
          headers: ['Platz', 'Mannschaft', 'Punkte'],
          rows: [['1', 'SVA Palzing', '30']],
        },
        sources: [{ title: 'BFV Ergebnisse', url: 'https://www.bfv.de/ergebnisse' }],
      }],
    }) : ({
      name,
      status: 'no_update',
      note: 'Keine aktuelle Meldung in den festgelegten Quellen.',
      items: [],
    })),
  };

  assert.equal(validateIssue(issue), issue);
  issue.departments[0].items[0].sources[0].url = 'https://example.com/news';
  assert.throws(() => validateIssue(issue), /Quelle muss von FuPa/);
  issue.departments[0] = {
    name: 'Fußball',
    status: 'updated',
    items: [{ title: 'Spielbericht', paragraphs: ['Ein Bericht.'], sources: [] }],
  };
  assert.throws(() => validateIssue(issue), /mindestens eine Quelle/);
});

test('inserts all six advertisement pages into the generated issue', async () => {
  const issue = {
    issueDate: '2026-12-17',
    season: '2026/27',
    intro: 'Aktuelle Vereinsnachrichten.',
    nextMatches: [],
    departments: departmentNames.map((name) => name === 'Fußball' ? ({
      name,
      status: 'updated',
      items: [{
        title: 'Spielbericht',
        paragraphs: ['Ein belegter Bericht.'],
        table: {
          title: 'Aktuelle Tabelle',
          headers: ['Platz', 'Mannschaft', 'Punkte'],
          rows: [['1', 'SVA Palzing', '30']],
        },
        sources: [{ title: 'BFV Ergebnisse', url: 'https://www.bfv.de/ergebnisse' }],
      }],
    }) : ({
      name,
      status: 'no_update',
      note: 'Keine aktuelle Meldung in den festgelegten Quellen.',
      items: [],
    })),
  };
  const advertisementBytes = await readFile(new URL('../assets/werbeseiten.pdf', import.meta.url));
  const outputBytes = await generateIssue(issue, advertisementBytes);
  const output = await PDFDocument.load(outputBytes);

  assert.equal(advertisementPositions(5, 6).length, 6);
  assert.equal(output.getPageCount(), 11);
});

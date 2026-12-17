import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { PDFDocument as PDFLibDocument, StandardFonts, rgb } from 'pdf-lib';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requiredDepartments = ['Fußball', 'Handball', 'Turnen/Gymnastik', 'Aikido'];
const allowedSourceHosts = ['fupa.net', 'merkur.de', 'sueddeutsche.de', 'bfv.de'];
const green = '#17633d';
const darkGreen = '#10482c';
const muted = '#5c665f';

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateSource(source, context, errors) {
  if (!isObject(source) || typeof source.title !== 'string' || !source.title.trim()) {
    errors.push(`${context}: Quelle benötigt einen Titel.`);
    return;
  }
  try {
    const url = new URL(source.url);
    if (url.protocol !== 'https:') {
      errors.push(`${context}: Quellen-URL muss HTTPS verwenden.`);
    } else if (!allowedSourceHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
      errors.push(`${context}: Quelle muss von FuPa, Merkur, Süddeutscher Zeitung oder BFV stammen.`);
    }
  } catch {
    errors.push(`${context}: Quellen-URL ist ungültig.`);
  }
}

export function validateIssue(issue) {
  const errors = [];
  if (!isObject(issue)) {
    throw new Error('issue-data.json muss ein JSON-Objekt enthalten.');
  }

  if (typeof issue.issueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(issue.issueDate)) {
    errors.push('issueDate muss im Format YYYY-MM-DD angegeben sein.');
  } else if (
    Number.isNaN(Date.parse(`${issue.issueDate}T00:00:00Z`)) ||
    new Date(`${issue.issueDate}T00:00:00Z`).toISOString().slice(0, 10) !== issue.issueDate
  ) {
    errors.push('issueDate ist kein gültiges Datum.');
  }
  if (typeof issue.season !== 'string' || !issue.season.trim()) {
    errors.push('season darf nicht leer sein.');
  }
  if (typeof issue.intro !== 'string' || !issue.intro.trim()) {
    errors.push('intro darf nicht leer sein.');
  }
  if (!Array.isArray(issue.nextMatches)) {
    errors.push('nextMatches muss eine Liste sein.');
  }

  if (!Array.isArray(issue.departments)) {
    errors.push('departments muss eine Liste sein.');
  } else {
    for (const name of requiredDepartments) {
      const matches = issue.departments.filter((department) => department?.name === name);
      if (matches.length !== 1) {
        errors.push(`Die Abteilung "${name}" muss genau einmal vorkommen.`);
      }
    }

    for (const department of issue.departments) {
      if (!isObject(department) || !requiredDepartments.includes(department.name)) {
        errors.push('Jeder Abteilungseintrag muss einen gültigen Namen haben.');
        continue;
      }
      if (!Array.isArray(department.items)) {
        errors.push(`${department.name}: items muss eine Liste sein.`);
        continue;
      }
      if (department.status === 'no_update') {
        if (department.items.length || typeof department.note !== 'string' || !department.note.trim()) {
          errors.push(`${department.name}: no_update benötigt eine Erklärung und darf keine items enthalten.`);
        }
        continue;
      }
      if (department.status !== 'updated' || department.items.length === 0) {
        errors.push(`${department.name}: status muss updated mit Einträgen oder no_update sein.`);
        continue;
      }

      for (const item of department.items) {
        if (!isObject(item) || typeof item.title !== 'string' || !item.title.trim()) {
          errors.push(`${department.name}: jeder Eintrag benötigt einen Titel.`);
          continue;
        }
        const paragraphs = item.paragraphs ?? [];
        if (!Array.isArray(paragraphs) || paragraphs.some((paragraph) => typeof paragraph !== 'string')) {
          errors.push(`${item.title}: paragraphs muss eine Liste von Texten sein.`);
        }
        if (!Array.isArray(item.sources) || item.sources.length === 0) {
          errors.push(`${item.title}: mindestens eine Quelle ist erforderlich.`);
        } else {
          item.sources.forEach((source) => validateSource(source, item.title, errors));
        }
        if (item.table) {
          if (!Array.isArray(item.table.headers) || item.table.headers.length < 2 ||
              !Array.isArray(item.table.rows) ||
              item.table.rows.some((row) => !Array.isArray(row) || row.length !== item.table.headers.length)) {
            errors.push(`${item.title}: Tabelle benötigt Header und Zeilen mit gleicher Spaltenzahl.`);
          }
        } else if (!paragraphs.length) {
          errors.push(`${item.title}: Eintrag benötigt Text oder eine Tabelle.`);
        }
      }
    }
  }

  if (Array.isArray(issue.nextMatches)) {
    for (const match of issue.nextMatches) {
      if (!isObject(match) || !match.date || !match.home || !match.away || !match.competition) {
        errors.push('Jede Spielvorschau benötigt date, home, away und competition.');
        continue;
      }
      if (!Array.isArray(match.sources) || match.sources.length === 0) {
        errors.push(`${match.home} - ${match.away}: mindestens eine Quelle ist erforderlich.`);
      } else {
        match.sources.forEach((source) => validateSource(source, `${match.home} - ${match.away}`, errors));
      }
    }
  }

  if (errors.length) {
    throw new Error(`Ungültige issue-data.json:\n- ${errors.join('\n- ')}`);
  }
  return issue;
}

export function advertisementPositions(contentPageCount, advertisementCount) {
  if (!Number.isInteger(contentPageCount) || contentPageCount < 1 ||
      !Number.isInteger(advertisementCount) || advertisementCount < 0) {
    throw new Error('Seitenanzahlen müssen gültige nicht-negative Ganzzahlen sein.');
  }
  return Array.from({ length: advertisementCount }, (_, index) =>
    Math.max(1, Math.ceil(((index + 1) * contentPageCount) / (advertisementCount + 1))),
  );
}

export async function insertAdvertisementPages(contentBytes, advertisementBytes, issueDate) {
  const content = await PDFLibDocument.load(contentBytes);
  const advertisements = await PDFLibDocument.load(advertisementBytes);
  if (advertisements.getPageCount() !== 6) {
    throw new Error(`assets/werbeseiten.pdf muss genau 6 Seiten enthalten; gefunden: ${advertisements.getPageCount()}.`);
  }

  const output = await PDFLibDocument.create();
  const contentPages = await output.copyPages(content, content.getPageIndices());
  const adPages = await output.copyPages(advertisements, advertisements.getPageIndices());
  const positions = advertisementPositions(contentPages.length, adPages.length);
  const adsByPosition = new Map();
  const totalPageCount = contentPages.length + adPages.length;
  const footerFont = await output.embedFont(StandardFonts.Helvetica);
  positions.forEach((position, index) => {
    const pages = adsByPosition.get(position) ?? [];
    pages.push(adPages[index]);
    adsByPosition.set(position, pages);
  });

  contentPages.forEach((page, index) => {
    page.drawText(`SVA Palzing | ${issueDate} | Seite ${output.getPageCount() + 1} von ${totalPageCount}`, {
      x: 46,
      y: 22,
      size: 8,
      font: footerFont,
      color: rgb(0.36, 0.4, 0.37),
    });
    output.addPage(page);
    for (const adPage of adsByPosition.get(index + 1) ?? []) {
      output.addPage(adPage);
    }
  });
  return Buffer.from(await output.save());
}

function drawTable(doc, table) {
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const weights = table.headers.map((header) => /team|mannschaft|verein/i.test(header) ? 2.2 : 1);
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  const widths = weights.map((weight) => (pageWidth * weight) / weightSum);
  const fontSize = Math.max(6, Math.min(9, 72 / table.headers.length));
  const rowHeight = 20;

  doc.moveDown(0.5).font('Helvetica-Bold').fontSize(12).fillColor(darkGreen).text(table.title);
  let y = doc.y + 5;

  const drawRow = (values, header = false) => {
    if (y + rowHeight > doc.page.height - doc.page.margins.bottom - 20) {
      doc.addPage();
      y = doc.y;
      if (!header) {
        drawRow(table.headers, true);
      }
    }
    doc.save();
    doc.rect(doc.page.margins.left, y, pageWidth, rowHeight)
      .fill(header ? darkGreen : (Math.floor(y / rowHeight) % 2 ? '#f0f4f1' : '#ffffff'));
    doc.restore();
    let x = doc.page.margins.left;
    values.forEach((value, index) => {
      const maxCharacters = Math.max(4, Math.floor((widths[index] - 8) / (fontSize * 0.53)));
      const cell = String(value ?? '');
      const shortened = cell.length > maxCharacters ? `${cell.slice(0, maxCharacters - 3)}...` : cell;
      doc.font(header ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(fontSize)
        .fillColor(header ? '#ffffff' : '#222222')
        .text(shortened, x + 4, y + 5, { width: widths[index] - 8, lineBreak: false });
      x += widths[index];
    });
    y += rowHeight;
  };

  drawRow(table.headers, true);
  table.rows.forEach((row) => drawRow(row));
  doc.y = y + 8;
}

function addSources(doc, sources) {
  doc.moveDown(0.25).font('Helvetica-Bold').fontSize(8).fillColor(muted).text('Quellen:');
  for (const source of sources) {
    doc.font('Helvetica').fontSize(8).fillColor(muted)
      .text(`${source.title} | ${source.url}`, { link: source.url, underline: true });
  }
  doc.moveDown(0.5);
}

function addFixtures(doc, matches) {
  if (!matches.length) {
    doc.font('Helvetica').fontSize(10).fillColor(muted).text('Keine belegten kommenden Spiele gefunden.');
    return;
  }
  drawTable(doc, {
    title: 'Nächste Spiele',
    headers: ['Datum', 'Wettbewerb', 'Heim', 'Gast'],
    rows: matches.map((match) => [match.date, match.competition, match.home, match.away]),
  });
  for (const match of matches) {
    addSources(doc, match.sources);
  }
}

export async function renderIssue(issue) {
  validateIssue(issue);
  return new Promise((resolve, reject) => {
    const chunks = [];
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 48, right: 46, bottom: 52, left: 46 },
      bufferPages: true,
      info: { Title: 'Vereinszeitung SVA Palzing', Author: 'Spielverein Ampertal Palzing e. V.' },
    });
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    const pageWidth = doc.page.width;
    doc.rect(0, 0, pageWidth, 145).fill(green);
    doc.font('Helvetica-Bold').fontSize(25).fillColor('#ffffff')
      .text('Spielverein Ampertal Palzing e. V.', 46, 42, { width: pageWidth - 92 });
    doc.font('Helvetica').fontSize(16).fillColor('#ffffff')
      .text('Vereinszeitung', 46, 82);
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#ffffff')
      .text(`Saison ${issue.season} | ${issue.issueDate}`, 46, 111);
    doc.y = 178;
    doc.font('Helvetica-Bold').fontSize(18).fillColor(darkGreen).text('Aktuelles aus dem Verein');
    doc.moveDown(0.7).font('Helvetica').fontSize(11).fillColor('#222222')
      .text(issue.intro, { align: 'justify', paragraphGap: 6 });
    doc.moveDown(0.7);
    addFixtures(doc, issue.nextMatches);

    for (const department of issue.departments) {
      doc.addPage();
      doc.font('Helvetica-Bold').fontSize(20).fillColor(darkGreen).text(department.name);
      doc.moveDown(0.5);
      if (department.status === 'no_update') {
        doc.font('Helvetica').fontSize(11).fillColor(muted)
          .text(`Keine aktuelle Meldung in den angegebenen Quellen gefunden. ${department.note}`, { align: 'justify' });
        continue;
      }

      for (const item of department.items) {
        doc.moveDown(0.7).font('Helvetica-Bold').fontSize(15).fillColor(green).text(item.title);
        for (const paragraph of item.paragraphs ?? []) {
          doc.moveDown(0.35).font('Helvetica').fontSize(10.5).fillColor('#222222')
            .text(paragraph, { align: 'justify', paragraphGap: 5 });
        }
        if (item.table) {
          drawTable(doc, item.table);
        }
        addSources(doc, item.sources);
      }
    }

    doc.end();
  });
}

export async function generateIssue(issue, advertisementBytes) {
  return insertAdvertisementPages(await renderIssue(issue), advertisementBytes, issue.issueDate);
}

async function main() {
  const issuePath = path.join(projectRoot, 'issue-data.json');
  const advertisementsPath = path.join(projectRoot, 'assets', 'werbeseiten.pdf');
  const issue = JSON.parse(await readFile(issuePath, 'utf8'));
  const advertisements = await readFile(advertisementsPath);
  const pdf = await generateIssue(issue, advertisements);
  const outputDirectory = path.join(projectRoot, 'output');
  await mkdir(outputDirectory, { recursive: true });
  const outputPath = path.join(outputDirectory, `Vereinszeitung-${issue.issueDate}.pdf`);
  await writeFile(outputPath, pdf);
  const result = await PDFLibDocument.load(pdf);
  console.log(`PDF erstellt: ${outputPath} (${result.getPageCount()} Seiten, davon 6 feste Werbeseiten).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`PDF-Erstellung fehlgeschlagen: ${error.message}`);
    process.exitCode = 1;
  });
}

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = process.argv[2];
const outputPath = path.join(projectRoot, 'assets', 'werbeseiten.pdf');
const advertisementPages = [4, 7, 12, 15, 18, 20];

if (!sourcePath) {
  throw new Error('Bitte den Pfad zum Beispiel-PDF als Argument angeben.');
}

const source = await PDFDocument.load(await readFile(sourcePath));
if (source.getPageCount() < Math.max(...advertisementPages)) {
  throw new Error(`Das Beispiel-PDF muss mindestens ${Math.max(...advertisementPages)} Seiten enthalten.`);
}

const advertisements = await PDFDocument.create();
for (const pageNumber of advertisementPages) {
  const [page] = await advertisements.copyPages(source, [pageNumber - 1]);
  advertisements.addPage(page);
}

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, await advertisements.save());
console.log(`Werbeseiten ${advertisementPages.join(', ')} nach ${outputPath} extrahiert.`);

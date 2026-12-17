# Vereinszeitung SVA Palzing

This repository contains the local PDF generator and the fixed advertising pages for the SVA Palzing club newspaper. Each run of the `vereinszeitung-sva` agent researches current public sources, writes fresh issue data, and generates a dated PDF in `output/`.

## Generate an issue

1. Install Node.js 20 or newer.
2. Run `npm ci`.
3. In VS Code, invoke the **Vereinszeitung SVA** agent. It refreshes `issue-data.json` from the configured sources and runs `npm run generate`.
4. Open the generated PDF under `output/`.

The generated PDF and researched issue data stay local and are ignored by Git. The repository contains only the six fixed advertisement pages extracted from the supplied 2026/27 example (source pages 4, 7, 12, 15, 18, and 20). The complete example PDF is not included.

## Research sources

- FuPa: <https://www.fupa.net/>
- Merkur: <https://www.merkur.de/>
- Süddeutsche Zeitung: <https://www.sueddeutsche.de/>
- BFV results and tables: <https://www.bfv.de/ergebnisse>

The agent covers Fußball, Handball, Turnen/Gymnastik, and Aikido. It must not invent updates: if no current, verifiable report is available in these sources, that department is marked as having no sourced update. Football tables and results should be taken from BFV whenever available.

Articles are summarized in original wording and include source links. Do not copy full news articles. The public repository makes the extracted advertisements publicly accessible; ownership and permission for the advertisements remain with their respective rights holders.

## Files

- `assets/werbeseiten.pdf`: fixed ad pages, always inserted into generated PDFs.
- `.github/agents/vereinszeitung-sva.agent.md`: research and generation instructions.
- `scripts/extract-ad-pages.mjs`: one-time extraction helper for the supplied example PDF.
- `scripts/generate-issue.mjs`: validates fresh issue data, creates the article PDF, and inserts all fixed ad pages.

Run `npm test` to verify validation and advertisement-page composition.

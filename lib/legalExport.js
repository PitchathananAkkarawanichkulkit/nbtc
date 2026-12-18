import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { extractUniqueDomains, splitUrls, toFullUrl } from './url.js';

export const LEGAL_TEMPLATE_FILE = 'RegisterSenderNameandLink_Legal revise_2025-03-10.xlsx';
const FIXED_OWNER_TAX_ID = '0125548000089';

function escapeXml(str) {
  return String(str ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineStrCell(addr, styleId, text) {
  const val = String(text ?? '').trim();
  if (!val) return `<c r="${addr}" s="${styleId}"/>`;
  return `<c r="${addr}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
}

function numCell(addr, styleId, num) {
  return `<c r="${addr}" s="${styleId}"><v>${num}</v></c>`;
}

function estimateRowHeight(vals) {
  // Conservative chars per line matching exact fixed column widths (D=16, E=19, F=16, G=25, H=20, I:K=25)
  const limits = {
    D: 14,
    E: 16,
    F: 14,
    G: 21,
    H: 17,
    I: 22,
  };
  let maxLines = 1;
  for (const [col, cap] of Object.entries(limits)) {
    const text = String(vals[col] || '').trim();
    if (!text) continue;
    const paragraphs = text.split(/\r?\n/);
    let lines = 0;
    for (const p of paragraphs) {
      lines += Math.max(1, Math.ceil(p.length / cap));
    }
    if (lines > maxLines) maxLines = lines;
  }
  return maxLines <= 1 ? 18 : Math.min(260, Math.ceil(maxLines * 15 + 4));
}

function buildRecordValues(r) {
  const ownerTax = String(r.ownerTaxInfo || '').trim() || FIXED_OWNER_TAX_ID;

  const domains = extractUniqueDomains(r.link_domain || r.links);
  const rawLinks = Array.isArray(r.links) && r.links.length ? r.links : splitUrls(r.link_url);
  const fullUrls = [...new Set(rawLinks.map(toFullUrl).filter(Boolean))];

  return {
    D: String(r.senderName || '').trim(),
    E: ownerTax,
    F: domains.join(', '),
    G: String(r.message || '').trim(),
    H: fullUrls.join('\n'),
    I: String(r.objective || '').trim(),
  };
}

function appendWrappedTableStyles(stylesXml) {
  // Clone original template cellXfs[64], [65], [66] keeping exact font (Arial Narrow 10), fill, and borders,
  // while adding wrapText="1", vertical="top", and text format (@ = numFmtId 49) so content wraps downward cleanly.
  const match = stylesXml.match(/<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/);
  if (!match) {
    return { stylesXml, styleNo: '64', styleCell: '65', styleFirstFgh: '66' };
  }
  const baseCount = Number(match[1]);
  const styleNo = String(baseCount);
  const styleCell = String(baseCount + 1);
  const styleFirstFgh = String(baseCount + 2);

  const extraXfs =
    `<xf numFmtId="0" fontId="18" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>` +
    `<xf numFmtId="49" fontId="18" fillId="4" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>` +
    `<xf numFmtId="49" fontId="18" fillId="4" borderId="14" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>`;

  const nextXml = stylesXml.replace(
    /<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/,
    `<cellXfs count="${baseCount + 3}">$1${extraXfs}</cellXfs>`
  );
  return { stylesXml: nextXml, styleNo, styleCell, styleFirstFgh };
}

function buildTableRowXml(rowNum, seqNo, record, isFirstRow, styleIds) {
  const fghStyle = isFirstRow ? styleIds.styleFirstFgh : styleIds.styleCell;
  const vals = record ? buildRecordValues(record) : { D: '', E: '', F: '', G: '', H: '', I: '' };
  const ht = record ? estimateRowHeight(vals) : 18;

  return (
    `<row r="${rowNum}" s="15" customFormat="1" ht="${ht}" customHeight="1" spans="2:12">` +
    `<c r="B${rowNum}" s="46"/>` +
    numCell(`C${rowNum}`, styleIds.styleNo, seqNo) +
    inlineStrCell(`D${rowNum}`, styleIds.styleCell, vals.D) +
    inlineStrCell(`E${rowNum}`, styleIds.styleCell, vals.E) +
    inlineStrCell(`F${rowNum}`, fghStyle, vals.F) +
    inlineStrCell(`G${rowNum}`, fghStyle, vals.G) +
    inlineStrCell(`H${rowNum}`, fghStyle, vals.H) +
    inlineStrCell(`I${rowNum}`, '67', vals.I) +
    `<c r="J${rowNum}" s="68"/>` +
    `<c r="K${rowNum}" s="69"/>` +
    `<c r="L${rowNum}" s="50"/>` +
    `</row>`
  );
}

function shiftRowNum(origRow, delta1, delta2) {
  if (origRow >= 42) return origRow + delta1 + delta2;
  if (origRow >= 24) return origRow + delta1;
  return origRow;
}

function shiftRowXml(rowXml, newRowNum) {
  return rowXml
    .replace(/<row\b([^>]*)r="\d+"/, `<row$1r="${newRowNum}"`)
    .replace(/(<c r="[A-Z]+)\d+(")/g, `$1${newRowNum}$2`);
}

function shiftMergeRef(ref, delta1, delta2) {
  const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(ref);
  if (!m) return ref;
  const r1 = shiftRowNum(Number(m[2]), delta1, delta2);
  const r2 = shiftRowNum(Number(m[4]), delta1, delta2);
  return `${m[1]}${r1}:${m[3]}${r2}`;
}

function shiftDrawingXml(drawingXml, delta1, delta2) {
  if (delta1 === 0 && delta2 === 0) return drawingXml;
  // In OOXML DrawingML, <xdr:row> is 0-indexed (1-based row 24 => 23, row 42 => 41)
  return drawingXml.replace(/<xdr:row>(\d+)<\/xdr:row>/g, (_, numStr) => {
    const r0 = Number(numStr);
    const shifted = shiftRowNum(r0 + 1, delta1, delta2) - 1;
    return `<xdr:row>${shifted}</xdr:row>`;
  });
}

function splitRowsForTables(rows, legalTable = 'both') {
  if (legalTable === 'table1') {
    return { table1: rows, table2: [] };
  }
  if (legalTable === 'table2') {
    return { table1: [], table2: rows };
  }
  if (legalTable === 'auto') {
    const table1 = [];
    const table2 = [];
    for (const r of rows) {
      const text = `${r.senderName || ''} ${r.message || ''} ${r.objective || ''}`;
      if (/\b(otp|noti|alert|verify|pin|password|transact|banking|internal)\b/i.test(text) || /(รหัส|ยืนยันตัวตน|แจ้งเตือน|ธุรกรรม)/.test(text)) {
        table2.push(r);
      } else {
        table1.push(r);
      }
    }
    return { table1, table2 };
  }
  return { table1: rows, table2: rows };
}

export async function generateLegalWorkbookBuffer(rows, { legalTable = 'both' } = {}) {
  const templatePath = path.join(process.cwd(), 'templates', LEGAL_TEMPLATE_FILE);
  const buf = fs.readFileSync(templatePath);
  const zip = await JSZip.loadAsync(buf);

  // Add wrapped + text-formatted clones of original table cell styles (zero visual change to font/border/fill)
  const stylesFile = zip.file('xl/styles.xml');
  let styleIds = { styleNo: '64', styleCell: '65', styleFirstFgh: '66' };
  if (stylesFile) {
    const origStylesXml = await stylesFile.async('string');
    const res = appendWrappedTableStyles(origStylesXml);
    zip.file('xl/styles.xml', res.stylesXml);
    styleIds = res;
  }

  const sheetFile = zip.file('xl/worksheets/sheet1.xml');
  if (!sheetFile) throw new Error('Template missing xl/worksheets/sheet1.xml');
  let sheetXml = await sheetFile.async('string');

  const { table1, table2 } = splitRowsForTables(rows, legalTable);
  const t1Count = Math.max(10, table1.length);
  const t2Count = Math.max(10, table2.length);
  const delta1 = t1Count - 10;
  const delta2 = t2Count - 10;

  // Parse BOTH normal <row ...>...</row> AND self-closing <row .../> tags (e.g. Row 91)
  const sheetDataMatch = sheetXml.match(/<sheetData>([\s\S]*?)<\/sheetData>/);
  if (!sheetDataMatch) throw new Error('Template missing <sheetData>');
  const rowMatches = [...sheetDataMatch[1].matchAll(/<row\b[^>]*r="(\d+)"[^>]*(?:\/>|>[\s\S]*?<\/row>)/g)];

  const newRows = [];
  let emittedTable1 = false;
  let emittedTable2 = false;

  for (const m of rowMatches) {
    const origRow = Number(m[1]);
    const xml = m[0];

    // Table 1 original rows: 14..23
    if (origRow >= 14 && origRow <= 23) {
      if (!emittedTable1) {
        for (let i = 0; i < t1Count; i += 1) {
          newRows.push(buildTableRowXml(14 + i, i + 1, table1[i] || null, i === 0, styleIds));
        }
        emittedTable1 = true;
      }
      continue;
    }

    // Table 2 original rows: 32..41
    if (origRow >= 32 && origRow <= 41) {
      if (!emittedTable2) {
        const startRow2 = 32 + delta1;
        for (let i = 0; i < t2Count; i += 1) {
          newRows.push(buildTableRowXml(startRow2 + i, i + 1, table2[i] || null, i === 0, styleIds));
        }
        emittedTable2 = true;
      }
      continue;
    }

    const targetRow = shiftRowNum(origRow, delta1, delta2);
    newRows.push(targetRow === origRow ? xml : shiftRowXml(xml, targetRow));
  }

  sheetXml = sheetXml.replace(
    /<sheetData>[\s\S]*?<\/sheetData>/,
    `<sheetData>${newRows.join('')}</sheetData>`
  );

  // Update <dimension ref="A1:L91"/>
  sheetXml = sheetXml.replace(/<dimension ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/, (_, c1, r1, c2, r2) => {
    const newR2 = Number(r2) + delta1 + delta2;
    return `<dimension ref="${c1}${r1}:${c2}${newR2}"/>`;
  });

  // Update <mergeCells> — shift existing merges and add I{r}:K{r} for newly inserted rows
  const mergeMatch = sheetXml.match(/<mergeCells count="\d+">([\s\S]*?)<\/mergeCells>/);
  if (mergeMatch) {
    const existingRefs = [...mergeMatch[1].matchAll(/<mergeCell ref="([^"]+)"\/>/g)].map((x) => x[1]);
    const shiftedRefs = existingRefs.map((ref) => shiftMergeRef(ref, delta1, delta2));

    for (let i = 10; i < t1Count; i += 1) {
      shiftedRefs.push(`I${14 + i}:K${14 + i}`);
    }
    for (let i = 10; i < t2Count; i += 1) {
      shiftedRefs.push(`I${32 + delta1 + i}:K${32 + delta1 + i}`);
    }

    const uniqueRefs = [...new Set(shiftedRefs)];
    const mergeXml = `<mergeCells count="${uniqueRefs.length}">${uniqueRefs.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`;
    sheetXml = sheetXml.replace(/<mergeCells count="\d+">([\s\S]*?)<\/mergeCells>/, mergeXml);
  }

  zip.file('xl/worksheets/sheet1.xml', sheetXml);

  // Shift drawing anchors downward so Company Seal and bottom shapes stay aligned
  const drawingFile = zip.file('xl/drawings/drawing1.xml');
  if (drawingFile && (delta1 > 0 || delta2 > 0)) {
    const drawingXml = await drawingFile.async('string');
    zip.file('xl/drawings/drawing1.xml', shiftDrawingXml(drawingXml, delta1, delta2));
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

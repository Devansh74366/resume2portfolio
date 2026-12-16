const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');
const { AppError } = require('../middleware/errorHandler');

const MIN_TEXT_LENGTH = 30;

/**
 * Checks whether a buffer begins with the standard PDF magic bytes ("%PDF").
 *
 * @param {Buffer} buffer
 * @returns {boolean}
 */
function hasPdfMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    return false;
  }
  return buffer.subarray(0, 4).toString('ascii') === '%PDF';
}

/**
 * Extracts text from a single PDF page while preserving line breaks via Y-coordinate grouping.
 *
 * @param {object} page - PDF.js page proxy
 * @returns {Promise<string>}
 */
async function extractPageText(page) {
  const textContent = await page.getTextContent({
    normalizeWhitespace: false,
    disableCombineTextItems: false,
  });

  const lines = [];
  let currentLine = '';
  let lastY = null;

  for (const item of textContent.items) {
    if (!item || typeof item.str !== 'string') continue;
    const y = Array.isArray(item.transform) ? item.transform[5] : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = item.str;
    } else {
      if (currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ')) {
        currentLine += ' ';
      }
      currentLine += item.str;
    }

    if (y !== null) {
      lastY = y;
    }
    if (item.hasEOL) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = '';
      lastY = null;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines.join('\n');
}

/**
 * Extracts and lightly normalizes readable text from a PDF buffer using pdfjs-dist.
 * Throws a descriptive AppError if the file is empty, corrupted, or contains no extractable text.
 *
 * @param {Buffer} buffer - Raw PDF file bytes
 * @returns {Promise<{ text: string, numPages: number }>}
 */
async function extractTextFromPdf(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_FILE', 'The uploaded file is empty.');
  }

  if (!hasPdfMagicBytes(buffer)) {
    throw new AppError(
      415,
      'INVALID_PDF_FORMAT',
      'Invalid file content. Please upload a genuine PDF file (missing %PDF header).'
    );
  }

  let doc;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      verbosity: 0,
      disableFontFace: true,
      useSystemFonts: true,
    });
    doc = await loadingTask.promise;
  } catch (err) {
    throw new AppError(
      422,
      'CORRUPTED_PDF',
      'Unable to read this PDF file. It may be corrupted, password-protected, or malformed.'
    );
  }

  try {
    const numPages = doc.numPages || 1;
    const pageTexts = [];

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const pageText = await extractPageText(page);
      if (pageText) {
        pageTexts.push(pageText);
      }
    }

    const cleanedText = pageTexts
      .join('\n\n')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\u0000/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    const nonWhitespaceLength = cleanedText.replace(/\s+/g, '').length;
    if (nonWhitespaceLength < MIN_TEXT_LENGTH) {
      throw new AppError(
        422,
        'EMPTY_PDF_TEXT',
        'No readable text could be extracted from this PDF. Scanned or image-only PDFs are not supported—please upload a text-based PDF resume.'
      );
    }

    return {
      text: cleanedText,
      numPages,
    };
  } finally {
    if (doc && typeof doc.destroy === 'function') {
      await doc.destroy().catch(() => {});
    }
  }
}

module.exports = {
  hasPdfMagicBytes,
  extractTextFromPdf,
};

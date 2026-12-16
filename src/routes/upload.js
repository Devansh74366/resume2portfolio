const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { AppError } = require('../middleware/errorHandler');
const { extractTextFromPdf } = require('../services/pdfService');
const { parseResumeWithLLM } = require('../services/llmParser');
const { parseResumeWithFallback } = require('../services/fallbackParser');
const { normalizeProfile } = require('../services/normalizer');
const { generatePortfolio } = require('../services/portfolioGenerator');

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Sanitizes an original filename to remove path traversal characters and unsafe symbols.
 *
 * @param {string} originalName
 * @returns {string}
 */
function sanitizeFilename(originalName) {
  const base = path.basename(originalName || 'resume.pdf');
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

/**
 * Creates the upload router configured with temp directory and output directory.
 *
 * @param {{ uploadsDir: string, generatedDir: string }} options
 * @returns {import('express').Router}
 */
function createUploadRouter({ uploadsDir, generatedDir }) {
  const router = express.Router();

  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(generatedDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadsDir);
    },
    filename: (req, file, cb) => {
      const safeName = sanitizeFilename(file.originalname);
      cb(null, `${crypto.randomUUID()}-${safeName}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: MAX_FILE_SIZE_BYTES,
      files: 1,
    },
    fileFilter: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const mime = (file.mimetype || '').toLowerCase();
      const isPdfMime = mime === 'application/pdf' || mime === 'application/x-pdf';
      if (!isPdfMime || ext !== '.pdf') {
        return cb(
          new AppError(
            415,
            'INVALID_FILE_TYPE',
            'Only PDF files (.pdf) are supported. Please select a valid PDF resume.'
          )
        );
      }
      return cb(null, true);
    },
  });

  /**
   * POST /api/upload
   * Accepts a single PDF resume under the "resume" field, extracts text,
   * parses into structured JSON (Gemini first, fallback parser second),
   * normalizes data, generates a static portfolio, and deletes the temp file.
   */
  router.post('/upload', upload.single('resume'), async (req, res, next) => {
    const tempFilePath = req.file ? req.file.path : null;

    try {
      if (!req.file) {
        throw new AppError(
          400,
          'NO_FILE_SELECTED',
          'No file selected. Please choose a PDF resume to upload.'
        );
      }

      const fileBuffer = await fs.promises.readFile(tempFilePath);
      const { text } = await extractTextFromPdf(fileBuffer);

      const llmResult = await parseResumeWithLLM(text);
      let rawProfile = llmResult.profile;
      let parserUsed = llmResult.parser;
      const fallbackReason = llmResult.fallbackReason || null;

      if (!rawProfile) {
        rawProfile = parseResumeWithFallback(text);
        parserUsed = 'fallback';
      }

      const profile = normalizeProfile(rawProfile);

      // Ensure at least some meaningful resume content was extracted
      const hasAnyContent =
        Boolean(profile.name) ||
        Boolean(profile.about) ||
        profile.experience.length > 0 ||
        profile.education.length > 0 ||
        profile.projects.length > 0 ||
        Object.values(profile.skills).some((arr) => arr.length > 0);

      if (!hasAnyContent) {
        throw new AppError(
          422,
          'UNPARSEABLE_RESUME',
          'Could not extract structured resume details from this PDF. Please verify the file is a text-based resume.'
        );
      }

      const { id, portfolioUrl } = await generatePortfolio(profile, generatedDir);

      return res.status(201).json({
        id,
        portfolioUrl,
        downloadUrl: `${portfolioUrl}/download`,
        parser: parserUsed,
        fallbackReason,
        profile,
      });
    } catch (err) {
      return next(err);
    } finally {
      // Always clean up temporary uploaded PDF
      if (tempFilePath) {
        fs.promises.unlink(tempFilePath).catch(() => {});
      }
    }
  });

  return router;
}

module.exports = {
  createUploadRouter,
  sanitizeFilename,
};

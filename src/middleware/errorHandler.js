/**
 * Custom application error class for operational HTTP errors.
 */
class AppError extends Error {
  /**
   * @param {number} statusCode - HTTP status code to return
   * @param {string} code - Machine-readable error code
   * @param {string} message - User-friendly error message
   */
  constructor(statusCode, code, message) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
  }
}

/**
 * Express 404 handler for unknown routes.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({
      error: 'API endpoint not found.',
      code: 'NOT_FOUND',
    });
  }
  return res.status(404).sendFile('404.html', { root: 'public' }, (err) => {
    if (err) {
      res.status(404).type('text/plain').send('404 - Page Not Found');
    }
  });
}

/**
 * Global Express error handling middleware.
 * Handles Multer upload errors, operational AppErrors, and unexpected errors
 * without ever leaking stack traces to the client.
 *
 * @param {Error} err
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  // Handle Multer errors cleanly
  if (err && err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: 'The uploaded file exceeds the 5 MB size limit. Please upload a smaller PDF.',
        code: 'FILE_TOO_LARGE',
      });
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        error: 'Unexpected upload field. Please upload a single PDF file using the "resume" field.',
        code: 'UNEXPECTED_FILE',
      });
    }
    return res.status(400).json({
      error: 'File upload failed. Please check the file and try again.',
      code: err.code || 'UPLOAD_ERROR',
    });
  }

  // Handle malformed JSON request bodies
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: 'Invalid JSON payload in request body.',
      code: 'INVALID_JSON',
    });
  }

  // Handle known operational errors
  if (err && err.isOperational) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
  }

  // Log unexpected errors server-side only (never expose stack trace in response)
  console.error('[Server Error]', err && err.message ? err.message : err);

  return res.status(500).json({
    error: 'An unexpected server error occurred while processing your resume. Please try again.',
    code: 'INTERNAL_SERVER_ERROR',
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};

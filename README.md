# Resume2Portfolio

Turn an uploaded PDF resume into a responsive, self-contained static portfolio website with zero manual data entry.

## 1. Project Overview & Features

**Resume2Portfolio** automates the entire workflow from PDF resume upload to a polished, offline-ready personal portfolio site:

- **Drag-and-Drop & File Picker Upload:** Displays filename, file size, live upload progress, and clear validation errors.
- **Strict PDF Validation:** Enforces `.pdf` extension, MIME type, 5 MB file limit, and `%PDF` magic-byte inspection.
- **Hybrid Structured Extraction:** Uses the Google Gemini API (`@google/generative-ai`) for high-accuracy JSON extraction, with a deterministic regex/heuristic fallback parser so the app works out-of-the-box without an API key.
- **Schema Normalization & Security:** Strips empty fields/sections, blocks unsafe URL schemes (`javascript:`, `data:`), HTML-escapes all user-derived text via EJS to prevent XSS, and deletes temporary uploaded PDFs immediately after processing.
- **Self-Contained Static Output:** Generates a single `/generated/<id>/index.html` file with inline CSS, inline vanilla JS, and inline SVG icons that works offline when downloaded.
- **Responsive Portfolio Design:** Sticky navigation bar (hiding links for absent sections), dark/light theme toggle (`prefers-color-scheme`), mobile hamburger drawer, scroll-reveal animations, and accessibility landmarks.

---

## 2. Tech Stack & Rationale

| Layer | Technology | Why It Was Chosen |
|---|---|---|
| Runtime | **Node.js 18+** | Mature async I/O, built-in `crypto.randomUUID()`, and native `node --test` runner. |
| Backend | **Express.js** | Minimal, reliable HTTP routing, middleware composition, and static file serving. |
| File Upload | **Multer (v2)** | Industry-standard `multipart/form-data` parsing with built-in file size limits and filter hooks. |
| PDF Extraction | **pdfjs-dist** | Accurate text extraction with Y-coordinate line grouping and clean failure handling on corrupted/blank PDFs. |
| AI Extraction | **@google/generative-ai** | Fast structured JSON extraction from unstructured resume text via Gemini Flash. |
| Fallback Parser | **Custom Regex/Heuristics** | Zero-dependency deterministic section & contact parser ensuring 100% uptime without an API key. |
| Templating | **EJS** | Lightweight server-side HTML rendering with automatic `<%= %>` HTML-escaping against XSS. |
| Frontend | **Plain HTML + CSS + Vanilla JS** | Zero build step, instant startup, and simple deployment. |
| Security | **Helmet + express-rate-limit** | Standard HTTP security headers and API rate limiting out of the box. |

---

## 3. Architecture & Pipeline

```text
┌─────────────┐     ┌──────────────────┐     ┌───────────────────────────┐
│  PDF Upload │ ──▶ │  PDF Validation  │ ──▶ │  Text Extraction          │
│  (Multer)   │     │  (MIME + %PDF)   │     │  (pdfjs-dist)             │
└─────────────┘     └──────────────────┘     └───────────────────────────┘
                                                           │
                                                           ▼
┌─────────────┐     ┌──────────────────┐     ┌───────────────────────────┐
│  Static     │ ◀── │  Normalization   │ ◀── │  Structured Parsing       │
│  Portfolio  │     │  & XSS Guard     │     │  Gemini AI ──▶ Fallback   │
│  (EJS HTML) │     └──────────────────┘     └───────────────────────────┘
└─────────────┘
       │
       ▼
  /generated/<uuid>/index.html  ──▶  Served at /portfolio/<uuid> & Downloadable
```

---

## 4. Prerequisites, Installation & Running

### Prerequisites
- **Node.js 18+** (tested on Node.js v24)
- **npm**

### Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# (On Windows PowerShell: Copy-Item .env.example .env)

# 3. Start the server
npm start
```

Open **http://localhost:3000** in your browser.

### Additional Scripts
- `npm run dev` — Run with Node's `--watch` mode during development.
- `npm test` — Run unit and end-to-end API integration tests (`node --test`).
- `npm run generate-samples` — Regenerate synthetic sample PDFs in `samples/`.

---

## 5. API Configuration (Gemini API Key)

Resume2Portfolio works **with or without** an API key:

- **With `GEMINI_API_KEY`:** Uses Google Gemini (`gemini-2.0-flash` by default, configurable via `GEMINI_MODEL`) to extract structured JSON, strips markdown fences, retries once on malformed JSON, and falls back gracefully if the API fails.
- **Without `GEMINI_API_KEY`:** Automatically uses the built-in rule-based/regex fallback parser (`src/services/fallbackParser.js`).

### Getting a Free Gemini API Key
1. Visit [Google AI Studio](https://aistudio.google.com/app/apikey).
2. Sign in with a Google account and click **Create API Key**.
3. Copy the key into your `.env` file:
   ```env
   GEMINI_API_KEY=your_api_key_here
   PORT=3000
   ```

---

## 6. API Reference

### `GET /api/health`
Returns service health and whether a Gemini API key is configured.

**Response (`200 OK`):**
```json
{
  "status": "ok",
  "llmConfigured": false
}
```

### `POST /api/upload`
Uploads a PDF resume (`multipart/form-data`, field name `resume`, max `5 MB`), generates a static portfolio, and returns the profile JSON and URLs.

**Request:**
```bash
curl -X POST http://localhost:3000/api/upload \
  -F "resume=@samples/alex-sharma-fullstack.pdf"
```

**Success Response (`201 Created`):**
```json
{
  "id": "ad1f739a-c0bf-4a89-b8c8-47c8f4d93c19",
  "portfolioUrl": "/portfolio/ad1f739a-c0bf-4a89-b8c8-47c8f4d93c19",
  "downloadUrl": "/portfolio/ad1f739a-c0bf-4a89-b8c8-47c8f4d93c19/download",
  "parser": "fallback",
  "fallbackReason": "missing_api_key",
  "profile": {
    "name": "Alex Sharma",
    "headline": "Senior Full Stack Engineer",
    "about": "...",
    "contact": { "email": "...", "phone": "...", "location": "...", "linkedin": "...", "github": "...", "website": "..." },
    "education": [...],
    "experience": [...],
    "skills": { "Languages": [...], "Frameworks": [...], "Tools": [...], "Other": [...] },
    "projects": [...],
    "certifications": [...],
    "achievements": [...]
  }
}
```

**Error Response Example (`415` / `422` / `413` / `400`):**
```json
{
  "error": "Invalid file content. Please upload a genuine PDF file (missing %PDF header).",
  "code": "INVALID_PDF_FORMAT"
}
```

### `GET /portfolio/:id`
Serves the generated self-contained static `index.html` from `/generated/<id>/index.html`.

### `GET /portfolio/:id/download`
Downloads the generated portfolio as `portfolio.html`.

---

## 7. Screenshots

| Upload Landing Page | Error Handling (Fake PDF) |
|---|---|
| ![Upload Page](docs/screenshots/01-upload-page.png) | ![Error State](docs/screenshots/02-error-state.png) |

| Upload & Processing Progress | Generated Portfolio (Mobile 360px) |
|---|---|
| ![Loading State](docs/screenshots/03-loading-state.png) | ![Portfolio Mobile](docs/screenshots/05-portfolio-mobile.png) |

### Generated Portfolio (Desktop 1280px)
![Portfolio Desktop](docs/screenshots/04-portfolio-desktop.png)

---

## 8. Error Handling, Limitations & Future Improvements

### Error Handling Summary
All upload and parsing failures return structured JSON without exposing stack traces:
- `400 NO_FILE_SELECTED` — Request submitted without a file.
- `413 FILE_TOO_LARGE` — File exceeds the 5 MB Multer limit.
- `415 INVALID_FILE_TYPE` — Non-`.pdf` extension or MIME type.
- `415 INVALID_PDF_FORMAT` — Renamed file missing `%PDF` magic bytes.
- `422 CORRUPTED_PDF` — Unreadable, encrypted, or malformed PDF.
- `422 EMPTY_PDF_TEXT` — Scanned or image-only PDF with fewer than 30 non-whitespace characters.
- `500 INTERNAL_SERVER_ERROR` — Generic fallback for unexpected errors.

### Known Limitations
- **Scanned / Image-Only PDFs:** Optical Character Recognition (OCR) is not included; uploaded resumes must contain selectable text.
- **Complex Multi-Column Layouts:** Without a Gemini API key, the deterministic fallback parser works best on single-column resumes with standard section headings.
- **Ephemeral Local Storage:** Generated HTML folders are stored on disk under `generated/` with no database or retention cleanup daemon.

### Possible Future Improvements
- Optional OCR pre-processing (e.g., Tesseract) for scanned resumes.
- Automatic scheduled cleanup for older generated portfolios in `generated/`.
- Support for exporting a full `.zip` bundle alongside the single self-contained HTML file.

---

## 9. Synthetic Sample Data Notice

All sample resumes in `samples/` (`alex-sharma-fullstack.pdf` and `maya-chen-sparse.pdf`) belong to **fictional characters** and contain strictly synthetic, anonymised demo data.

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../server');
const { sanitizeUrl, normalizeProfile } = require('../src/services/normalizer');
const { stripCodeFences } = require('../src/services/llmParser');
const { generatePortfolio } = require('../src/services/portfolioGenerator');

function buildBlankPdfBuffer() {
  // Valid minimal single-page blank PDF 1.4 document with no text content
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>\nendobj\n',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

async function uploadBuffer(baseUrl, buffer, filename, mimeType = 'application/pdf') {
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType });
  form.append('resume', blob, filename);
  const res = await fetch(`${baseUrl}/api/upload`, {
    method: 'POST',
    body: form,
  });
  const json = await res.json();
  return { status: res.status, json };
}

describe('Unit tests: normalizer, llmParser & XSS escaping', () => {
  it('blocks dangerous URL schemes and preserves valid http/https URLs', () => {
    assert.equal(sanitizeUrl('javascript:alert(1)'), '');
    assert.equal(sanitizeUrl('data:text/html,<script>alert(1)</script>'), '');
    assert.equal(sanitizeUrl('linkedin.com/in/alex'), 'https://linkedin.com/in/alex');
    assert.equal(sanitizeUrl('https://github.com/alex'), 'https://github.com/alex');
  });

  it('strips markdown code fences from LLM output', () => {
    assert.equal(stripCodeFences('```json\n{"name":"Alex"}\n```'), '{"name":"Alex"}');
    assert.equal(stripCodeFences('```\n{"name":"Alex"}\n```'), '{"name":"Alex"}');
  });

  it('escapes HTML/script tags in generated portfolio', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r2p-xss-'));
    try {
      const profile = normalizeProfile({
        name: '<script>alert("xss")</script>Alex',
        headline: 'Developer <img src=x onerror=alert(1)>',
        about: 'Builds secure apps.',
      });
      const { filePath } = await generatePortfolio(profile, tmpDir);
      const html = fs.readFileSync(filePath, 'utf8');
      assert.equal(html.includes('<script>alert("xss")</script>'), false);
      assert.equal(html.includes('<img src=x onerror=alert(1)>'), false);
      assert.equal(html.includes('&lt;script&gt;alert(&#34;xss&#34;)&lt;/script&gt;'), true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('End-to-end API & Portfolio tests', () => {
  let server;
  let baseUrl;
  let tmpUploads;
  let tmpGenerated;
  const originalKey = process.env.GEMINI_API_KEY;

  before(async () => {
    delete process.env.GEMINI_API_KEY;
    tmpUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'r2p-uploads-'));
    tmpGenerated = fs.mkdtempSync(path.join(os.tmpdir(), 'r2p-gen-'));
    const app = createApp({ uploadsDir: tmpUploads, generatedDir: tmpGenerated });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (originalKey !== undefined) process.env.GEMINI_API_KEY = originalKey;
    if (server) await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpUploads, { recursive: true, force: true });
    fs.rmSync(tmpGenerated, { recursive: true, force: true });
  });

  it('GET /api/health returns ok', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
  });

  it('parses rich synthetic resume and serves complete portfolio + cleans temp uploads', async () => {
    const pdfPath = path.join(__dirname, '..', 'samples', 'alex-sharma-fullstack.pdf');
    const pdfBuf = fs.readFileSync(pdfPath);
    const { status, json } = await uploadBuffer(baseUrl, pdfBuf, 'alex-sharma-fullstack.pdf');

    assert.equal(status, 201);
    assert.equal(json.parser, 'fallback');
    assert.equal(json.profile.name, 'Alex Sharma');
    assert.equal(json.profile.contact.email, 'alex.sharma.dev@example.com');
    assert.equal(json.profile.experience.length, 2);
    assert.equal(json.profile.experience[0].role, 'Senior Full Stack Engineer');
    assert.equal(json.profile.experience[0].company, 'CloudNova Systems');
    assert.equal(json.profile.experience[1].role, 'Software Engineer');
    assert.equal(json.profile.experience[1].company, 'PixelForge Labs');
    assert.equal(json.profile.education.length, 1);
    assert.equal(json.profile.projects.length, 2);
    assert.equal(json.profile.certifications.length, 2);
    assert.equal(json.profile.achievements.length, 2);

    // Temp upload must be deleted
    assert.equal(fs.readdirSync(tmpUploads).length, 0);

    // Generated portfolio page
    const pageRes = await fetch(`${baseUrl}${json.portfolioUrl}`);
    assert.equal(pageRes.status, 200);
    const html = await pageRes.text();
    assert.ok(html.includes('Alex Sharma'));
    assert.ok(html.includes('href="#projects"'));
    assert.ok(html.includes('href="#experience"'));
    assert.ok(html.includes('PulseMonitor'));

    // Download endpoint
    const dlRes = await fetch(`${baseUrl}${json.downloadUrl}`);
    assert.equal(dlRes.status, 200);
    assert.ok((dlRes.headers.get('content-disposition') || '').includes('portfolio.html'));
  });

  it('hides missing sections and nav links for sparse resume', async () => {
    const pdfPath = path.join(__dirname, '..', 'samples', 'maya-chen-sparse.pdf');
    const pdfBuf = fs.readFileSync(pdfPath);
    const { status, json } = await uploadBuffer(baseUrl, pdfBuf, 'maya-chen-sparse.pdf');

    assert.equal(status, 201);
    assert.equal(json.profile.name, 'Maya Chen');
    assert.equal(json.profile.projects.length, 0);
    assert.equal(json.profile.certifications.length, 0);
    assert.equal(json.profile.achievements.length, 0);

    const pageRes = await fetch(`${baseUrl}${json.portfolioUrl}`);
    assert.equal(pageRes.status, 200);
    const html = await pageRes.text();
    assert.ok(html.includes('Maya Chen'));
    assert.ok(html.includes('href="#experience"'));
    assert.equal(html.includes('href="#projects"'), false);
    assert.equal(html.includes('id="projects"'), false);
    assert.equal(html.includes('id="recognition"'), false);
  });

  it('returns 400 when no file is uploaded', async () => {
    const res = await fetch(`${baseUrl}/api/upload`, { method: 'POST', body: new FormData() });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.code, 'NO_FILE_SELECTED');
  });

  it('returns 415 for non-PDF extension/mimetype', async () => {
    const { status, json } = await uploadBuffer(baseUrl, Buffer.from('hello world'), 'notes.txt', 'text/plain');
    assert.equal(status, 415);
    assert.equal(json.code, 'INVALID_FILE_TYPE');
  });

  it('returns 415 for .txt renamed to .pdf (missing %PDF magic bytes)', async () => {
    const { status, json } = await uploadBuffer(
      baseUrl,
      Buffer.from('This is plain text disguised as a PDF'),
      'fake.pdf',
      'application/pdf'
    );
    assert.equal(status, 415);
    assert.equal(json.code, 'INVALID_PDF_FORMAT');
    assert.equal(fs.readdirSync(tmpUploads).length, 0);
  });

  it('returns 422 for corrupted PDF', async () => {
    const { status, json } = await uploadBuffer(
      baseUrl,
      Buffer.from('%PDF-1.4\n%%corrupted-garbage-bytes'),
      'corrupted.pdf',
      'application/pdf'
    );
    assert.equal(status, 422);
    assert.equal(json.code, 'CORRUPTED_PDF');
  });

  it('returns 422 for blank/empty PDF with no extractable text', async () => {
    const blankBuf = await buildBlankPdfBuffer();
    const { status, json } = await uploadBuffer(baseUrl, blankBuf, 'blank.pdf', 'application/pdf');
    assert.equal(status, 422);
    assert.equal(json.code, 'EMPTY_PDF_TEXT');
  });

  it('returns 413 for oversized (> 5 MB) file', async () => {
    const bigBuf = Buffer.alloc(5 * 1024 * 1024 + 1024, 'a');
    bigBuf.write('%PDF-1.4\n', 0);
    const { status, json } = await uploadBuffer(baseUrl, bigBuf, 'huge.pdf', 'application/pdf');
    assert.equal(status, 413);
    assert.equal(json.code, 'FILE_TOO_LARGE');
  });

  it('blocks path traversal on /portfolio/:id', async () => {
    const res = await fetch(`${baseUrl}/portfolio/..%2Fpackage.json`);
    assert.equal(res.status, 404);
  });
});

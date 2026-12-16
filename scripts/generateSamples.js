const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const SAMPLES_DIR = path.join(__dirname, '..', 'samples');

/**
 * Writes a multi-section synthetic resume PDF using PDFKit.
 *
 * @param {string} outputPath
 * @param {function(PDFKit.PDFDocument): void} drawFn
 * @returns {Promise<void>}
 */
function createPdf(outputPath, drawFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);
    drawFn(doc);
    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

function addHeading(doc, title) {
  doc.moveDown(0.7);
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#1e293b').text(title.toUpperCase());
  doc.moveTo(doc.x, doc.y + 2).lineTo(545, doc.y + 2).strokeColor('#cbd5e1').stroke();
  doc.moveDown(0.35);
}

async function main() {
  fs.mkdirSync(SAMPLES_DIR, { recursive: true });

  // 1. Rich synthetic resume: Alex Sharma
  await createPdf(path.join(SAMPLES_DIR, 'alex-sharma-fullstack.pdf'), (doc) => {
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#0f172a').text('Alex Sharma');
    doc.font('Helvetica').fontSize(12).fillColor('#334155').text('Senior Full Stack Engineer');
    doc.fontSize(9.5).fillColor('#475569').text(
      'alex.sharma.dev@example.com | +91 98765 43210 | Bengaluru, India'
    );
    doc.text(
      'https://linkedin.com/in/alex-sharma-dev | https://github.com/alexsharma-dev | https://alexsharma.example.dev'
    );

    addHeading(doc, 'Summary');
    doc.font('Helvetica').fontSize(10).fillColor('#1e293b').text(
      'Full Stack Engineer with 4+ years of experience building scalable web applications, RESTful APIs, and cloud-native microservices using TypeScript, React, Node.js, and PostgreSQL.'
    );

    addHeading(doc, 'Experience');
    doc.font('Helvetica-Bold').fontSize(10.5).text('Senior Full Stack Engineer | CloudNova Systems | Jan 2023 - Present');
    doc.font('Helvetica').fontSize(10).list([
      'Architected a multi-tenant analytics dashboard serving 45,000+ monthly active users with React, TypeScript, and Express.',
      'Reduced p95 API latency by 42% through PostgreSQL query optimization and Redis caching.',
      'Led CI/CD automation using GitHub Actions and Docker, cutting deployment time from 25 minutes to 4 minutes.',
    ]);

    doc.moveDown(0.4);
    doc.font('Helvetica-Bold').fontSize(10.5).text('Software Engineer | PixelForge Labs | Jul 2021 - Dec 2022');
    doc.font('Helvetica').fontSize(10).list([
      'Built real-time collaborative task boards using Node.js, WebSockets, and MongoDB.',
      'Implemented role-based access control and automated end-to-end test suites covering 85% of critical flows.',
    ]);

    addHeading(doc, 'Education');
    doc.font('Helvetica-Bold').fontSize(10.5).text('National Institute of Technology Karnataka');
    doc.font('Helvetica').fontSize(10).text('B.Tech in Computer Science and Engineering | 2017 - 2021 | CGPA: 8.9/10');

    addHeading(doc, 'Technical Skills');
    doc.font('Helvetica').fontSize(10);
    doc.text('Languages: TypeScript, JavaScript, Python, SQL, HTML5, CSS3');
    doc.text('Frameworks: React, Next.js, Node.js, Express.js, Tailwind CSS, Jest');
    doc.text('Tools: PostgreSQL, MongoDB, Redis, Docker, GitHub Actions, AWS, Git');
    doc.text('Other: REST APIs, Microservices, System Design, Agile');

    addHeading(doc, 'Projects');
    doc.font('Helvetica-Bold').fontSize(10.5).text('PulseMonitor | https://github.com/alexsharma-dev/pulsemonitor');
    doc.font('Helvetica').fontSize(10).text('Tech Stack: Node.js, Express, React, PostgreSQL, Docker');
    doc.list([
      'Built a lightweight uptime monitoring platform with automated webhook alerts and historical SLA charts.',
    ]);

    doc.moveDown(0.3);
    doc.font('Helvetica-Bold').fontSize(10.5).text('DocuFlow | https://github.com/alexsharma-dev/docuflow');
    doc.font('Helvetica').fontSize(10).text('Tech Stack: TypeScript, Vite, Node.js');
    doc.list([
      'CLI tool that converts structured markdown folders into accessible static documentation sites.',
    ]);

    addHeading(doc, 'Certifications');
    doc.font('Helvetica').fontSize(10).list([
      'AWS Certified Developer - Associate (2023)',
      'MongoDB Certified Developer Associate (2022)',
    ]);

    addHeading(doc, 'Achievements');
    doc.font('Helvetica').fontSize(10).list([
      'Winner, FinTech Track - National Open Source Hackathon 2022',
      'Published open-source TypeScript validation library with 600+ GitHub stars',
    ]);
  });

  // 2. Sparse synthetic resume: Maya Chen (no projects, certifications, or achievements)
  await createPdf(path.join(SAMPLES_DIR, 'maya-chen-sparse.pdf'), (doc) => {
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#0f172a').text('Maya Chen');
    doc.font('Helvetica').fontSize(12).fillColor('#334155').text('Junior Backend Developer');
    doc.fontSize(9.5).fillColor('#475569').text(
      'maya.chen.demo@example.com | San Francisco, CA | https://linkedin.com/in/maya-chen-demo'
    );

    addHeading(doc, 'Experience');
    doc.font('Helvetica-Bold').fontSize(10.5).text('Backend Engineering Intern | Northstar Data | Jun 2023 - Aug 2023');
    doc.font('Helvetica').fontSize(10).list([
      'Developed Python and FastAPI endpoints for internal data ingestion pipelines.',
      'Wrote unit tests and improved SQL query throughput for reporting tables.',
    ]);

    addHeading(doc, 'Education');
    doc.font('Helvetica-Bold').fontSize(10.5).text('San Jose State University');
    doc.font('Helvetica').fontSize(10).text('B.S. in Software Engineering | 2020 - 2024 | GPA: 3.7/4.0');

    addHeading(doc, 'Skills');
    doc.font('Helvetica').fontSize(10);
    doc.text('Languages: Python, SQL, JavaScript');
    doc.text('Frameworks: FastAPI, Express');
    doc.text('Tools: PostgreSQL, Git, Docker');
  });

  console.log('Generated synthetic sample resumes in:', SAMPLES_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

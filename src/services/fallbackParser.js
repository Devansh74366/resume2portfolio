/**
 * Rule-based / regex fallback resume parser.
 * Used when GEMINI_API_KEY is not configured or when the Gemini API call fails.
 * Never invents details not present in the resume text.
 */

const SECTION_PATTERNS = [
  { key: 'about', regex: /^(?:about(?:\s+me)?|summary|professional\s+summary|executive\s+summary|profile|career\s+objective|objective)$/i },
  { key: 'experience', regex: /^(?:experience|work\s+experience|professional\s+experience|employment(?:\s+history)?|internships?|relevant\s+experience)$/i },
  { key: 'education', regex: /^(?:education|academic\s+background|academics|educational\s+qualifications|qualifications)$/i },
  { key: 'skills', regex: /^(?:skills|technical\s+skills|core\s+competencies|technologies|tech\s+stack|skills\s*(?:&|and)\s*tools)$/i },
  { key: 'projects', regex: /^(?:projects|personal\s+projects|key\s+projects|academic\s+projects|selected\s+projects|notable\s+projects)$/i },
  { key: 'certifications', regex: /^(?:certifications?|certificates?|licenses?\s*(?:&|and)\s*certifications?|certifications?\s*(?:&|and)\s*courses)$/i },
  { key: 'achievements', regex: /^(?:achievements?|awards?|honors?(?:\s*(?:&|and)\s*awards?)?|accomplishments?|achievements?\s*(?:&|and)\s*awards?)$/i },
];

const MONTHS = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const DATE_TOKEN = `(?:${MONTHS}\\s+\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4})`;
const DATE_RANGE_REGEX = new RegExp(
  `(${DATE_TOKEN})\\s*(?:-|–|—|to)\\s*(${DATE_TOKEN}|Present|Current|Now|Ongoing)`,
  'i'
);

const SKILL_DICTIONARIES = {
  Languages: new Set([
    'javascript', 'typescript', 'python', 'java', 'c', 'c++', 'c#', 'go', 'golang',
    'rust', 'ruby', 'php', 'swift', 'kotlin', 'scala', 'r', 'sql', 'html', 'html5',
    'css', 'css3', 'sass', 'scss', 'bash', 'shell', 'powershell', 'dart', 'perl', 'elixir',
  ]),
  Frameworks: new Set([
    'react', 'react.js', 'reactjs', 'next.js', 'nextjs', 'vue', 'vue.js', 'vuejs',
    'nuxt', 'angular', 'svelte', 'node.js', 'nodejs', 'express', 'express.js', 'expressjs',
    'fastify', 'nestjs', 'django', 'flask', 'fastapi', 'spring', 'spring boot',
    'rails', 'ruby on rails', 'laravel', 'asp.net', 'tailwind', 'tailwindcss',
    'bootstrap', 'material ui', 'mui', 'redux', 'graphql', 'prisma', 'sequelize',
    'mongoose', 'jest', 'vitest', 'cypress', 'playwright', 'pytorch', 'tensorflow',
  ]),
  Tools: new Set([
    'git', 'github', 'gitlab', 'bitbucket', 'docker', 'kubernetes', 'k8s', 'aws',
    'azure', 'gcp', 'google cloud', 'terraform', 'ansible', 'jenkins', 'github actions',
    'ci/cd', 'linux', 'nginx', 'apache', 'webpack', 'vite', 'babel', 'eslint',
    'prettier', 'postman', 'figma', 'jira', 'confluence', 'vscode', 'vs code',
    'postgresql', 'postgres', 'mysql', 'sqlite', 'mongodb', 'redis', 'elasticsearch',
    'firebase', 'supabase', 'vercel', 'netlify', 'heroku', 'npm', 'pnpm', 'yarn',
  ]),
};

/**
 * Strips leading bullet characters from a line.
 *
 * @param {string} line
 * @returns {string}
 */
function stripBullet(line) {
  return line.replace(/^[\s•●◦▪▫‣\-–—*]+/, '').trim();
}

/**
 * Checks whether a line starts with a bullet marker.
 *
 * @param {string} line
 * @returns {boolean}
 */
function isBulletLine(line) {
  return /^\s*(?:[•●◦▪▫‣*]|-\s+|–\s+)/.test(line);
}

/**
 * Checks if a line is a purely decorative divider (e.g. "----" or "____").
 *
 * @param {string} line
 * @returns {boolean}
 */
function isDividerLine(line) {
  return /^[\s\-_=~•·|]+$/.test(line);
}

/**
 * Matches a line against known resume section headers.
 *
 * @param {string} line
 * @returns {string | null} Section key or null
 */
function detectSectionHeading(line) {
  const cleaned = line.replace(/[:\-–—_]+$/g, '').trim();
  if (!cleaned || cleaned.length > 50) return null;
  for (const { key, regex } of SECTION_PATTERNS) {
    if (regex.test(cleaned)) {
      return key;
    }
  }
  return null;
}

/**
 * Extracts contact details (email, phone, location, linkedin, github, website) from header/full text.
 *
 * @param {string[]} headerLines
 * @param {string} fullText
 * @returns {object}
 */
function extractContact(headerLines, fullText) {
  const headerText = headerLines.join('\n');

  const emailMatch = fullText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const email = emailMatch ? emailMatch[0] : '';

  const linkedinMatch = fullText.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_.-]+(?:\/)?/i);
  const linkedin = linkedinMatch ? linkedinMatch[0] : '';

  // Prefer GitHub profile URL (only 1 path segment after github.com/) from header first
  const githubProfileRegex = /(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_-]+)(?:\/)?(?![a-zA-Z0-9_.-])/i;
  const headerGithub = headerText.match(githubProfileRegex);
  const anyGithub = fullText.match(githubProfileRegex);
  const github = headerGithub ? headerGithub[0] : (anyGithub ? anyGithub[0] : '');

  // Phone: check header first, then full text, excluding date ranges
  const phoneRegex = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,5}[\s.-]?)\d{3,5}[\s.-]?\d{3,5}/g;
  const extractPhone = (txt) => {
    const matches = txt.match(phoneRegex) || [];
    for (const m of matches) {
      const candidate = m.trim();
      if (/^\d{4}\s*[-–—]\s*\d{4}$/.test(candidate)) continue;
      const digits = candidate.replace(/\D/g, '');
      if (digits.length >= 8 && digits.length <= 15) {
        return candidate;
      }
    }
    return '';
  };
  const phone = extractPhone(headerText) || extractPhone(fullText);

  // Website: URL in header that is not linkedin or github
  let website = '';
  const urlMatches = headerText.match(/https?:\/\/[^\s|,;]+/gi) || [];
  for (const url of urlMatches) {
    if (!/linkedin\.com|github\.com/i.test(url)) {
      website = url;
      break;
    }
  }

  // Location: look in header lines for "City, State/Country" tokens
  let location = '';
  for (const rawLine of headerLines) {
    const cleaned = rawLine
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '')
      .replace(/https?:\/\/[^\s|,;]+/gi, '')
      .replace(/(?:www\.)?(?:linkedin|github)\.com\/[^\s|,;]+/gi, '')
      .trim();

    const segments = cleaned.split(/[|•·]/).map((s) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      if (phone && seg.includes(phone)) continue;
      if (/^[A-Za-z.\s]+,\s*[A-Za-z.\s]{2,25}$/.test(seg) && seg.length <= 45) {
        location = seg;
        break;
      }
    }
    if (location) break;
  }

  return { email, phone, location, linkedin, github, website };
}

/**
 * Extracts name and headline from header lines above the first section heading.
 *
 * @param {string[]} headerLines
 * @param {object} contact
 * @returns {{ name: string, headline: string }}
 */
function extractIdentity(headerLines, contact) {
  let name = '';
  let headline = '';

  const isContactHeavyLine = (line) => {
    if (/@/.test(line)) return true;
    if (/linkedin\.com|github\.com|https?:\/\//i.test(line)) return true;
    if (contact.phone && line.includes(contact.phone)) return true;
    if (contact.location && line.trim() === contact.location) return true;
    const pipeSegments = line.split(/[|•·]/).length;
    if (pipeSegments >= 3) return true;
    return false;
  };

  for (const line of headerLines) {
    const trimmed = line.trim();
    if (!trimmed || isDividerLine(trimmed)) continue;
    if (isContactHeavyLine(trimmed)) continue;

    if (!name) {
      name = trimmed;
      continue;
    }

    if (!headline && trimmed.length <= 120) {
      headline = trimmed;
      break;
    }
  }

  return { name, headline };
}

/**
 * Extracts a date range from a line and returns the remaining text alongside start/end dates.
 *
 * @param {string} line
 * @returns {{ startDate: string, endDate: string, remainder: string } | null}
 */
function extractDateRange(line) {
  const match = line.match(DATE_RANGE_REGEX);
  if (!match) return null;
  const startDate = match[1].trim();
  const endDate = match[2].trim();
  const remainder = line
    .replace(match[0], '')
    .replace(/[()[\]]/g, ' ')
    .replace(/\s*\|\s*\|\s*/g, ' | ')
    .replace(/^[|•·\-–—\s]+|[|•·\-–—\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { startDate, endDate, remainder };
}

/**
 * Classifies a skill token into Languages, Frameworks, Tools, or Other.
 *
 * @param {string} skill
 * @returns {'Languages' | 'Frameworks' | 'Tools' | 'Other'}
 */
function classifySkill(skill) {
  const lower = skill.toLowerCase();
  if (SKILL_DICTIONARIES.Languages.has(lower)) return 'Languages';
  if (SKILL_DICTIONARIES.Frameworks.has(lower)) return 'Frameworks';
  if (SKILL_DICTIONARIES.Tools.has(lower)) return 'Tools';
  return 'Other';
}

/**
 * Parses the Skills section into categorized buckets.
 *
 * @param {string[]} lines
 * @returns {{ Languages: string[], Frameworks: string[], Tools: string[], Other: string[] }}
 */
function parseSkills(lines) {
  const skills = { Languages: [], Frameworks: [], Tools: [], Other: [] };

  const addSkill = (category, item) => {
    const clean = stripBullet(item).trim();
    if (!clean || clean.length > 60) return;
    if (!skills[category].includes(clean)) {
      skills[category].push(clean);
    }
  };

  for (const rawLine of lines) {
    const line = stripBullet(rawLine);
    if (!line) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx > 0 && colonIdx < 32) {
      const label = line.slice(0, colonIdx).trim().toLowerCase();
      const rest = line.slice(colonIdx + 1).trim();
      const items = rest.split(/[,;|•·]/).map((s) => s.trim()).filter(Boolean);

      let targetCat = null;
      if (/lang/i.test(label)) targetCat = 'Languages';
      else if (/framework|librar/i.test(label)) targetCat = 'Frameworks';
      else if (/tool|devops|cloud|database|db|platform/i.test(label)) targetCat = 'Tools';
      else if (/other|soft|method|concept/i.test(label)) targetCat = 'Other';

      for (const item of items) {
        addSkill(targetCat || classifySkill(item), item);
      }
      continue;
    }

    const items = line.split(/[,;|•·]/).map((s) => s.trim()).filter(Boolean);
    for (const item of items) {
      addSkill(classifySkill(item), item);
    }
  }

  return skills;
}

/**
 * Splits a role/company header string into role and company.
 *
 * @param {string} text
 * @returns {{ role: string, company: string }}
 */
function splitRoleAndCompany(text) {
  const cleaned = text.replace(/^[|•·\-–—\s]+|[|•·\-–—\s]+$/g, '').trim();
  if (!cleaned) return { role: '', company: '' };

  if (/\s+at\s+/i.test(cleaned)) {
    const [role, company] = cleaned.split(/\s+at\s+/i);
    return { role: role.trim(), company: (company || '').trim() };
  }

  const sepMatch = cleaned.split(/\s*(?:\||—|–| - | @ )\s*/);
  if (sepMatch.length >= 2) {
    return {
      role: sepMatch[0].trim(),
      company: sepMatch.slice(1).join(' - ').trim(),
    };
  }

  return { role: cleaned, company: '' };
}

/**
 * Parses the Experience section into structured job entries.
 *
 * @param {string[]} lines
 * @returns {Array<{ company: string, role: string, startDate: string, endDate: string, description: string[] }>}
 */
function parseExperience(lines) {
  const entries = [];
  let current = null;

  const pushCurrent = () => {
    if (current && (current.company || current.role || current.description.length > 0)) {
      entries.push(current);
    }
    current = null;
  };

  const appendDescriptionLine = (text) => {
    const cleaned = text.replace(/([a-zA-Z])-\s+([a-z])/g, '$1-$2').trim();
    if (!cleaned) return;
    if (!current) {
      current = { company: '', role: '', startDate: '', endDate: '', description: [] };
    }
    const prevIdx = current.description.length - 1;
    if (
      prevIdx >= 0 &&
      !/[.!?]$/.test(current.description[prevIdx]) &&
      (/^[a-z]/.test(cleaned) || cleaned.split(/\s+/).length <= 4)
    ) {
      current.description[prevIdx] = `${current.description[prevIdx]} ${cleaned}`.replace(/\s{2,}/g, ' ');
    } else {
      current.description.push(cleaned);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (isBulletLine(raw)) {
      const bullet = stripBullet(trimmed);
      if (bullet) {
        if (!current) {
          current = { company: '', role: '', startDate: '', endDate: '', description: [] };
        }
        current.description.push(bullet.replace(/([a-zA-Z])-\s+([a-z])/g, '$1-$2'));
      }
      continue;
    }

    const dateInfo = extractDateRange(trimmed);
    if (dateInfo) {
      if (current && !current.startDate && current.description.length === 0 && !current.company && current.role) {
        current.startDate = dateInfo.startDate;
        current.endDate = dateInfo.endDate;
        if (dateInfo.remainder) {
          current.company = dateInfo.remainder;
        }
        continue;
      }

      pushCurrent();
      const { role, company } = splitRoleAndCompany(dateInfo.remainder);
      current = {
        company,
        role,
        startDate: dateInfo.startDate,
        endDate: dateInfo.endDate,
        description: [],
      };
      continue;
    }

    const nextLine = lines[i + 1] ? lines[i + 1].trim() : '';
    const nextHasDate = nextLine ? Boolean(extractDateRange(nextLine)) : false;
    const prevDescIdx = current ? current.description.length - 1 : -1;
    const isWrappedContinuation =
      prevDescIdx >= 0 &&
      !/[.!?]$/.test(current.description[prevDescIdx]) &&
      (/^[a-z]/.test(trimmed) || trimmed.split(/\s+/).length <= 4);

    if (isWrappedContinuation) {
      appendDescriptionLine(trimmed);
      continue;
    }

    // A short line without period right after a role+date that still lacks a company
    if (
      current &&
      current.role &&
      !current.company &&
      current.description.length === 0 &&
      trimmed.length < 60 &&
      !/[.!?]$/.test(trimmed)
    ) {
      current.company = trimmed;
      continue;
    }

    if ((nextHasDate && !/[.!?]$/.test(trimmed)) || !current) {
      pushCurrent();
      const { role, company } = splitRoleAndCompany(trimmed);
      current = { company, role, startDate: '', endDate: '', description: [] };
      continue;
    }

    appendDescriptionLine(trimmed);
  }

  pushCurrent();
  return entries;
}

/**
 * Parses the Education section into structured education entries.
 *
 * @param {string[]} lines
 * @returns {Array<{ institution: string, degree: string, field: string, startDate: string, endDate: string, grade: string }>}
 */
function parseEducation(lines) {
  const entries = [];
  let current = null;

  const degreeKeywords = /\b(?:B\.?Tech|B\.?E\.?|B\.?S\.?|B\.?Sc|M\.?Tech|M\.?S\.?|M\.?Sc|M\.?B\.?A\.?|Ph\.?D\.?|Bachelor|Master|Associate|Diploma|Certificate|High School)\b/i;
  const institutionKeywords = /\b(?:University|Institute|College|School|Academy|Polytechnic|NIT|IIT|MIT)\b/i;
  const gradeRegex = /(?:(?:CGPA|GPA|Grade|Percentage|Score)\s*[:\-]?\s*([0-9.]+\s*(?:\/\s*[0-9.]+)?%?)|([0-9.]+\s*\/\s*(?:4\.0|4|10\.0|10)))/i;

  const pushCurrent = () => {
    if (current && (current.institution || current.degree || current.field)) {
      entries.push(current);
    }
    current = null;
  };

  for (const raw of lines) {
    const line = stripBullet(raw);
    if (!line) continue;

    let working = line;
    let grade = '';
    const gradeMatch = working.match(gradeRegex);
    if (gradeMatch) {
      grade = (gradeMatch[1] || gradeMatch[2] || gradeMatch[0]).trim();
      working = working.replace(gradeMatch[0], '').replace(/[|•·,;\s]+$/, '').trim();
    }

    let startDate = '';
    let endDate = '';
    const dateInfo = extractDateRange(working);
    if (dateInfo) {
      startDate = dateInfo.startDate;
      endDate = dateInfo.endDate;
      working = dateInfo.remainder;
    } else {
      const singleYear = working.match(/\b((?:19|20)\d{2})\b/);
      if (singleYear) {
        endDate = singleYear[1];
        working = working.replace(singleYear[0], '').replace(/[|•·()\-,\s]+$/, '').trim();
      }
    }

    const hasDegree = degreeKeywords.test(working);
    const hasInstitution = institutionKeywords.test(working);

    if (!current || (hasDegree && current.degree) || (hasInstitution && current.institution)) {
      pushCurrent();
      current = { institution: '', degree: '', field: '', startDate: '', endDate: '', grade: '' };
    }

    if (startDate) current.startDate = current.startDate || startDate;
    if (endDate) current.endDate = current.endDate || endDate;
    if (grade) current.grade = current.grade || grade;

    const parts = working.split(/\s*(?:\||—|–| - )\s*/).map((p) => p.trim()).filter(Boolean);
    for (const part of parts) {
      if (institutionKeywords.test(part) && !current.institution) {
        current.institution = part;
      } else if (degreeKeywords.test(part) && !current.degree) {
        const inMatch = part.match(/^(.+?)\s+(?:in|of)\s+(.+)$/i);
        if (inMatch && !/Bachelor of|Master of/i.test(part)) {
          current.degree = inMatch[1].trim();
          current.field = current.field || inMatch[2].trim();
        } else {
          const commaSplit = part.split(',').map((s) => s.trim());
          current.degree = commaSplit[0];
          if (commaSplit[1] && !current.field) {
            current.field = commaSplit.slice(1).join(', ');
          }
        }
      } else if (!current.institution) {
        current.institution = part;
      } else if (!current.degree) {
        current.degree = part;
      } else if (!current.field) {
        current.field = part;
      }
    }
  }

  pushCurrent();
  return entries;
}

/**
 * Parses the Projects section into structured project cards.
 *
 * @param {string[]} lines
 * @returns {Array<{ title: string, description: string, techStack: string[], link: string }>}
 */
function parseProjects(lines) {
  const projects = [];
  let current = null;

  const pushCurrent = () => {
    if (current && (current.title || current.description)) {
      current.description = current.description.trim();
      projects.push(current);
    }
    current = null;
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Extract any URL on this line
    const urlMatch = trimmed.match(/https?:\/\/[^\s|,;)]+/i);
    const linkFound = urlMatch ? urlMatch[0] : '';

    // Check explicit Tech Stack line
    if (/^(?:tech(?:\s*stack)?|technologies|tools|built\s+with)\s*:/i.test(stripBullet(trimmed))) {
      if (!current) {
        current = { title: '', description: '', techStack: [], link: '' };
      }
      const rest = stripBullet(trimmed).replace(/^[^:]+:/, '').trim();
      const stack = rest.split(/[,|•·]/).map((s) => s.trim()).filter(Boolean);
      current.techStack.push(...stack);
      if (linkFound && !current.link) current.link = linkFound;
      continue;
    }

    // Check explicit Link line
    if (/^(?:link|url|repo|repository|github|demo)\s*:/i.test(stripBullet(trimmed))) {
      if (current && linkFound && !current.link) {
        current.link = linkFound;
      }
      continue;
    }

    if (isBulletLine(raw)) {
      const bullet = stripBullet(trimmed.replace(linkFound, '')).trim();
      if (!current) {
        current = { title: '', description: '', techStack: [], link: linkFound };
      }
      if (bullet) {
        current.description = current.description ? `${current.description} ${bullet}` : bullet;
      }
      if (linkFound && !current.link) current.link = linkFound;
      continue;
    }

    // Non-bullet line: likely a new project header if current already has a description or no current exists
    const cleanHeader = trimmed.replace(linkFound, '').replace(/[|•·\-–—\s]+$/, '').trim();
    if (!current || current.description.length > 0) {
      pushCurrent();
      const parts = cleanHeader.split(/\s*(?:\||—|–)\s*/).map((p) => p.trim()).filter(Boolean);
      const title = parts[0] || cleanHeader;
      const techStack = [];
      if (parts[1]) {
        techStack.push(...parts[1].split(',').map((s) => s.trim()).filter(Boolean));
      }
      current = {
        title,
        description: '',
        techStack,
        link: linkFound,
      };
    } else {
      current.description = current.description ? `${current.description} ${cleanHeader}` : cleanHeader;
      if (linkFound && !current.link) current.link = linkFound;
    }
  }

  pushCurrent();
  return projects;
}

/**
 * Parses a simple list section (Certifications or Achievements).
 *
 * @param {string[]} lines
 * @returns {string[]}
 */
function parseSimpleList(lines) {
  const items = [];
  for (const raw of lines) {
    const cleaned = stripBullet(raw).trim();
    if (cleaned && !isDividerLine(cleaned)) {
      items.push(cleaned);
    }
  }
  return items;
}

/**
 * Parses resume plain text using deterministic rules and regex heuristics.
 *
 * @param {string} resumeText - Extracted plain text from PDF
 * @returns {object} Structured profile object matching the application schema
 */
function parseResumeWithFallback(resumeText) {
  const allLines = resumeText
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim());

  const headerLines = [];
  const sections = {
    about: [],
    experience: [],
    education: [],
    skills: [],
    projects: [],
    certifications: [],
    achievements: [],
  };

  let activeSection = null;
  for (const line of allLines) {
    if (!line || isDividerLine(line)) continue;
    const heading = detectSectionHeading(line);
    if (heading) {
      activeSection = heading;
      continue;
    }
    if (!activeSection) {
      headerLines.push(line);
    } else {
      sections[activeSection].push(line);
    }
  }

  const contact = extractContact(headerLines, resumeText);
  const { name, headline } = extractIdentity(headerLines, contact);
  const education = parseEducation(sections.education);
  const experience = parseExperience(sections.experience);
  const skills = parseSkills(sections.skills);
  const projects = parseProjects(sections.projects);
  const certifications = parseSimpleList(sections.certifications);
  const achievements = parseSimpleList(sections.achievements);

  let about = sections.about
    .map((l) => stripBullet(l))
    .join(' ')
    .replace(/([a-zA-Z])-\s+([a-z])/g, '$1-$2')
    .trim();
  if (!about) {
    // Compose a strictly factual summary from extracted resume elements only
    const parts = [];
    if (headline) {
      parts.push(name ? `${name} is a ${headline}.` : `${headline}.`);
    }
    if (experience.length > 0) {
      const latest = experience[0];
      if (latest.role && latest.company) {
        parts.push(`Experienced as ${latest.role} at ${latest.company}.`);
      }
    } else if (education.length > 0 && education[0].degree && education[0].institution) {
      parts.push(`Pursuing or completed ${education[0].degree} at ${education[0].institution}.`);
    }
    const flatSkills = [
      ...skills.Languages,
      ...skills.Frameworks,
      ...skills.Tools,
    ].slice(0, 5);
    if (flatSkills.length > 0) {
      parts.push(`Core technical skills include ${flatSkills.join(', ')}.`);
    }
    about = parts.join(' ').trim();
  }

  return {
    name,
    headline,
    about,
    contact,
    education,
    experience,
    skills,
    projects,
    certifications,
    achievements,
  };
}

module.exports = {
  parseResumeWithFallback,
};

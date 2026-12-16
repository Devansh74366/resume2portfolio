/**
 * Normalizes, sanitizes, and validates a parsed resume profile against the strict schema.
 * Removes empty fields/sections and blocks unsafe URL schemes (e.g. javascript:).
 */

/**
 * Cleans a string value by trimming and collapsing excessive whitespace.
 *
 * @param {*} value
 * @returns {string}
 */
function cleanString(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Sanitizes a URL so only safe http(s) URLs are preserved.
 * Prepends https:// if a bare domain like "linkedin.com/in/..." is given.
 *
 * @param {*} value
 * @returns {string}
 */
function sanitizeUrl(value) {
  const raw = cleanString(value);
  if (!raw) return '';

  // Block dangerous schemes
  if (/^(?:javascript|data|vbscript|file):/i.test(raw)) {
    return '';
  }

  let normalized = raw;
  if (!/^https?:\/\//i.test(normalized)) {
    if (/^(?:www\.)?[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/.*)?$/i.test(normalized)) {
      normalized = `https://${normalized}`;
    } else {
      return '';
    }
  }

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

/**
 * Deduplicates and cleans an array of strings, removing empty items.
 *
 * @param {*} list
 * @returns {string[]}
 */
function cleanStringArray(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const cleaned = cleanString(item);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

/**
 * Normalizes and validates a raw parsed profile object into the canonical schema.
 * Removes empty items and guarantees every expected property exists with valid types.
 *
 * @param {object} rawProfile
 * @returns {object} Normalized profile object
 */
function normalizeProfile(rawProfile) {
  const src = rawProfile && typeof rawProfile === 'object' ? rawProfile : {};
  const srcContact = src.contact && typeof src.contact === 'object' ? src.contact : {};
  const srcSkills = src.skills && typeof src.skills === 'object' ? src.skills : {};

  const email = cleanString(srcContact.email);
  const validEmail = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email) ? email : '';

  const contact = {
    email: validEmail,
    phone: cleanString(srcContact.phone),
    location: cleanString(srcContact.location),
    linkedin: sanitizeUrl(srcContact.linkedin),
    github: sanitizeUrl(srcContact.github),
    website: sanitizeUrl(srcContact.website),
  };

  const education = Array.isArray(src.education)
    ? src.education
        .filter((e) => e && typeof e === 'object')
        .map((e) => ({
          institution: cleanString(e.institution),
          degree: cleanString(e.degree),
          field: cleanString(e.field),
          startDate: cleanString(e.startDate),
          endDate: cleanString(e.endDate),
          grade: cleanString(e.grade),
        }))
        .filter((e) => e.institution || e.degree || e.field)
    : [];

  const experience = Array.isArray(src.experience)
    ? src.experience
        .filter((e) => e && typeof e === 'object')
        .map((e) => ({
          company: cleanString(e.company),
          role: cleanString(e.role),
          startDate: cleanString(e.startDate),
          endDate: cleanString(e.endDate),
          description: cleanStringArray(e.description),
        }))
        .filter((e) => e.company || e.role || e.description.length > 0)
    : [];

  const skills = {
    Languages: cleanStringArray(srcSkills.Languages),
    Frameworks: cleanStringArray(srcSkills.Frameworks),
    Tools: cleanStringArray(srcSkills.Tools),
    Other: cleanStringArray(srcSkills.Other),
  };

  const projects = Array.isArray(src.projects)
    ? src.projects
        .filter((p) => p && typeof p === 'object')
        .map((p) => ({
          title: cleanString(p.title),
          description: cleanString(p.description),
          techStack: cleanStringArray(p.techStack),
          link: sanitizeUrl(p.link),
        }))
        .filter((p) => p.title || p.description)
    : [];

  const certifications = cleanStringArray(src.certifications);
  const achievements = cleanStringArray(src.achievements);

  return {
    name: cleanString(src.name),
    headline: cleanString(src.headline),
    about: cleanString(src.about),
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
  normalizeProfile,
  sanitizeUrl,
};

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ejs = require('ejs');

const TEMPLATE_PATH = path.join(__dirname, '..', 'templates', 'portfolio.ejs');

/**
 * Generates a self-contained static HTML portfolio file from a normalized profile.
 *
 * @param {object} profile - Normalized resume profile matching the canonical schema
 * @param {string} generatedDir - Base directory where generated portfolios are stored
 * @returns {Promise<{ id: string, filePath: string, portfolioUrl: string }>}
 */
async function generatePortfolio(profile, generatedDir) {
  const id = crypto.randomUUID();
  const folderPath = path.join(generatedDir, id);
  const filePath = path.join(folderPath, 'index.html');

  await fs.promises.mkdir(folderPath, { recursive: true });

  const skillCategories = Object.entries(profile.skills || {})
    .filter(([, items]) => Array.isArray(items) && items.length > 0)
    .map(([category, items]) => ({ category, items }));

  const hasContact = Object.values(profile.contact || {}).some((val) => Boolean(val));
  const hasAbout = Boolean(profile.about);
  const hasExperience = Array.isArray(profile.experience) && profile.experience.length > 0;
  const hasEducation = Array.isArray(profile.education) && profile.education.length > 0;
  const hasSkills = skillCategories.length > 0;
  const hasProjects = Array.isArray(profile.projects) && profile.projects.length > 0;
  const hasCertifications = Array.isArray(profile.certifications) && profile.certifications.length > 0;
  const hasAchievements = Array.isArray(profile.achievements) && profile.achievements.length > 0;
  const hasRecognition = hasCertifications || hasAchievements;

  const html = await ejs.renderFile(TEMPLATE_PATH, {
    profile,
    skillCategories,
    sections: {
      about: hasAbout,
      experience: hasExperience,
      education: hasEducation,
      skills: hasSkills,
      projects: hasProjects,
      certifications: hasCertifications,
      achievements: hasAchievements,
      recognition: hasRecognition,
      contact: hasContact,
    },
  });

  await fs.promises.writeFile(filePath, html, 'utf8');

  return {
    id,
    filePath,
    portfolioUrl: `/portfolio/${id}`,
  };
}

module.exports = {
  generatePortfolio,
};

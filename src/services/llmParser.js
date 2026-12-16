const { GoogleGenerativeAI } = require('@google/generative-ai');

const SCHEMA_TEMPLATE = `{
  "name": "",
  "headline": "",
  "about": "",
  "contact": {
    "email": "",
    "phone": "",
    "location": "",
    "linkedin": "",
    "github": "",
    "website": ""
  },
  "education": [
    {
      "institution": "",
      "degree": "",
      "field": "",
      "startDate": "",
      "endDate": "",
      "grade": ""
    }
  ],
  "experience": [
    {
      "company": "",
      "role": "",
      "startDate": "",
      "endDate": "",
      "description": [""]
    }
  ],
  "skills": {
    "Languages": [],
    "Frameworks": [],
    "Tools": [],
    "Other": []
  },
  "projects": [
    {
      "title": "",
      "description": "",
      "techStack": [],
      "link": ""
    }
  ],
  "certifications": [""],
  "achievements": [""]
}`;

/**
 * Strips leading/trailing markdown code fences (e.g. ```json ... ```) from LLM output.
 *
 * @param {string} raw
 * @returns {string}
 */
function stripCodeFences(raw) {
  if (typeof raw !== 'string') return '';
  let text = raw.trim();
  const fenceMatch = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
  return text;
}

/**
 * Builds the strict structured extraction prompt for Gemini.
 *
 * @param {string} resumeText
 * @param {boolean} isRetry
 * @returns {string}
 */
function buildExtractionPrompt(resumeText, isRetry = false) {
  const retryNotice = isRetry
    ? 'IMPORTANT: Your previous response was not valid JSON. Output ONLY raw, strictly valid JSON with no markdown fences, comments, or trailing commas.\n\n'
    : '';

  return `${retryNotice}You are a precise resume information extractor. Extract structured profile data from the resume text below.

RULES:
1. Return ONLY valid JSON matching the exact schema below. Do not wrap in markdown code fences or include any explanation.
2. Use empty strings "" for missing string fields and empty arrays [] for missing list fields.
3. NEVER fabricate, guess, or invent any details, dates, grades, links, skills, companies, or projects that are not explicitly present in the resume text.
4. For "about", write a concise 2-3 sentence professional summary ONLY using facts explicitly present in the resume. If the resume contains very little information, write 1-2 short factual sentences strictly from what is present.
5. Group skills accurately into "Languages", "Frameworks", "Tools", and "Other" using only skills mentioned in the resume.
6. Keep experience descriptions as an array of concise bullet strings preserving the original meaning.

SCHEMA:
${SCHEMA_TEMPLATE}

RESUME TEXT:
"""
${resumeText.slice(0, 30000)}
"""`;
}

/**
 * Attempts to parse resume text into structured JSON using Google Gemini.
 * Retries once on JSON parse failure before returning null so the caller can fall back.
 *
 * @param {string} resumeText - Extracted plain text from the resume PDF
 * @returns {Promise<{ profile: object | null, parser: 'gemini' | 'fallback', fallbackReason?: string }>}
 */
async function parseResumeWithLLM(resumeText) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      profile: null,
      parser: 'fallback',
      fallbackReason: 'missing_api_key',
    };
  }

  const modelName = (process.env.GEMINI_MODEL || 'gemini-2.0-flash').trim();

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: modelName,
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    });

    for (let attempt = 0; attempt < 2; attempt++) {
      const prompt = buildExtractionPrompt(resumeText, attempt === 1);
      const result = await model.generateContent(prompt);
      const rawText = result?.response?.text ? result.response.text() : '';
      const cleaned = stripCodeFences(rawText);

      try {
        const parsed = JSON.parse(cleaned);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return {
            profile: parsed,
            parser: 'gemini',
          };
        }
      } catch (parseErr) {
        if (attempt === 0) {
          continue;
        }
        console.warn('[LLM Parser] JSON parse failed after retry, falling back to rule-based parser.');
        return {
          profile: null,
          parser: 'fallback',
          fallbackReason: 'llm_invalid_json',
        };
      }
    }

    return {
      profile: null,
      parser: 'fallback',
      fallbackReason: 'llm_invalid_json',
    };
  } catch (err) {
    console.warn('[LLM Parser] Gemini API request failed, falling back to rule-based parser:', err.message);
    return {
      profile: null,
      parser: 'fallback',
      fallbackReason: 'llm_api_error',
    };
  }
}

module.exports = {
  parseResumeWithLLM,
  stripCodeFences,
};

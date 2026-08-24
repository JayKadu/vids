const axios = require('axios');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = 'claude-sonnet-4-20250514';

async function generateScript({ notes, slideTitle, slideIndex, totalSlides, language = 'en', targetSeconds = 30 }) {
  const targetWords = Math.round(targetSeconds * 2.5);
  const langName    = { en: 'English', hi: 'Hindi (Devanagari)', mr: 'Marathi (Devanagari)' }[language];
  const prompt = `You are creating a professional video voiceover script for a presentation slide.
Slide ${slideIndex+1} of ${totalSlides}. Title: ${slideTitle || '(untitled)'}
Speaker notes: ${notes || '(none — generate from title)'}
Write ONLY in ${langName}. Target: ~${targetWords} words (~${targetSeconds}s spoken). Tone: professional, engaging.
Output ONLY the spoken script text, no stage directions.`;

  const res = await axios.post('https://api.anthropic.com/v1/messages',
    { model: MODEL, max_tokens: 1000, messages: [{ role: 'user', content: prompt }] },
    { headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' } }
  );
  return res.data.content[0].text.trim();
}

async function translateScript({ englishText, targetLang }) {
  const langName = { hi: 'Hindi (Devanagari)', mr: 'Marathi (Devanagari)' }[targetLang];
  const prompt = `Translate this professional presentation voiceover from English to ${langName}.
Keep numbers and proper nouns as-is. Output ONLY the translated text.

English: ${englishText}`;

  const res = await axios.post('https://api.anthropic.com/v1/messages',
    { model: MODEL, max_tokens: 1500, messages: [{ role: 'user', content: prompt }] },
    { headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' } }
  );
  return res.data.content[0].text.trim();
}

module.exports = { generateScript, translateScript };

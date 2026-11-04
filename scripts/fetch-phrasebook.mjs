import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const phrases = [
  { id: 'welcome', en: 'Welcome', category: 'greetings' },
  { id: 'good-morning', en: 'Good morning', category: 'greetings' },
  { id: 'good-afternoon', en: 'Good afternoon', category: 'greetings' },
  { id: 'good-evening', en: 'Good evening', category: 'greetings' },
  { id: 'how-are-you', en: 'How are you?', category: 'greetings' },
  { id: 'i-am-fine', en: 'I am fine.', category: 'greetings' },
  { id: 'thank-you', en: 'Thank you.', category: 'greetings' },
  { id: 'goodbye', en: 'Goodbye.', category: 'greetings' },
  { id: 'your-name', en: 'What is your name?', category: 'conversation' },
  { id: 'my-name', en: 'My name is Ama.', category: 'conversation' },
  { id: 'speak-english', en: 'Do you speak English?', category: 'conversation' },
  { id: 'dont-understand', en: "I don't understand.", category: 'conversation' },
  { id: 'how-much', en: 'How much is this?', category: 'travel' },
  { id: 'market', en: 'Where is the market?', category: 'travel' },
  { id: 'taxi', en: 'I need a taxi.', category: 'travel' },
  { id: 'toilet', en: 'Where is the toilet?', category: 'travel' },
  { id: 'hungry', en: 'I am hungry.', category: 'food' },
  { id: 'delicious', en: 'This is delicious.', category: 'food' },
  { id: 'help', en: 'Help!', category: 'emergency' },
  { id: 'doctor', en: 'I need a doctor.', category: 'emergency' },
];

const languages = {
  twi: { name: 'Twi', provider: 'google', google: 'tw' },
  fat: { name: 'Fante', provider: 'khaya' },
  ewe: { name: 'Ewe', provider: 'google', google: 'ee' },
  gaa: { name: 'Ga', provider: 'google', google: 'gaa' },
  dag: { name: 'Dagbani', provider: 'khaya' },
  gur: { name: 'Gurene', provider: 'khaya' },
  kus: { name: 'Kusaal', provider: 'khaya' },
};

// Hand-checked overrides for provider mistakes. Keep these here so running
// the generator again does not reintroduce known-wrong phrases.
const corrections = {
  goodbye: {
    fat: 'Nantsew yi.',
    gur: 'Pooren.',
  },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function googleTranslate(text, target) {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', 'en');
  url.searchParams.set('tl', target);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text);
  const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`Google HTTP ${response.status}`);
  const data = await response.json();
  const translated = (data?.[0] ?? [])
    .map((segment) => segment?.[0] ?? '')
    .join('')
    .trim();
  if (!translated) throw new Error('Google returned no text');
  return translated;
}

async function khayaTranslate(text, target) {
  const response = await fetch('https://translate.ghananlp.org/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      text,
      source_language: 'en',
      target_language: target,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Khaya HTTP ${response.status}`);
  const data = await response.json();
  if (!data?.text) throw new Error('Khaya returned no text');
  return data.text.trim();
}

const output = [];
for (const category of ['greetings', 'conversation', 'travel', 'food', 'emergency']) {
  const categoryPhrases = phrases.filter((phrase) => phrase.category === category);
  for (const phrase of categoryPhrases) {
    const translations = {};
    for (const [code, config] of Object.entries(languages)) {
      let translated = '';
      try {
        translated =
          config.provider === 'google'
            ? await googleTranslate(phrase.en, config.google)
            : await khayaTranslate(phrase.en, code);
      } catch (error) {
        console.warn(`${code} / ${phrase.id} google failed: ${error.message}`);
        try {
          translated = await khayaTranslate(phrase.en, code);
        } catch (fallbackError) {
          console.error(`${code} / ${phrase.id} FAILED: ${fallbackError.message}`);
        }
      }
      const corrected = corrections[phrase.id]?.[code];
      translations[code] = corrected || translated;
      process.stdout.write(
        `${code}:${phrase.id} ${translations[code] || '—'}${corrected ? ' (corrected)' : ''}\n`,
      );
      await sleep(220);
    }
    output.push({ ...phrase, translations });
  }
}

const file = `/**
 * A small, human-checkable phrasebook generated from public translation
 * providers. Machine translations are a starting point, not a final word.
 */
export const PHRASE_CATEGORIES = [
  {
    id: 'greetings',
    name: 'Greetings',
    description: 'The first words through the door.',
    symbol: '☀',
  },
  {
    id: 'conversation',
    name: 'Conversation',
    description: 'Find a voice, make a connection.',
    symbol: '◌',
  },
  {
    id: 'travel',
    name: 'Getting around',
    description: 'Markets, roads and new places.',
    symbol: '⌖',
  },
  {
    id: 'food',
    name: 'Food & drink',
    description: 'At the table, in good company.',
    symbol: '◒',
  },
  {
    id: 'emergency',
    name: 'Help',
    description: 'When you need to be understood.',
    symbol: '✚',
  },
];

export const PHRASES = ${JSON.stringify(output, null, 2)};

export const PHRASES_BY_CATEGORY = new Map(
  PHRASE_CATEGORIES.map((category) => [
    category.id,
    PHRASES.filter((phrase) => phrase.category === category.id),
  ]),
);
`;

await writeFile(
  path.join(process.cwd(), 'public', 'data', 'phrasebook.js'),
  file,
  'utf8',
);
console.log(`Wrote ${output.length} phrases.`);

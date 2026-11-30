import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEDICINES_PATH = path.join(__dirname, '..', 'data', 'medicines.json');
export const MEDICINES = JSON.parse(fs.readFileSync(MEDICINES_PATH, 'utf8'));

const NUMBER_WORDS = {
  ek: 1, one: 1,
  do: 2, two: 2,
  teen: 3, three: 3,
  char: 4, four: 4,
  paanch: 5, panch: 5, five: 5,
  chhe: 6, che: 6, six: 6,
  saat: 7, seven: 7,
  aath: 8, eight: 8,
  nau: 9, nine: 9,
  das: 10, ten: 10,
  gyarah: 11, eleven: 11,
  barah: 12, twelve: 12,
  pandrah: 15, fifteen: 15,
  bees: 20, twenty: 20,
  pachees: 25, twentyfive: 25,
  tees: 30, thirty: 30,
  pachas: 50, fifty: 50,
  sau: 100, hundred: 100,
};

const SAFETY_KEYWORDS = [
  { pattern: /\b(dizz(?:y|iness)|chakkar)\b/i, label: 'Dizziness / Chakkar' },
  { pattern: /\b(nausea|vomit(?:ing)?|ulti)\b/i, label: 'Nausea / Vomiting' },
  { pattern: /\b(rash|itch(?:ing)?|khujli|allerg(?:y|ic))\b/i, label: 'Skin Rash / Allergy' },
  { pattern: /\b(acidity|myelicity|acid|gastric|heartburn|pet\s*dard|stomach\s*pain)\b/i, label: 'Gastric / Acidity' },
  { pattern: /\b(headache|sar\s*dard)\b/i, label: 'Headache' },
  { pattern: /\b(swell(?:ing)?|sujan)\b/i, label: 'Swelling' },
  { pattern: /\b(side\s*effect|adverse|reaction|problem|issue)\b/i, label: 'Adverse Event Mentioned' },
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function normalizeWordNumbers(text) {
  let out = text.replace(/\bsix\s+fifty\b/gi, '650').replace(/\bfive\s+hundred\b/gi, '500');
  for (const [word, num] of Object.entries(NUMBER_WORDS)) {
    out = out.replace(new RegExp(`\\b${word}\\b`, 'gi'), String(num));
  }
  return out;
}

const LOCALITY_WORDS = new Set([
  'civil', 'lines', 'road', 'nagar', 'colony', 'market', 'chowk', 'sector',
  'phase', 'bazaar', 'marg', 'area', 'peth', 'kothrud', 'deccan', 'baner',
  'bhani', 'wakad', 'hinjewadi', 'aundh', 'viman', 'kharadi', 'hadapsar',
  'camp', 'shivajinagar', 'andheri', 'bandra', 'dadar', 'powai', 'malad',
  'borivali', 'thane', 'vashi', 'nerul', 'indiranagar', 'koramangala',
  'jayanagar', 'whitefield', 'marathahalli', 'hsr', 'btm', 'lajpat', 'saket',
  'rohini', 'dwarka', 'gomti', 'mg', 'main', 'near', 'at', 'in', 'from',
  'ko', 'ne', 'ke',
]);

function startsWithMedicine(text) {
  const lower = String(text || '').replace(/^[\s,]+/, '').toLowerCase();
  return MEDICINES.some((m) => m.aliases.some((a) => lower.startsWith(a.toLowerCase())));
}

function extractVisitContact(rawText) {
  const clean = rawText.trim();
  const docMatch = clean.match(/\b(?:dr\.?|doctor)\s+([A-Za-z]+)(?:\s+([A-Za-z]+))?/i);
  if (docMatch) {
    const first = docMatch[1];
    const second = docMatch[2];
    const afterTwoWords = clean.slice(docMatch.index + docMatch[0].length);
    const secondLooksLikeLocality =
      second &&
      (LOCALITY_WORDS.has(second.toLowerCase()) || /^\s*,\s*/.test(afterTwoWords) && startsWithMedicine(afterTwoWords));
    const useSecond = Boolean(second && !secondLooksLikeLocality);
    const contactName = `Dr. ${useSecond ? `${first} ${second}` : first}`;
    const nameEndIdx = docMatch.index + docMatch[0].length - (useSecond || !second ? 0 : second.length + 1);
    const afterDoc = clean.slice(nameEndIdx);
    const locMatch = afterDoc.match(/^\s*(?:at|in|from|near|,)?\s*([A-Za-z0-9\s-]{2,28}?)(?:,|\b(?:ko|ne|mein|me|se|par|mile|mila|mili|patient|pan|dolo|azithral|telma|augmentin|clavam|montair|shelcal|razo|gave|diye|sample|order)\b|$)/i);
    const rawLoc = locMatch?.[1]?.trim() || '';
    const locality = rawLoc && !startsWithMedicine(rawLoc) ? rawLoc : 'Local Clinic';
    return { contactName, contactType: 'Doctor', locality };
  }

  const chemMatch = clean.match(/\b([A-Za-z][A-Za-z\s]{1,28}?\s(?:Medicals?|Chemist|Pharmacy|Store|Pharma|Clinic))\b/i);
  if (chemMatch) {
    const contactName = chemMatch[1]
      .replace(/^(?:visited|met|saw|called|went\s+to|at|in|to|from)\s+/i, '')
      .trim();
    const afterChem = clean.slice(chemMatch.index + chemMatch[0].length);
    const locMatch = afterChem.match(/^\s*(?:at|in|from|,)?\s*([A-Za-z0-9\s-]{2,24}?)(?:,|\b(?:ko|ne|pan|dolo|azithral|telma|augmentin|clavam|montair|shelcal|razo|order|sample)\b|$)/i);
    const locality = locMatch?.[1]?.trim() || 'Local Market';
    return { contactName, contactType: 'Chemist', locality };
  }

  return { contactName: 'Clinic / Chemist Visit', contactType: 'Doctor', locality: 'Field Route' };
}

function buildCatalog(customInventory = []) {
  const seen = new Set(MEDICINES.map((m) => m.id));
  const extras = (customInventory || [])
    .filter((item) => item && item.id && !seen.has(item.id))
    .map((item) => ({
      id: item.id,
      brand: item.brand,
      molecule: item.molecule || 'Custom SKU',
      unit: item.unit || 'strips',
      aliases: Array.from(new Set([item.brand, item.brand.replace(/[-_]+/g, ' ')])),
    }));
  return [...MEDICINES, ...extras];
}

function extractProducts(normalizedText, customInventory = []) {
  const catalog = buildCatalog(customInventory);
  const hits = [];
  for (const med of catalog) {
    let bestIdx = -1;
    let matchedAlias = '';
    for (const alias of med.aliases) {
      const idx = normalizedText.toLowerCase().indexOf(alias.toLowerCase());
      if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
        bestIdx = idx;
        matchedAlias = alias;
      }
    }
    if (bestIdx !== -1) {
      hits.push({ med, start: bestIdx, end: bestIdx + matchedAlias.length });
    }
  }

  hits.sort((a, b) => a.start - b.start);

  return hits.map((hit, index) => {
    const prevEnd = index > 0 ? hits[index - 1].end : 0;
    const nextStart = index + 1 < hits.length ? hits[index + 1].start : normalizedText.length;
    const beforeWindow = normalizedText.slice(Math.max(prevEnd, hit.start - 45), hit.start);
    const rawAfter = normalizedText.slice(hit.end, Math.min(nextStart, hit.end + 80));
    // Prevent afterWindow from stealing a "and 2 strips of <NextMed>" clause
    const afterWindow = rawAfter.replace(/\b(?:and|aur)\s+\d{1,4}\s+(?:free\s+)?(?:[a-z]+\s+){1,2}(?:of\s+)?$/i, '');

    const sampleUnitRe = /(?:free\s+)?(?:sample|samples|strip|strips|stripe|stripes|track|tracks|script|scripts|type|types|trip|trips|tab|tabs|tablet|tablets|pack|packs|piece|pieces)\b/i;
    const orderUnitRe = /(?:box|boxes|carton|cartons|order|pob|units)\b/i;

    // 1) Check quantity immediately BEFORE product (e.g. "4 strips of Shelcal 500", "10 box Augmentin 625")
    const beforeSampleMatch = beforeWindow.match(
      new RegExp(`(\\d{1,3})[\\s,]*${sampleUnitRe.source}(?:\\s+of)?\\s*$`, 'i')
    );
    const beforeOrderMatch = beforeWindow.match(
      new RegExp(`(\\d{1,4})\\s*${orderUnitRe.source}(?:\\s+(?:of|for))?\\s*$`, 'i')
    );

    // 2) Check quantity AFTER product (e.g. "Pan-40 6 strips", "Augmentin 625 10 boxes")
    const afterSampleMatch = afterWindow.match(
      new RegExp(`(\\d{1,3})[\\s,]*${sampleUnitRe.source}`, 'i')
    );
    const afterOrderMatch = afterWindow.match(
      new RegExp(`(\\d{1,4})\\s*${orderUnitRe.source}`, 'i')
    );

    const sampleMatch = beforeSampleMatch || afterSampleMatch;
    const orderMatch = beforeOrderMatch || afterOrderMatch;

    let samplesGiven = sampleMatch ? Math.min(200, Math.max(0, Number(sampleMatch[1]))) : 0;
    const orderQty = orderMatch ? Math.min(2000, Math.max(0, Number(orderMatch[1]))) : 0;

    // If user said "Pan-40 6 diye" or "6-trived given", extract the sample count
    if (samplesGiven === 0 && orderQty === 0) {
      const bareQty = afterWindow.match(/(?:^|[\s,])(\d{1,2})[\s-]+(?:[a-z]+[\s-]+)?(?:diye|diya|given|left)\b/i);
      if (bareQty) {
        samplesGiven = Math.min(50, Math.max(0, Number(bareQty[1])));
      }
    }

    return {
      id: hit.med.id,
      brand: hit.med.brand,
      molecule: hit.med.molecule,
      samplesGiven,
      orderQty,
      unit: hit.med.unit,
    };
  });
}

function extractSafetyAlert(rawText) {
  const triggers = [];
  for (const rule of SAFETY_KEYWORDS) {
    if (rule.pattern.test(rawText)) {
      triggers.push(rule.label);
    }
  }
  if (triggers.length === 0) {
    return {
      flagged: false,
      severity: 'none',
      triggers: [],
      action: 'No adverse event reported.',
    };
  }
  return {
    flagged: true,
    severity: 'high',
    triggers,
    action: 'Mandatory Pharmacovigilance alert: notify QA/Medical Safety team within 24h.',
  };
}

function extractFollowUp(rawText) {
  if (/\b(kal|tomorrow)\b/i.test(rawText)) {
    const timeNote = /\bsubah|morning\b/i.test(rawText) ? 'Morning' : /\bshaam|evening\b/i.test(rawText) ? 'Evening' : 'Visit';
    return { when: `Tomorrow (${timeNote})`, type: 'Follow-Up' };
  }
  if (/\bparso\b/i.test(rawText)) {
    return { when: 'In 2 Days', type: 'Follow-Up' };
  }
  for (const day of WEEKDAYS) {
    const nextRe = new RegExp(`\\b(?:next\\s+|agle\\s+)?${day}\\b`, 'i');
    if (nextRe.test(rawText)) {
      const isNext = new RegExp(`\\b(?:next|agle)\\s+${day}\\b`, 'i').test(rawText);
      return { when: isNext ? `Next ${day}` : day, type: 'Stockist / Clinic Follow-Up' };
    }
  }
  const daysMatch = rawText.match(/\b(?:after|in)\s+(\d{1,2})\s+days?\b/i);
  if (daysMatch) {
    return { when: `In ${daysMatch[1]} days`, type: 'Follow-Up' };
  }
  return { when: 'Next Scheduled Beat', type: 'Routine' };
}

export function buildWhatsappMessage(parsed) {
  const productLines = parsed.products.length
    ? parsed.products
        .map((p) => {
          const parts = [];
          if (p.samplesGiven > 0) parts.push(`${p.samplesGiven} samples`);
          if (p.orderQty > 0) parts.push(`${p.orderQty} boxes POB`);
          return `- ${p.brand}: ${parts.length ? parts.join(', ') : 'Detailed'}`;
        })
        .join('\n')
    : '- General detailing visit logged';

  const alertLine = parsed.safetyAlert.flagged
    ? `\nSAFETY FLAG: ${parsed.safetyAlert.triggers.join(', ')} (Escalate to Medical Safety)`
    : '';

  return [
    `*RepFlow Visit Update*`,
    `Contact: ${parsed.visit.contactName} (${parsed.visit.contactType}) - ${parsed.visit.locality}`,
    productLines + alertLine,
    `Next Step: ${parsed.followUp.when}`,
  ].join('\n');
}

const PHONETIC_REPLACEMENTS = [
  [/\b(?:fan|fun|panforte)\s*(?:40|4\s*zero)\b/gi, 'Pan-40'],
  [/\bpan[\s-]?4([1-9])\b/gi, 'Pan-40 $1'],
  [/\btelma[\s-]?4([1-9])\b/gi, 'Telma 40 $1'],
  [/\bdolo[\s-]?65([1-9])\b/gi, 'Dolo-650 $1'],
  [/\bazithral[\s-]?50([1-9])\b/gi, 'Azithral 500 $1'],
  [/\bshelcal[\s-]?50([1-9])\b/gi, 'Shelcal 500 $1'],
  [/\btolo\s*650\b/gi, 'Dolo-650'],
  [/\btenma\s*(?:40|50)\b/gi, 'Telma 40'],
  [/\bdigital\s*500\b/gi, 'Azithral 500'],
  [/\bagmisten\s*625\b/gi, 'Augmentin 625'],
  [/\bmont(?:el|air)\s*(?:g|lg)\b/gi, 'Montair LC'],
  [/\bsilcal\s*500\b/gi, 'Shelcal 500'],
  [/\brodo\s*d\b/gi, 'Razo-D'],
  [/\b(\d{1,3})[\s-]+(?:tracks?|types?|trips?|trived)\b/gi, '$1 strips'],
  [/\bfile\s+(?:strips?|tracks?|types?|samples?)\b/gi, '5 strips'],
  [/\bfallout\b/gi, 'follow up'],
  [/\bmyelicity\b/gi, 'mild acidity'],
  [/\bcivil\s+line\b/gi, 'Civil Lines'],
];

function cleanSttTranscript(raw) {
  let out = String(raw || '').replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of PHONETIC_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function parseVisitTranscript(rawTranscript, feedbackLang = 'hi-IN', customInventory = []) {
  const clean = cleanSttTranscript(rawTranscript);
  const normalized = normalizeWordNumbers(clean);
  const visit = extractVisitContact(clean);
  const products = extractProducts(normalized, customInventory);
  const safetyAlert = extractSafetyAlert(clean);
  const followUp = extractFollowUp(clean);

  const parsed = {
    transcript: clean,
    visit,
    products,
    safetyAlert,
    followUp,
    feedbackLang,
  };

  parsed.whatsappMessage = buildWhatsappMessage(parsed);

  const sampleTotal = products.reduce((sum, p) => sum + p.samplesGiven, 0);
  const orderTotal = products.reduce((sum, p) => sum + p.orderQty, 0);
  if (feedbackLang.startsWith('mr')) {
    parsed.ttsSummary = `${visit.contactName} यांची नोंद झाली. ${sampleTotal} सॅम्पल वजा केले${safetyAlert.flagged ? '. सावधान: साइड इफेक्ट अलर्ट नोंदवला आहे' : ''}. पुढील भेट: ${followUp.when}.`;
  } else if (feedbackLang.startsWith('hi')) {
    parsed.ttsSummary = `${visit.contactName} ki visit save ho gayi. ${sampleTotal} sample bag se kam hue${orderTotal > 0 ? `, ${orderTotal} box order add hua` : ''}${safetyAlert.flagged ? '. Alert: side effect report flag ho gaya hai' : ''}. Agla follow up: ${followUp.when}.`;
  } else {
    parsed.ttsSummary = `Logged ${visit.contactName}. Deducted ${sampleTotal} samples${orderTotal > 0 ? `, booked ${orderTotal} order boxes` : ''}${safetyAlert.flagged ? '. Safety alert flagged' : ''}. Next follow-up: ${followUp.when}.`;
  }

  return parsed;
}

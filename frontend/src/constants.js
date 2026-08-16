export const TONES = [
  { value: 'professional', label: 'Professional' },
  { value: 'friendly', label: 'Friendly' },
  { value: 'casual', label: 'Casual' },
  { value: 'enthusiastic', label: 'Enthusiastic' },
  { value: 'grateful', label: 'Grateful' },
  { value: 'humorous', label: 'Humorous' },
];

export const LANGUAGES = [
  { value: 'english', label: 'English' },
  { value: 'gujarati', label: 'Gujarati (ગુજરાતી)' },
  { value: 'hindi', label: 'Hindi (हिन्दी)' },
];

export function languageLabel(value) {
  return LANGUAGES.find((l) => l.value === value)?.label || value;
}

export function toneLabel(value) {
  return TONES.find((t) => t.value === value)?.label || value;
}

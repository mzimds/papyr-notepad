export interface ExpirationPreset {
  id: string;
  label: string;
  ms: number | null;
}

export const EXPIRATION_PRESETS: ExpirationPreset[] = [
  { id: 'never', label: 'Never', ms: null },
  { id: '10m', label: 'In 10 minutes', ms: 10 * 60_000 },
  { id: '1h', label: 'In 1 hour', ms: 60 * 60_000 },
  { id: '1d', label: 'In 1 day', ms: 24 * 60 * 60_000 },
  { id: '7d', label: 'In 7 days', ms: 7 * 24 * 60 * 60_000 },
  { id: '30d', label: 'In 30 days', ms: 30 * 24 * 60 * 60_000 },
];

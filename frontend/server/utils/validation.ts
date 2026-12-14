export const VALID_PROJECT_TYPE_INPUTS = new Set([
  'website',
  'site',
  'marketing_site',
  'web_app',
  'webapp',
  'web_application',
  'application',
  'saas',
  'auto',
]);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateTextItemArray(
  value: unknown,
  fieldName: string
): { valid: true; items: Array<Record<string, unknown> | string> } | { valid: false; error: string } {
  if (value === undefined) {
    return { valid: true, items: [] };
  }
  if (!Array.isArray(value)) {
    return { valid: false, error: `"${fieldName}" must be an array.` };
  }
  if (value.length > 100) {
    return { valid: false, error: `"${fieldName}" must contain 100 items or fewer.` };
  }
  for (let i = 0; i < value.length; i++) {
    const entry = value[i];
    const isString = typeof entry === 'string';
    const isValidObj = isPlainObject(entry) && typeof entry.text === 'string';
    if (!isString && !isValidObj) {
      return {
        valid: false,
        error: `Each item in "${fieldName}" must be a string or an object with a string "text" property.`,
      };
    }
  }
  return { valid: true, items: value as Array<Record<string, unknown> | string> };
}

export function formatAiErrorMessage(error: unknown): { statusCode: number; message: string } {
  const rawMessage =
    error instanceof Error && error.message
      ? error.message
      : 'Could not reach the analysis service. Please try again.';

  try {
    const parsed = JSON.parse(rawMessage) as { error?: { code?: number; message?: string } };
    if (parsed?.error?.message) {
      const code = Number(parsed.error.code);
      const statusCode = code === 503 || code === 429 ? code : 502;
      return { statusCode, message: parsed.error.message };
    }
  } catch {
    // Raw message is plain text, not JSON
  }

  const lower = rawMessage.toLowerCase();
  if (lower.includes('unavailable') || lower.includes('high demand') || lower.includes('503')) {
    return {
      statusCode: 503,
      message: 'The AI analysis service is temporarily busy. Please retry in a moment.',
    };
  }
  if (lower.includes('timed out')) {
    return {
      statusCode: 504,
      message: 'The AI analysis service timed out. Please try again.',
    };
  }

  return { statusCode: 500, message: rawMessage };
}


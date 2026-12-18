/**
 * Redacts sensitive secrets (AWS keys, Bearer/API tokens, passwords)
 * before storing tickets or sending text to external LLMs.
 */
export function redactSecrets(text) {
  if (!text || typeof text !== 'string') return text;

  return text
    // AWS Access Key IDs
    .replace(/\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]')
    // Generic Bearer / JWT tokens
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]')
    // Key=value or Key: value secrets
    .replace(/(password|passwd|pwd|secret|api_key|apikey|token|access_token)\s*[:=]\s*['"]?([^\s'"&]+)['"]?/gi, '$1=[REDACTED]');
}

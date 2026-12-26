/** Things that belong to somebody's own systems: an ID, a mail address, an IP address, a token or a key */
const PRIVATE: [RegExp, string][] = [
  [/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/i, 'an ID'], [/[\w.+-]+@[\w-]+\.[\w.-]+/, 'a mail address or sign-in name'], [/\b(?:\d{1,3}\.){3}\d{1,3}\b/, 'an IP address'],
  [/\beyJ[\w-]{10,}|\b(?:AKIA|ASIA)[A-Z0-9]{12,}|-----BEGIN |\bAIza[\w-]{20,}|[?&]sig=|[A-Za-z0-9+/_-]{40,}/, 'a key or a token'],
];
export const looksPrivate = (text: string) => PRIVATE.filter(([re]) => re.test(text)).map(([, name]) => name);

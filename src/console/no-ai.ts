/** Stands in for the AI guide in the builds without it, so not a line of it ends up there. To drop the guide for good, delete src/ai. Nothing else needs to change. */
export const TRUST = 'It talks to Microsoft and to nobody else. No server of ours, no tracking, no AI.';
export const Dock = (): null => null;
export const OpenAi = (_: { wide?: boolean }): null => null;
export const Hint = (_: { at: 'welcome' | 'start' | 'paste' | 'hunt' | 'result' | 'board' | 'identities' | 'contain'; hunt?: string }): null => null;

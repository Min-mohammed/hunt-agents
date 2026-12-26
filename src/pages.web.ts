import type { PageData, Rated } from './data';
const files = import.meta.glob<PageData>('./gen/pages/*.json', { import: 'default' });
export const load = (id: string): Promise<PageData> => files[`./gen/pages/${id}.json`]();
export const loadSearch = () => import('./gen/search.json').then((m) => m.default);
export const loadFeedback = (): Promise<Rated[]> => import('./gen/feedback.json').then((m) => m.default);

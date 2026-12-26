import type { PageData, Rated } from './data';
import search from './gen/search.json';
const files = import.meta.glob<PageData>('./gen/pages/*.json', { import: 'default', eager: true });
export const load = async (id: string): Promise<PageData> => files[`./gen/pages/${id}.json`];
/** The page that sends feedback is on the live site only */
export const loadFeedback = async (): Promise<Rated[]> => [];
export const loadSearch = async () => search;

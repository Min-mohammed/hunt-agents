import type { PageData } from './data';
import search from './gen/search.json';
const files = import.meta.glob<PageData>('./gen/pages/*.json', { import: 'default', eager: true });
export const load = async (id: string): Promise<PageData> => files[`./gen/pages/${id}.json`];
export const loadSearch = async () => search;

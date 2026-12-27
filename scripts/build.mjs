// Builds what the site needs. "console" in site.config.json says whether the console is part of it:
// true puts the console at "/" and its two files into built/, false leaves a site that is only the playbook.
// "npm run build:console" and "npm run build:ai" build the console in both cases.
import { execSync } from 'node:child_process';
import path from 'node:path';
import { site } from './head.mjs';
for (const what of ['docs', ...(site.console ? ['console', 'ai'] : []), 'web']) execSync(`npm run build:${what}`, { cwd: path.resolve(import.meta.dirname, '..'), stdio: 'inherit' });

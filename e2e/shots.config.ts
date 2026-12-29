import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({ ...base, testDir: 'shots', projects: [{ name: 'shots' }], timeout: 600_000, outputDir: 'shots/.output' });

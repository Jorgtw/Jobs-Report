import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({ plugins: [{ name: 'project-demo-isolation', enforce: 'pre', resolveId(source, importer) {
 if (!importer?.replaceAll('\\\\','/').endsWith('/src/pages/ProjectsView.tsx')) return;
 const fixture: Record<string,string> = { '../App':'demo-shared.tsx', '../services/dbService':'demo-db.ts', '../hooks/useProjects':'demo-projects.ts', '../hooks/useClients':'demo-clients.ts' };
 return fixture[source] ? path.resolve('scripts/fixtures', fixture[source]) : undefined;
}}, react()], server: { host: '127.0.0.1', port: 5193, strictPort: true } });

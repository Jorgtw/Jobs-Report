import { defineConfig } from 'vite';
import path from 'node:path';
export default defineConfig({plugins:[{name:'photo-test-isolation',enforce:'pre',resolveId(source,importer){if(source==='./supabase' && importer?.replaceAll('\\','/').endsWith('/src/services/communicationPhotos.ts')) return path.resolve('scripts/fixtures/photo-test-supabase.ts');}}],server:{host:'127.0.0.1',port:5194,strictPort:true}});

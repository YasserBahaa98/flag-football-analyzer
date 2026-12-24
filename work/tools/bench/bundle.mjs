// bundle.mjs in.ts out.mjs : the app's code for node; files that only a browser needs are left empty
import { createRequire } from 'node:module'; const { rolldown } = await import(createRequire('/home/user/flag-football-analyzer/').resolve('rolldown'));
const stub = { name: 'stub', resolveId: (id) => (/\?url$/.test(id) ? { id: '\0url' } : null), load: (id) => (id === '\0url' ? 'export default ""' : null) };
const b = await rolldown({ input: process.argv[2], platform: 'node', plugins: [stub], transform: { define: { 'import.meta.env.VITE_MODEL_URL': 'undefined', 'import.meta.env.VITE_TRACE': 'undefined' } }, onLog() {} }); await b.write({ file: process.argv[3], format: 'esm', codeSplitting: false }); await b.close();

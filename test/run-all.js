import { readdirSync } from 'node:fs';
let n = 0, bad = 0;
export const test = (name, fn) => { n++; try { fn(); console.log(`ok   ${name}`); } catch (e) { bad++; console.log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`); } };
globalThis.test = test;
for (const f of readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.test.js')).sort()) await import(new URL(f, import.meta.url));
console.log(`${n} tests, ${bad} failed`);
console.log(`RESULT: ${bad ? 'FAIL' : 'PASS'}`);
process.exitCode = bad ? 1 : 0;

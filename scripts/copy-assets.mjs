import { cp, mkdir } from 'node:fs/promises';
await mkdir('public/fonts', { recursive: true });
await cp('node_modules/mathlive/fonts', 'public/fonts', { recursive: true });
console.log('MathLive fonts copied locally.');

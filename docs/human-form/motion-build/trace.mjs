// node trace.mjs '<job json>' '<expression over page globals and t>' [every]   (prints one line per sampled frame)
import { open } from './audit.mjs';
const [job, expr, every = '6'] = process.argv.slice(2);
const B = await open(1);
try { for (const [t, v] of await B.tabs[0].ev(`TRACE(${job}, ${JSON.stringify(expr)}, ${every})`)) console.log(t, JSON.stringify(v)); } finally { B.close(); }

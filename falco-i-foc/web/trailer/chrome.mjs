// A Chrome without a window, driven from here.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** `profile`: a folder that keeps the downloaded tiles for the next time; each Chrome needs its own. */
export async function open(url, { profile, port, log = true }) {
  mkdirSync(profile, { recursive: true });
  const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1600,900', '--force-device-scale-factor=1',
    '--no-first-run', '--disk-cache-size=6000000000', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank',
  ], { stdio: 'ignore' });
  let tabs;
  for (let i = 0; i < 80 && !tabs; i++) tabs = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => sleep(200));
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl), waiting = new Map();
  let id = 0;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) {
      waiting.get(d.id)?.(d.result ?? d);
      waiting.delete(d.id);
    } else if (!log) return;
    else if (d.method === 'Runtime.exceptionThrown') console.log('page error:', d.params.exceptionDetails.exception?.description?.slice(0, 600));
    else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) console.log('page:', d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 3000));
  };
  await new Promise((r) => (ws.onopen = r));
  const page = (method, params = {}) => new Promise((r) => {
    waiting.set(++id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (code) => {
    const r = await page('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result?.value;
  };
  await page('Runtime.enable');
  await page('Page.enable');
  await page('Page.navigate', { url });
  const gone = new Promise((r) => chrome.on('exit', r));
  return { page, run, close: async () => { chrome.kill(); await Promise.race([gone, sleep(4000)]); } };
}

import { render } from './render';

for (const made of render()) postMessage(made, { transfer: [made.data.buffer] });
postMessage(null);

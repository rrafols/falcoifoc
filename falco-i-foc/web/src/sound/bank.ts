// The sounds, made in the background when the page opens (about a second of work): nothing to download,
// and nobody else's rights.
import BankWorker from './bank.worker?worker';
import type { Family } from './engines';
import { PITCHED, type Instrument } from './orchestra';
import type { Made } from './render';

export class Bank {
  /** All of them are there: the orchestra comes last. */
  complete = false;
  readonly ready: Promise<void>;
  private sounds = new Map<string, AudioBuffer[]>();
  private last = new Map<string, number>();

  constructor() {
    this.ready = new Promise((done) => {
      const end = () => {
        this.complete = true;
        done();
      };
      const w = new BankWorker();
      w.onmessage = ({ data }: MessageEvent<Made | null>) => {
        if (data) return this.keep(data);
        w.terminate();
        end();
      };
      // No workers here: a little at a time between frames.
      w.onerror = () => {
        w.terminate();
        this.sounds.clear();
        void import('./render').then(({ render }) => {
          const all = render(), some = () => {
            const { value, done: over } = all.next();
            if (over) return end();
            this.keep(value);
            setTimeout(some, 4);
          };
          some();
        });
      };
    });
  }
  private keep({ name, rate, data }: Made): void {
    const b = new AudioBuffer({ length: data.length, sampleRate: rate, numberOfChannels: 1 });
    b.copyToChannel(data, 0);
    const list = this.sounds.get(name);
    if (list) list.push(b);
    else this.sounds.set(name, [b]);
  }
  /** One of its ways of sounding, never the last one again; null = not made yet. */
  one(name: string): AudioBuffer | null {
    const list = this.sounds.get(name);
    if (!list) return null;
    let i = Math.floor(Math.random() * list.length);
    if (i === this.last.get(name)) i = (i + 1) % list.length;
    this.last.set(name, i);
    return list[i];
  }
  engine(f: Family): AudioBuffer[] | null {
    const list = this.sounds.get(`engine ${f}`);
    return list && list.length > 1 ? list : null;
  }
  note(who: Instrument, midi: number): { buffer: AudioBuffer; speed: number; loop: boolean } {
    const { notes, loop } = PITCHED[who], near = notes.reduce((a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a));
    return { buffer: this.sounds.get(`${who} ${near}`)![0], speed: 2 ** ((midi - near) / 12), loop };
  }
}

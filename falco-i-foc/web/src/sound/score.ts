// The music as written: chords by the half bar, tunes in quarter notes. All of it made for this game.
// Its theme is a leap of a fifth and a step more, D A B, or D A Bb when they fight.

export interface Section {
  /** Two for each bar. */
  chords: string;
  /** Note:length in quarter notes; `r` = silence. */
  tune?: string;
  /** A second voice, once the fight heats up. */
  under?: string;
}
export interface Song {
  /** Accents of the drums and the low strings, a sixteenth each: X strong, x weak. */
  drum: string;
  bass: string;
  snare: string;
  /** Which note of the chord the running strings play, one per sixteenth; - = none. */
  run: string;
  lead: 'brass' | 'tenora';
  sections: Record<string, Section>;
  form: string;
}

export const MENU: Song = {
  drum: '', bass: '', snare: '', run: '0-1-2-3-2-1-2-3-', lead: 'tenora',
  sections: {
    A: {
      chords: 'D D A/C# A/C# Bm Bm G G D D G G A A A A',
      tune: 'D4:2 A4:2 B4:3 F#4:1 D5:3 C#5:1 B4:4 D5:2 F#5:2 G5:3 F#5:1 E5:4 r:4',
      under: 'F#3:4 E3:4 D3:4 D3:4 F#3:4 G3:4 A3:4 C#4:2 E4:2',
    },
    B: {
      chords: 'Bm Bm F#m F#m G G D D Em Em Bm Bm G G A A',
      tune: 'F#5:3 E5:1 C#5:4 D5:2 B4:2 A4:4 G4:2 B4:2 D5:3 C#5:1 B4:2 D5:2 E5:4',
      under: 'D4:4 A3:4 B3:4 F#3:4 E3:4 F#3:4 G3:4 A3:4',
    },
    C: { chords: 'D D G/D G/D D D G/D G/D Bm Bm G G Em Em A A' },
  },
  form: 'CABAB',
};

/** Nobody left in the sky, for now. */
export const CALM: Song = {
  drum: '', bass: 'x-----x-x-------', snare: '', run: '0---1---2---1---', lead: 'tenora',
  sections: {
    A: { chords: 'Dm Dm C C Bb Bb C C Dm Dm F F Gm Gm A A', tune: 'r:4 r:4 D4:1.5 F4:.5 G4:1 A4:1 G4:4 r:4 C5:1.5 A4:.5 F4:2 G4:1 F4:1 E4:1 D4:1 E4:4' },
    B: { chords: 'Dm Dm Dm Dm Gm Gm Dm Dm Bb Bb F F C C Dm Dm' },
  },
  form: 'BA',
};
/** They don't see one: hold your breath. */
export const HIDDEN: Song = {
  drum: 'X--x------------', bass: 'x---------------', snare: '', run: '0-------3-------', lead: 'tenora',
  sections: { A: { chords: 'Dm Dm Dm Dm Eb Eb Dm Dm Dm Dm Gm Gm Eb Eb A A' } },
  form: 'A',
};

export const FIGHTS: Song[] = [
  // The hawk: a gallop in D minor, on the theme.
  {
    drum: 'X--xx-x-X--xx-xx', bass: 'X-xxX-xxX-xxX-xx', snare: '----X--x--x-X-xx', run: '0121321201213212', lead: 'brass',
    sections: {
      A: {
        chords: 'Dm Bb Bb F Bb Gm A A Dm Gm Bb F Gm A Dm Dm',
        tune: 'D4:1 A4:1 Bb4:1.5 F4:.5 D5:1.5 C5:.5 A4:2 D5:1 F5:1 G5:1.5 F5:.5 E5:2 C#5:1 A4:1 D4:1 A4:1 Bb4:1.5 C5:.5 D5:1.5 E5:.5 F5:2 G5:1 F5:1 E5:1 C#5:1 D5:3 r:1',
        under: 'F4:2 D4:2 D4:2 C4:2 F4:2 Bb4:2 A4:2 E4:2 F4:2 G4:2 F4:2 A4:2 Bb4:2 A4:2 A4:3 r:1',
      },
      B: {
        chords: 'F C Dm Bb F C A A Bb C Dm Gm Eb Eb A A',
        tune: 'A4:1.5 C5:.5 G4:2 F4:1 A4:1 D5:2 C5:1.5 F5:.5 E5:2 C#5:3 r:1 D5:1 F5:1 E5:1 G5:1 F5:1.5 D5:.5 Bb4:2 G4:1 Bb4:1 Eb5:2 C#5:2 E5:2',
        under: 'C4:2 E4:2 D4:2 F4:2 A4:2 G4:2 E4:3 r:1 F4:2 G4:2 A4:2 D4:2 Eb4:2 G4:2 E4:2 A4:2',
      },
      C: { chords: 'Dm Dm Dm Eb Dm Dm C C Dm Dm Dm Eb Gm Gm A A' },
    },
    form: 'CABACB',
  },
  // A sardana that has gone to war: the tenora sings it, three and three and two.
  {
    drum: 'X--x--X-X--x--X-', bass: 'X--X--X-X--X--X-', snare: '------x-----x-xx', run: '0-21-21-0-31-31-', lead: 'tenora',
    sections: {
      A: {
        chords: 'Gm Gm F F Eb F D D Gm Gm Cm Cm Eb D Gm Gm',
        tune: 'D5:1.5 C5:1.5 Bb4:1 A4:1.5 F4:1.5 A4:1 G4:1.5 Bb4:1.5 C5:1 D5:3 r:1 G5:1.5 F5:1.5 D5:1 Eb5:1.5 D5:1.5 C5:1 Bb4:1.5 G4:.5 A4:1 F#4:1 G4:3 r:1',
        under: 'G4:4 F4:4 Eb4:2 F4:2 F#4:4 Bb4:4 G4:4 G4:2 D4:2 D4:3 r:1',
      },
      B: {
        chords: 'Bb F Gm D Eb Bb Cm D Bb F Gm D Eb Cm D D',
        tune: 'F5:1.5 D5:1.5 C5:1 Bb4:1.5 D5:1.5 A4:1 G4:1.5 Bb4:1.5 F4:1 G4:1 Eb5:1 D5:2 F5:1.5 D5:1.5 F5:1 G5:1.5 D5:1.5 F#5:1 G5:1.5 Eb5:1.5 C5:1 D5:4',
        under: 'D4:2 C4:2 D4:2 F#4:2 Eb4:2 D4:2 Eb4:2 F#4:2 D4:2 A4:2 Bb4:2 A4:2 Bb4:2 G4:2 F#4:4',
      },
      C: { chords: 'Gm Gm Gm Gm Eb Eb F F Gm Gm Gm Gm Cm Cm D D' },
    },
    form: 'CABCAB',
  },
  // Above the clouds: wide, in F.
  {
    drum: 'X-----x-X--x----', bass: 'X-x-X-x-X-x-X-x-', snare: '----X-------X--x', run: '0123212301232123', lead: 'brass',
    sections: {
      A: {
        chords: 'F F Bb F Gm C F C Dm Dm Bb F Gm Gm C C',
        tune: 'F4:1 C5:1 D5:1.5 A4:.5 F5:1.5 E5:.5 C5:2 D5:1 Bb4:1 E5:1 G5:1 F5:2 E5:2 F5:1 A5:1 F5:1.5 D5:.5 D5:1 F5:1 C5:2 Bb4:1 D5:1 G5:2 E5:2 C5:1 E5:1',
        under: 'A3:2 F4:2 D4:2 A4:2 G4:2 C5:2 A4:2 G4:2 A4:2 F4:2 F4:2 A4:2 G4:2 Bb4:2 G4:2 G4:2',
      },
      B: {
        chords: 'Dm Dm Am Am Bb Bb F F Gm Gm Dm Dm Bb Bb C C',
        tune: 'D5:1.5 E5:.5 F5:2 E5:1.5 C5:.5 A4:2 D5:1 C5:1 Bb4:1 D5:1 C5:3 r:1 Bb4:1.5 A4:.5 G4:1 Bb4:1 A4:1 D5:1 F5:2 G5:1 F5:1 D5:1 F5:1 E5:2 G5:2',
        under: 'F4:4 E4:4 F4:4 A4:4 D4:4 F4:4 Bb4:4 G4:4',
      },
      C: { chords: 'F F F F Eb Eb Bb Bb F F Dm Dm Gm Gm C C' },
    },
    form: 'CABA',
  },
];
/** Something enormous. */
export const BOSS: Song = {
  drum: 'X--x--x-X-x--xxx', bass: 'XxxXxxXxXxxXxxXx', snare: '--------X-----x-', run: '0010020300100203', lead: 'brass',
  sections: {
    A: {
      chords: 'Dm Dm Eb Eb Dm Dm Cm Cm Dm Dm Eb Eb Gm Eb A A',
      tune: 'D3:1.5 Eb3:.5 D3:2 G3:1.5 Eb3:.5 Bb2:2 D3:1.5 F3:.5 A3:2 G3:2 Eb3:1 C3:1 D4:1.5 Eb4:.5 D4:2 Bb3:1 G3:1 Eb3:2 D4:2 Bb3:1 G3:1 A3:3 r:1',
      under: 'A4:4 Bb4:4 A4:4 G4:4 D5:4 Eb5:4 D5:2 Eb5:2 C#5:4',
    },
    B: { chords: 'Dm Dm Dm Dm Eb Eb Eb Eb Dm Dm Dm Dm Cm Cm Eb Eb' },
  },
  form: 'BA',
};

/** Short pieces for a moment: `beats` long. */
export const CUES = {
  won: { chords: 'D G D A D D D D', beats: 16, tune: 'D4:.5 A4:.5 B4:.75 F#4:.25 D5:1 B4:1 F#5:1.5 D5:.5 E5:1 A5:1 A5:1 F#5:1 D5:5 r:1', major: true },
  lost: { chords: 'Dm Bb Gm A Dm Dm', beats: 12, tune: 'D5:1.5 C5:.5 Bb4:1 A4:1 G4:1 F4:1 E4:1 C#4:1 D4:4', major: false },
  cleared: { chords: 'G A D D', beats: 8, tune: 'B4:.5 D5:.5 G5:1 E5:.5 C#5:.5 E5:1 D5:3 r:1', major: true },
} as const;

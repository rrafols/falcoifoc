// Phones and tablets: controls on the screen, and lighter graphics. ?touch=1 or ?lite=1 try them on a computer (0 turns them off).
const ask = (name: string): boolean | null => {
  const v = new URLSearchParams(location.search).get(name);
  return v === null ? null : v !== '0';
};
const finger = matchMedia('(pointer: coarse)').matches;
/** The game is played with the fingers. */
export const touch = ask('touch') ?? finger;
/** Little memory and a slower graphics chip. */
export const lite = ask('lite') ?? finger;

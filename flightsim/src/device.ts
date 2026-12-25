// Phones and tablets get lighter graphics. ?lite=1 tries them on a computer (0 turns them off).
const asked = new URLSearchParams(location.search).get('lite');
export const lite = asked === null ? matchMedia('(pointer: coarse)').matches : asked !== '0';

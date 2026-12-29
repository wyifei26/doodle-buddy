export const roles = { mom: 'Mom', dad: 'Dad', child: 'Artist' };
export const firstStory = "I drew a cabin in the woods. Next time I'll give it a little garden!";
export const avatars = { mom: '👩🏻', dad: '👨🏻', child: '🧒🏻' };
export const themes = [
  { title: 'Magic Castle', art: 'castle', detail: 'Draw a castle and a secret garden', starter: "Let's draw the castle of your dreams!" },
  { title: 'Ocean Quest', art: 'whale', detail: 'Find friends under the sea', starter: "Who lives under the sea? Draw a friend you'd like to meet!" },
  { title: 'Space Trip', art: 'rocket', detail: 'Fly past planets and meet aliens', starter: 'Hop in a rocket! Which star will you visit?' },
  { title: 'Forest Cabin', art: 'home', detail: 'Draw a cozy woodland home', starter: "There's a cabin in the woods. Who lives inside?" },
];
export const reactions = { heart: '🩷', clap: '👏', wow: '🤩', star: 'star', rainbow: 'rainbow', bunny: 'bunny' };
// These stable keys are shared by the two studios, the server and the Pages store.
// A stroke without a brush is a drawing made with the original round pen.
export const brushes = {
  pen: 'Pen', crayon: 'Crayon', wash: 'Watercolor', stars: 'Stars',
  pencil: 'Pencil', marker: 'Marker', rainbow: 'Rainbow pen', bubbles: 'Bubbles', glow: 'Glow',
};
export const spotCues = {
  draw: 'Draw here with me!', guess: 'Guess what this is!', idea: 'What could go here?',
};
export const colors = [
  ['#f28fb2','Blossom pink'], ['#ee676d','Coral red'], ['#ff9855','Orange'], ['#f6c64e','Sunny yellow'], ['#8acc8d','Leaf green'],
  ['#4aaa83','Grass green'], ['#69c6e1','Sky blue'], ['#4a82df','Ocean blue'], ['#8750db','Grape purple'], ['#c9a7fc','Lilac'],
  ['#ae794e','Caramel brown'], ['#eab580','Sand'], ['#9b99a4','Light gray'], ['#383643','Dark gray'], ['#ffffff','White'],
];
export const W = 800;
export const H = 600;
export const artUrl = (key) => `${import.meta.env?.BASE_URL || '/'}stickers/${key}.svg`;
export const newId = () => globalThis.crypto.randomUUID?.() || Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
export const blankLayers = (id = newId()) => [{ id, type: 'ink', name: 'Brush layer', visible: true, strokes: [] }];
// An older drawing can contain mixed, unattributed ink. Preserve it on a
// separate layer too. Empty layers become available to the next artist.
export const protectedInk = (layer, role) => layer?.type === 'ink' && layer.strokes.length > 0 && layer.owner !== role;

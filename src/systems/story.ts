import type { ProgressView } from '../contracts/game';

// Public call signs. A private, offline playtest can supply two nicknames.
export const [pilot, copilot]: [string, string] = import.meta.env?.MOON_CREW ?? ['Nova', 'Pip'];
export const title = 'The Star That Knocked Back';
export type Beat = 'knock' | 'boot' | 'ting' | 'giggle' | 'duet';
export type Line = readonly [speaker: string, words: string, ...beats: Beat[]];
export type Chapter = {
  place: string;
  heading: string;
  text: string;
  lines: Line[];
};

export const chapters = {
  opening: {
    place: 'Liftoff', heading: 'Who’s playing with us?',
    text: pilot + ' and ' + copilot + ' have a rocket game. Copy the last knock, then add one sound. Only they know the rules. Tonight a star joins in.',
    lines: [
      [pilot, 'Copy me. Then add a sound!', 'knock', 'knock'],
      [copilot, 'Two taps and a big boot stomp!', 'knock', 'knock', 'boot'],
      ['★', 'Tap, tap, THUMP … ting!', 'knock', 'knock', 'boot', 'ting'],
      [copilot, 'An echo?'],
      [pilot, 'Then why’d it take another turn?'],
    ],
  },
  moon: {
    place: 'Moon', heading: 'The other pencil',
    text: 'The Moon shard hums against our journal. ' + pilot + ' circles the star. A gold pencil circles the circle. Both our pencils are still in the bag.',
    lines: [[pilot, 'I drew ONE circle. Who drew the other?', 'ting'], [copilot, 'The next knock came from Earth!']],
  },
  'moon:crack': {
    place: 'Singing Grotto', heading: 'A real echo',
    text: 'We played our game inside the crescent. The cave copied every knock perfectly, then stopped. We waited. And waited. No extra ting.',
    lines: [[pilot, 'Tap, tap, stomp!', 'knock', 'knock', 'boot'], ['Echo', 'Tap, tap, stomp!', 'knock', 'knock', 'boot'], [copilot, 'See? A real echo never adds a turn.']],
  },
  earth: {
    place: 'Earth', heading: 'A tiny blue dot',
    text: 'The gold pencil draws a blue dot with a white curl of cloud. ' + copilot + ' turns the page upside down. The cloud matches the one beneath our rocket.',
    lines: [[copilot, 'That’s us. They can see US!', 'knock', 'ting'], [pilot, 'Those little gold dots lead to Mars.']],
  },
  venus: {
    place: 'Venus', heading: 'Ear to the rock',
    text: 'We can’t see the star from down here. ' + pilot + ' puts a helmet against the rock. Something clinks all the way through the planet.',
    lines: [[pilot, 'Put your ear right here.', 'boot'], [copilot, 'It sounds like our kitchen!', 'ting']],
  },
  mercury: {
    place: 'Mercury', heading: 'A very small boot',
    text: 'A doodle slips into the margin. One little boot. One upside-down saucepan. A dotted line from the boot to the pan. Mystery solved.',
    lines: [[copilot, 'A saucepan! That’s their ting!', 'boot', 'ting'], [pilot, 'We should have packed ours.']],
  },
  mars: {
    place: 'Mars', heading: 'The silliest walk',
    text: copilot + ' invents a walk that needs three feet. Every landing makes another ledge light up. Somehow the star manages the whole walk.',
    lines: [[copilot, 'Try copying THIS walk!', 'boot', 'knock', 'boot'], ['★', 'Stomp, tap, stomp … ting!', 'boot', 'knock', 'boot', 'ting']],
  },
  jupiter: {
    place: 'Jupiter', heading: 'Two at once',
    text: 'Ganymede’s storm goes quiet. Two pinpricks of light blink through the last cloud, almost together. ' + pilot + ' draws two question marks.',
    lines: [['★', 'Blink! Blink!', 'ting', 'ting'], [pilot, 'I think they both tried to go first.']],
  },
  'moon:vault': {
    place: 'Gravity Vault', heading: 'Before the first ting',
    text: 'The Gravity Star kept a little bit of the very first night. We turn it over and hear the other end of our game. Somebody is trying very hard to whisper.',
    lines: [['?', 'My turn!', 'knock'], ['??', 'No, mine!', 'boot'], [copilot, 'Shh! I hear them giggling!', 'giggle']],
  },
  saturn: {
    place: 'Saturn', heading: 'The wrong way up',
    text: 'We trace a ring. The gold pencil adds a round window. ' + copilot + ' draws a face looking out. Another face appears upside down.',
    lines: [[copilot, 'They drew me upside down!', 'ting'], [pilot, 'Maybe WE’RE upside down.']],
  },
  uranus: {
    place: 'Uranus', heading: 'A long, long silence',
    text: 'A gust smears the gold line. The pencil stops. ' + pilot + ' tries the two knocks that started everything. One light comes back. Then a sky full.',
    lines: [[pilot, 'Still there?', 'knock', 'knock'], ['★', 'Tap, tap … ting!', 'knock', 'knock', 'ting'], [copilot, 'There you are.']],
  },
  neptune: {
    place: 'Neptune', heading: 'Meet us here',
    text: 'Only a thumb’s width of paper separates the lines. We draw a landing pad in the gap. A little gold flag pops up on it.',
    lines: [[copilot, 'Meet us in the middle?', 'knock'], [pilot, 'They drew a flag! Next stop, Pluto.', 'ting']],
  },
  pluto: {
    place: 'Pluto', heading: 'The other window',
    text: 'The lines meet. Our star is their sun! Two explorers wave from a rocket just like ours. On their map, our sun has a question mark too.',
    lines: [[pilot, 'Whose turn?', 'knock', 'knock', 'boot', 'ting'], [copilot, 'Ours.']],
  },
} satisfies Record<string, Chapter>;

export type StoryId = keyof typeof chapters;
const route = ['moon', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'] as const;
const hints = ['Start on the Moon', 'Trace the gold line to Earth', 'Follow the footprints to Mars',
  'Listen beyond Jupiter’s storm', 'Look through Saturn’s rings', 'Find the signal on Uranus',
  'Draw a landing pad on Neptune', 'Meet at the flag on Pluto'];

// Read existing awards, including legacy wins recorded in only one of the two
// places. Neither practice nor reading the book creates a new progression flag.
export function storyFor(save: Pick<ProgressView, 'orbs' | 'planets'>) {
  const won = (id: string) => save.orbs.includes(id) || !!save.planets[id]?.bossDefeated;
  const earned = (Object.keys(chapters) as StoryId[]).filter(id => {
    if (id === 'opening') return true;
    if (id.startsWith('moon:')) return save.planets.moon?.completedSecrets.includes(id);
    return won(id);
  });
  // A late legacy win can lack one of its prerequisites. The lines must
  // still meet at Pluto without inventing any missing journal entries.
  const steps = route.reduce((n, id, i) => won(id) ? i + 1 : n, 0);
  const hint = hints[steps] ?? 'Read the last page in your journal';
  return { earned, steps, hint };
}

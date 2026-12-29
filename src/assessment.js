import { colors, roles } from './shared.js';

export const dimensions = [
  ['originality', 'Originality', ['Repeats an existing or suggested idea', 'Adds a new idea', 'Combines ideas or gives something a new purpose']],
  ['elaboration', 'Elaboration', ['Adds no further detail', 'Shows a role, action or setting', 'Shows how or why something happens']],
  ['continuity', 'Continuity', ['Has no clear connection', 'Revisits a previous element', 'Answers a question or develops the story']],
];
export const traceLabels = { idea: "Artist's idea", note: 'Story note', hint: "Buddy's hint", options: 'Sticker choices', stickers: 'Stickers provided' };
export const firstTurn = { score: 'na', evidence: 'This is the first turn. There is no earlier turn to build on.' };
const unknown = evidence => ({ score: 'unclear', evidence });
const result = (score, evidence) => ({ score, evidence });

export function cleanTrace(input, note) {
  const events = [];
  if (Array.isArray(input)) {
    for (const item of input.slice(-100)) {
      if (!item || !Object.hasOwn(traceLabels, item.kind) || typeof item.text !== 'string') continue;
      const value = item.text.trim().slice(0, 500);
      if (value && (item.kind !== 'note' || value === note)) events.push({ kind: item.kind, text: value });
    }
  }
  if (note && !events.some(item => item.kind === 'note')) events.push({ kind: 'note', text: note });
  return events;
}

// Describe edits in the saved layers. The offline path never infers objects from pixels.
function edits(before, after) {
  const old = new Map(before.map(layer => [layer.id, layer]));
  const added = [], changed = [], pens = new Set();
  let untouched = true;
  let erased = false;
  for (const layer of after) {
    if (!layer.visible) continue;
    const prev = old.get(layer.id);
    if (layer.type === 'sticker') {
      if (!prev) {
        added.push(layer.name);
        untouched &&= layer.x === 390 && layer.y === 340 && layer.w === 205 && layer.rotation === 0;
      }
      else if (!prev.visible || ['x','y','w','rotation'].some(key => prev[key] !== layer[key])) changed.push(layer.name);
    } else {
      for (const stroke of layer.strokes.slice(prev?.strokes?.length || 0)) {
        if (!stroke.points.length) continue;
        if (stroke.tool === 'erase') erased = true;
        else pens.add(colors.find(([hex]) => hex === stroke.color)?.[1] || 'color');
      }
    }
  }
  const list = new Intl.ListFormat('en');
  const phrases = [];
  if (added.length) {
    const names = added.slice(0, 3).map(name => name.toLowerCase());
    phrases.push(added.length === 1 ? 'added a ' + names[0] + ' sticker' : 'added ' + list.format(names) + ' stickers');
  }
  if (changed.length) phrases.push('moved or changed ' + list.format(changed.slice(0, 2)));
  if (pens.size) phrases.push('drew in ' + list.format([...pens].slice(0, 3)));
  if (erased) phrases.push('used the eraser');
  return { added, changed, untouched, summary: list.format(phrases), ink: pens.size > 0 || erased };
}

// Match words, not substrings (e.g. "star" in "start" or "fish" in "jellyfish").
const subjects = /\b(?:jellyfish|lighthouse|whale|castle|dragon|cabin|rabbit|star|rainbow|rocket|fish|garden|flag|wing|path|flower|forest|moon|sun|bird|sea|friend|boat|lamp|beam|cat|dog|bridge|tree)s?\b/gi;
const canonical = value => value.toLowerCase().replace(/\b(?:bunny|bunnies)\b/g, 'rabbit').replace(/\b(?:house|cottage)\b/g, 'cabin');
const terms = value => [...new Set((canonical(value).match(subjects) || []).map(word => word.replace(/s$/, '')))];
const author = item => ['idea','note'].includes(item?.kind);
const clip = value => value.length > 90 ? value.slice(0, 90) + '…' : value.replace(/[.!?]+$/, '');
const contains = (value, word) => terms(value).includes(canonical(word));
const changeOfRole = /\b(jellyfish|whale|castle|dragon|cabin|rabbit|bunny|star|rainbow|rocket|fish|boat)\s+(?:turns? into|turned into|into|becomes?|became|is now|is|as)\s+(?:an? |the )?([a-z]+)\b/i;

export function localAssessment(work, layers, event) {
  const previous = work.events.filter(item => item.kind !== 'invite');
  const last = previous.at(-1);
  const { added, changed, untouched, summary, ink } = edits(work.layers, layers);
  const { trace, note, actor, start, preview } = event;
  const story = note ? 'wrote “' + clip(note) + '”' : event.voice ? 'left a voice note' : event.kind === 'save' ? 'saved the drawing' : 'shared the drawing with the family';
  const observation = (actor === 'child' ? 'The artist' : roles[actor]) + ' ' + (summary || story) + '.';
  const assessment = { source: 'local', summary: summary || story, observation,
    originality: unknown('The record does not show who first suggested this idea.'),
    elaboration: unknown('Check the drawing to see what the details add.'),
    continuity: last ? unknown('The connection to the last turn is unclear.') : firstTurn };
  if (!start || !preview) {
    for (const [key] of dimensions) if (assessment[key].score !== 'na') assessment[key] = unknown('A before or after image is missing.');
    return assessment;
  }
  const prior = [work.title, work.invitation, ...previous.flatMap(item => [item.note, item.assessment?.summary, ...(item.trace || []).map(step => step.text)])].join(' ');
  const own = trace.filter(author).map(item => item.text).join(' ');
  const firstMention = word => trace.find(item => contains(item.text, word));
  const introduced = word => !contains(prior, word) && author(firstMention(word));
  const fresh = terms(own).find(word => introduced(word) && (contains(note, word) || added.some(name => contains(name, word))));
  const transformation = own.match(changeOfRole);
  const newUse = transformation && terms(transformation[2])[0];
  const supplied = trace.find(item => item.kind === 'options');
  const onlyTemplate = supplied && added.length === 1 && supplied.text.includes(added[0]) && !own && !ink && !changed.length
    && untouched && !event.voice && layers.length === work.layers.length + 1
    && work.layers.every(old => layers.some(item => item.id === old.id && JSON.stringify(old) === JSON.stringify(item)));
  if (event.traceIncomplete) {
    assessment.originality = unknown('The order of ideas is incomplete, so the source is unclear.');
  } else if (newUse && contains(prior, transformation[1]) && introduced(newUse)) {
    assessment.originality = result(2, 'The artist first proposed using the ' + transformation[1] + ' as a ' + newUse + '.');
  } else if (fresh) {
    assessment.originality = result(1, 'The artist mentioned “' + fresh + '” before it appeared in any suggestions.');
  } else if (newUse && !author(firstMention(newUse))) {
    assessment.originality = unknown('The tool suggested “' + newUse + '” first. Further contributions are unclear.');
  } else if (onlyTemplate) {
    assessment.originality = result(0, 'The artist placed the supplied “' + added[0] + '” sticker without further changes.');
    assessment.elaboration = result(0, 'The sticker kept its original position and appearance. No story was added.');
  }
  if (/\b(?:because|so that|in order to|so (?:the|it|they|he|she)|(?:use|uses|used|using) .+ (?:to|so)|(?:helps?|helped) .+ (?:find|reach|escape))\b/i.test(note)) {
    assessment.elaboration = result(2, 'The note connects an action to its purpose. “' + clip(note) + '.”');
  } else if (/\b(?:fly|flies|flew|swims?|swam|lives?|guards?|goes|went|runs?|ran|lost|lights?|walks?|carries|becomes?|turns?|turned|protects?|helps?|hides?|climbs?|leads?|finds?|sails?)\b/i.test(note)) {
    assessment.elaboration = result(1, 'The note describes an action or setting. “' + clip(note) + '.”');
  }
  if (last) {
    const cue = [last.note, last.assessment?.summary].join(' ');
    const shared = terms(cue).find(word => contains([note, ...added, ...changed].join(' '), word));
    if (shared) {
      const resolves = /\b(lost|missing|can['\u2019]t find|cannot find)\b/i.test(cue) && /\b(?:home|find .+ way|shows? .+ way)\b/i.test(note);
      const develops = resolves || (transformation && canonical(transformation[1]) === shared && note.includes(transformation[0]));
      assessment.continuity = result(develops ? 2 : 1, 'The last turn mentioned “' + shared + '”. ' + (contains(note, shared) ? 'This note says “' + clip(note) + '.”' : 'It appears again in the sticker edits.'));
    }
  }
  return assessment;
}

export function visibleWorks(works, role) {
  // Keep vector history out of routine refreshes in both studios.
  return works.map(({ activity, draft, ...work }) => {
    const events = work.events.map(({ replay, ...event }) => {
      if (replay) event.hasReplay = true;
      if (role !== 'child') return event;
      const { assessment, trace, start, ...shared } = event;
      return shared;
    });
    if (role !== 'child') return { ...work, events, activity, draft };
    return { ...work, events, draft: draft && { actor: draft.actor, layers: draft.layers, traceLength: draft.traceLength } };
  });
}

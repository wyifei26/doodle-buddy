import { expect, test as base } from '@playwright/test';
import { join } from 'node:path';

const deskButton = (page, name) => page.getByRole('button', { name, exact: true }).click();
const done = page => deskButton(page, 'Done');
const drawing = page => page.getByTestId('drawing');
const password = 'isolated-test-family';
const pages = process.env.DOODLE_TEST_PAGES === '1';
const test = base.extend({
  // The test observer uses its own authenticated family sessions.
  request: async ({ playwright, baseURL }, use) => {
    const client = await playwright.request.newContext({ baseURL });
    const login = await client.post('/api/login', { headers: { 'X-Doodle-Role': 'mom' }, data: { password } });
    const { tab } = await login.json();
    const headers = { 'X-Parent-Tab': tab, 'X-Doodle-Role': 'mom' };
    const pair = await client.post('/api/pair', { headers, data: {} });
    await client.post('/api/login', { headers: { 'X-Doodle-Role': 'child' }, data: { password: (await pair.json()).code } });
    const observer = await playwright.request.newContext({ baseURL, storageState: await client.storageState(), extraHTTPHeaders: { 'X-Parent-Tab': tab } });
    await client.dispose();
    await use(observer);
    await observer.dispose();
  },
});

// These journeys check the English labels. The default locale is tested separately.
function english() {
  localStorage.setItem('doodle-display-v1', JSON.stringify({ language: 'en' }));
}
test.beforeEach(async ({ context }) => { await context.addInitScript(english); });

async function openParent(page) {
  await page.goto('./parent/');
  if (!pages) {
    await page.getByLabel('Parent password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Start a drawing relay' })).toBeVisible();
}

async function pairChild(parent, child) {
  let code;
  if (!pages) {
    if (await drawing(parent).isVisible()) await deskButton(parent, 'Parent tools');
    await parent.getByRole('button', { name: 'Pair device' }).click();
    await parent.getByRole('button', { name: 'Get pairing code' }).click();
    const output = parent.locator('output');
    await expect(output).toHaveText(/^\d{6}$/);
    code = await output.innerText();
    await parent.getByRole('button', { name: 'Close pairing' }).click();
  }
  await child.goto('./child/');
  if (!pages) {
    await child.getByLabel('Pairing code').fill(code);
    await child.getByRole('button', { name: 'Start drawing' }).click();
  }
  await expect(child.getByRole('heading', { name: 'Pick a drawing' })).toBeVisible();
  return code;
}

async function selectRole(page, role) {
  if (role === 'Artist') {
    if (!await page.context().cookies().then(items => items.some(item => item.name === 'doodle_child'))) {
      await pairChild(page, page);
    } else await page.goto('./child/');
  } else {
    if (!page.url().includes('/parent/')) {
      await page.goto('./parent/');
      await page.getByLabel('Parent password').fill(password);
      await page.getByRole('button', { name: 'Sign in' }).click();
    }
    await page.getByRole('button', { name: `Switch to ${role}`, exact: true }).click();
  }
  await expect(page.locator('.family-app')).toHaveAttribute('data-role', role === 'Artist' ? 'child' : role.toLowerCase());
}
const audio = page => page.getByRole('main').locator('audio');
const family = async (request, role) => (await request.get('/api/family', { headers: { 'X-Doodle-Role': role } })).json();

async function record(page, label) {
  await page.getByRole('button', { name: label, exact: true }).click();
  await expect(page.getByText('Recording up to 60 seconds.')).toBeVisible();
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Stop recording', exact: true }).click();
  const player = page.getByLabel('Play your recording');
  await expect(player).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => player.evaluate(node => node.readyState)).toBeGreaterThan(0);
  await player.evaluate(async node => { await node.play(); node.pause(); });
}

async function line(page, style) {
  const board = drawing(page);
  await board.scrollIntoViewIfNeeded();
  const rect = await board.boundingBox();
  const start = [rect.x + rect.width * .13, rect.y + rect.height * .69];
  const end = [rect.x + rect.width * .57, rect.y + rect.height * .76];
  if (style === 'touch') {
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start[0], y: start[1] }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: end[0], y: end[1] }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
  } else {
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...end, { steps: 10 });
    await page.mouse.up();
  }
}

async function snapshot(page, name) {
  if (process.env.DOODLE_SCREENSHOTS) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(process.env.DOODLE_SCREENSHOTS, `${name}.png`) });
  }
}

test('A family passes one drawing back and forth between independent studio URLs', async ({ page, request }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') pageErrors.push(message.text()); });
  await openParent(page);
  await expect(page).toHaveURL(/\/parent\/$/);
  await expect(page).toHaveTitle(/Doodle Buddy/);
  await expect(page.getByRole('heading', { name: 'Start a drawing relay' })).toBeVisible();
  await snapshot(page, 'desktop-invite');
  await page.getByRole('button', { name: /Magic Castle/ }).click();
  await record(page, 'Record a note');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByRole('heading', { name: 'Magic Castle' })).toBeVisible();
  const { id } = (await family(request, 'mom')).works[0];
  await selectRole(page, 'Artist');
  await page.getByRole('button', { name: /Messages, 1 unread/ }).click();
  await page.getByRole('button', { name: /Mom sent you a drawing invitation/ }).click();
  await deskButton(page, 'Our story');
  const heard = audio(page).first();
  await expect.poll(() => heard.evaluate(node => node.readyState)).toBeGreaterThan(0);
  await heard.evaluate(async node => { await node.play(); node.pause(); });
  await done(page);
  await expect(page.getByText(/Doodle Buddy AI · Offline/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Stickers · AI stickers', exact: true }).click();
  await page.getByRole('button', { name: 'Make my own' }).click();
  await page.getByLabel('My idea').fill('Pink castle and a whale with rainbow wings');
  await page.getByRole('button', { name: 'Ask me a question' }).click();
  await expect(page.getByText(/What shape could the flag/)).toBeVisible();
  await page.getByRole('button', { name: 'Make stickers' }).click();
  await expect(drawing(page).locator('[data-sticker]')).toHaveCount(2);
  const castle = drawing(page).getByAltText('Pink castle');
  const rectangle = await castle.boundingBox();
  const oldStyle = await castle.getAttribute('style');
  await page.mouse.move(rectangle.x + rectangle.width / 2, rectangle.y + rectangle.height / 2);
  await page.mouse.down();
  await page.mouse.move(rectangle.x + rectangle.width * .72, rectangle.y + rectangle.height * .7, { steps: 8 });
  await page.mouse.up();
  await expect(castle).not.toHaveAttribute('style', oldStyle);
  await page.getByLabel('Sticker size').press('ArrowRight');
  await page.getByLabel('Sticker rotation').press('ArrowRight');
  await page.getByRole('button', { name: 'Brush · Free draw', exact: true }).click();
  await page.getByRole('button', { name: 'Ocean blue' }).click();
  await line(page);
  await page.getByRole('button', { name: 'Eraser' }).click();
  await line(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Ask AI for a hint' }).click();
  await expect(page.getByText(/You made 1 stroke/)).toBeVisible();
  await done(page);
  await page.getByRole('button', { name: 'Tell a story' }).click();
  await page.getByLabel('Story note').fill('The whale took me to the castle. Dad, draw a dragon!');
  await done(page);
  await page.getByRole('button', { name: 'Ask a parent to draw' }).click();
  await expect(page.getByText('Mom and Dad got your message!')).toBeVisible();
  const child = (await family(request, 'child')).works.find(item => item.id === id);
  const audioRange = await request.get(child.voice, { headers: { Range: 'bytes=0-1' } });
  expect(audioRange.status()).toBe(206);
  expect(await audioRange.body()).toHaveLength(2);
  expect(child.used).toBe(1);
  expect(child.layers.find(item => item.type === 'ink').strokes.map(item => item.color)).toEqual(['#4a82df']);
  expect(child.layers.find(item => item.name === 'Pink castle')).toMatchObject({ w: 251, rotation: 1 });

  await selectRole(page, 'Dad');
  await page.getByRole('button', { name: /Messages, 1 unread/ }).click();
  await page.getByRole('button', { name: /Artist invited you to draw next/ }).click();
  await expect(drawing(page).locator('[data-sticker]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Stickers · AI stickers' }).click();
  await page.getByRole('button', { name: 'Add Dragon' }).click();
  await expect(drawing(page).getByAltText('Dragon')).toBeVisible();
  await deskButton(page, 'Layers');
  await page.getByRole('button', { name: 'Brush layer', exact: true }).first().click();
  await done(page);
  await line(page);
  await page.getByRole('button', { name: 'Tell a story' }).click();
  await page.getByLabel('Story note').fill('My dragon guards the castle.');
  await record(page, 'Record story');
  await done(page);
  await page.getByRole('button', { name: 'Send back to child' }).click();
  await expect(page.getByText('Sent back to your little artist.')).toBeVisible();

  await selectRole(page, 'Artist');
  await page.getByRole('button', { name: /Messages, 1 unread/ }).click();
  await page.getByRole('button', { name: /Dad sent the drawing back/ }).click();
  await expect(drawing(page).getByAltText('Dragon')).toBeVisible();
  await deskButton(page, 'Our story');
  await expect(page.locator('.timeline').getByText('My dragon guards the castle.')).toBeVisible();
  await expect.poll(() => audio(page).last().evaluate(node => node.readyState)).toBeGreaterThan(0);
  await audio(page).last().evaluate(async node => { await node.play(); node.pause(); });
  await done(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await line(page, 'touch');
  await page.getByRole('button', { name: 'Tell a story' }).click();
  await page.getByLabel('Story note').fill('I drew a path home for the dragon.');
  await done(page);
  await page.getByRole('button', { name: 'Save drawing' }).click();
  await expect(page.getByText('Drawing saved!')).toBeVisible();
  const latest = (await family(request, 'child')).works.find(item => item.id === id);
  expect(latest.layers.filter(item => item.type === 'ink').flatMap(item => item.strokes)).toHaveLength(3);
  expect(latest.events.map(item => item.actor)).toEqual(['mom', 'child', 'dad', 'child']);
  await page.getByRole('button', { name: 'Save drawing' }).click();
  await expect(page.getByText('Already saved. No new changes.')).toBeVisible();
  await page.reload();
  await expect(drawing(page).getByAltText('Dragon')).toBeVisible();
  await expect(page.getByRole('button', { name: /Switch to/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Gallery' }).click();
  const tile = page.getByRole('button', { name: /Magic Castle/ });
  await expect(tile.locator('img')).toHaveAttribute('src', latest.preview);
  await expect(tile).toContainText('Mom, Artist, Dad');
  await tile.click();
  await deskButton(page, 'Our story');
  await expect(page.getByText('I drew a path home for the dragon.')).toBeVisible();
  await page.locator('details').last().locator('summary').click();
  await expect(page.getByAltText('Artist’s drawing').last()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await snapshot(page, 'mobile-relay');
  await page.setViewportSize({ width: 810, height: 1080 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(810);
  await snapshot(page, 'tablet-relay');
  await expect(page).toHaveURL(/\/child\/$/);
  expect(page.context().pages()).toHaveLength(1);
  expect(pageErrors).toEqual([]);
});

test('Permissions, persistence and microphone errors', async ({ page, request }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) });
  });
  await openParent(page);
  await selectRole(page, 'Dad');
  await page.getByRole('button', { name: 'Custom theme' }).click();
  await page.getByLabel('Activity name').fill('Riverside Star');
  await page.getByRole('button', { name: 'Record a note' }).click();
  await expect(page.getByText(/Microphone access denied/)).toBeVisible();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await deskButton(page, 'Parent tools');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Allow free drawing').uncheck();
  await page.getByLabel('AI hints').selectOption('off');
  await page.getByLabel('Sticker requests per drawing').fill('1');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Family settings saved.')).toBeVisible();
  await selectRole(page, 'Artist');
  await page.getByRole('button', { name: /Riverside Star/ }).click();
  await expect(page.getByRole('button', { name: 'Free draw' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Ask me a question' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ask AI for a hint' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Make my own' }).click();
  await page.getByRole('button', { name: 'Dictate offline' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('My idea').fill('Star');
  const generationRoute = '**/api/works/*/generate';
  await page.route(generationRoute, route => route.fulfill({ status: 502, json: { error: 'Sticker request failed. Try again.' } }), { times: 1 });
  await page.getByRole('button', { name: 'Make stickers' }).click();
  await expect(page.getByRole('alert')).toContainText('Sticker request failed');
  await expect(page.getByLabel('My idea')).toHaveValue('Star');
  await expect(page.locator('.make-more')).toContainText('1 left');
  await page.getByRole('button', { name: 'Make stickers' }).click();
  await expect(page.getByText(/0 left/)).toBeVisible();
  await page.getByRole('button', { name: 'Make my own' }).click();
  await expect(page.getByRole('button', { name: 'Make stickers' })).toBeDisabled();
  await done(page);
  await page.getByRole('button', { name: 'Save drawing' }).click();
  await expect(page.getByText('Drawing saved!')).toBeVisible();
  await page.reload();
  await expect(page.getByText(/0 left/)).toBeVisible();
  const { id } = (await family(request, 'child')).works.find(item => item.title === 'Riverside Star');
  const blocked = await request.post(`/api/works/${id}/generate`, { headers: { 'X-Doodle-Role': 'child' }, data: { key: 'over-quota', idea: 'Dragon' } });
  expect(blocked.status()).toBe(403);
  await selectRole(page, 'Dad');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Allow AI stickers').uncheck();
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Family settings saved.')).toBeVisible();
  await selectRole(page, 'Artist');
  await expect(page.getByRole('button', { name: 'AI stickers' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Free draw' })).toBeDisabled();
  await expect(drawing(page).getByAltText('Star')).toBeVisible();
  await page.getByRole('button', { name: 'Share with parents' }).click();
  await expect(page.getByText('Mom and Dad got your message!')).toBeVisible();
  await selectRole(page, 'Mom');
  await page.getByRole('button', { name: /Messages, .+ unread/ }).click();
  await page.getByRole('button', { name: /Artist shared a drawing.*Riverside Star/ }).click();
  await expect(page.getByRole('heading', { name: 'Riverside Star' })).toBeVisible();
});

test('Only parents can review each turn and see the sources of ideas', async ({ page, request }) => {
  const headers = { 'X-Doodle-Role': 'mom' };
  await request.post('/api/settings', { headers, data: { free: true, ai: true, limit: 3, guidance: 'gentle' } });
  await openParent(page);
  await page.getByRole('button', { name: /Ocean Quest/ }).click();
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(drawing(page)).toBeVisible();
  await selectRole(page, 'Artist');
  await page.getByRole('button', { name: /Ocean Quest/ }).first().click();
  await page.getByRole('button', { name: 'Stickers · AI stickers' }).click();
  await page.getByRole('button', { name: 'Add Star' }).click();
  await expect(drawing(page).getByAltText('Star')).toBeVisible();
  await page.getByRole('button', { name: 'Save drawing' }).click();
  await deskButton(page, 'Our story');
  await expect(page.locator('.observation')).toContainText('added a star sticker');
  await expect(page.getByText('Turn review')).toHaveCount(0);
  const child = (await family(request, 'child')).works[0];
  expect(child.events.at(-1)).not.toHaveProperty('assessment');
  expect(child.events.at(-1)).not.toHaveProperty('trace');
  await selectRole(page, 'Dad');
  await deskButton(page, 'Our story');
  await page.getByRole('button', { name: 'Review this turn' }).click();
  await expect(page.locator('.dimensions')).toContainText('Not applicable');
  await expect(page.locator('.dimensions')).toContainText('0 / 2');
  await page.locator('.trace summary').click();
  await expect(page.locator('.trace li b')).toHaveText(['Sticker choices','Stickers provided']);
  await page.getByRole('button', { name: 'Back to canvas' }).click();
  await page.getByRole('button', { name: 'Tell a story' }).click();
  await page.getByLabel('Story note').fill('I turned the star into a lighthouse and used its light to help the fish find its way home.');
  await done(page);
  await page.getByRole('button', { name: 'Send back to child' }).click();
  await deskButton(page, 'Parent tools');
  await page.getByRole('button', { name: 'Turn review' }).click();
  await expect(page.locator('.dimensions strong')).toHaveText(['2 / 2','2 / 2','2 / 2']);
  await expect(page.locator('.comparison img')).toHaveCount(2);
  const parent = (await family(request, 'dad')).works[0];
  expect(parent.events.at(-1).start).toBe(parent.events.at(-2).preview);
  await page.getByRole('button', { name: /Turn 1/ }).click();
  await page.reload();
  await expect(page.locator('.dimensions')).toContainText('Not applicable');
  await page.setViewportSize({width: 390, height: 844});
  await expect(page.locator('.comparison img').last()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole('button', { name: /Turn 1/ })).toHaveAttribute('aria-pressed', 'true');
});

test('English captions, read-aloud and offline dictation on the child canvas', async ({ page }) => {
  await page.addInitScript(() => {
    window.speechSynthesis.getVoices = () => [
      { lang: 'en-GB', localService: false }, { lang: 'en-US', localService: true },
    ];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    window.speechSynthesis.speak = utterance => { window.spokenLanguage = utterance.lang; };
    window.SpeechRecognition = class {
      static async available({ langs, processLocally }) {
        return processLocally && langs[0] === 'en-US' ? 'available' : 'unavailable';
      }
      start() {
        window.dictationLanguage = this.lang;
        this.onresult({ results: [[{ transcript: 'a blue whale' }]] });
        this.onend();
      }
    };
  });
  await openParent(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  await selectRole(page, 'Artist');
  await page.getByRole('button', { name: /My First Drawing/ }).click();
  await page.getByRole('button', { name: 'Read aloud' }).first().click();
  expect(await page.evaluate(() => window.spokenLanguage)).toBe('en-US');
  await page.getByRole('button', { name: /Stickers · AI stickers/ }).click();
  await page.getByRole('button', { name: 'Make my own' }).click();
  await page.getByRole('button', { name: 'Dictate offline' }).click();
  await expect(page.getByLabel('My idea')).toHaveValue('a blue whale');
  expect(await page.evaluate(() => window.dictationLanguage)).toBe('en-US');
  await expect(page.locator('body')).not.toContainText(/\p{Script=Han}/u, { useInnerText: true });
});

test('Shared gallery, messages and canvas controls keep their destinations across roles', async ({page, request}) => {
  await request.post('/api/settings', { headers: { 'X-Doodle-Role': 'mom' }, data: { free: true, ai: true, guidance: 'gentle' } });
  await page.setViewportSize({ width: 390, height: 844 });
  await openParent(page);
  const button = name => page.getByRole('button', { name, exact: true });
  const canvas = page.getByRole('heading', { name: 'My First Drawing', exact: true });
  const tools = () => page.locator('.tools-three button, .drawing-extras button, .finish button').allTextContents();
  await button('Gallery').click();
  await expect(page.getByRole('heading', { name: 'Pick a drawing' })).toBeVisible();
  await selectRole(page, 'Artist');
  await expect(page.getByRole('heading', { name: 'Pick a drawing' })).toBeVisible();
  await page.getByRole('button', { name: /My First Drawing/ }).click();
  await expect(canvas).toBeVisible();
  const labels = await tools();
  const paper = await drawing(page).boundingBox();
  const save = await button('Save drawing').boundingBox();
  expect(labels).toEqual(['Brush','Eraser','Stickers','Help me','Tell a story','Layers','Save','Pass it on']);
  for (const role of ['Mom', 'Dad', 'Artist']) {
    await selectRole(page, role);
    if (role === 'Mom') await page.getByRole('button', { name: /My First Drawing/ }).click();
    await expect(canvas).toBeVisible();
    expect(await tools()).toEqual(labels);
    expect(await drawing(page).boundingBox()).toEqual(paper);
    expect(await button('Save drawing').boundingBox()).toEqual(save);
    await expect(page.getByRole('button', { name: 'Parent tools' })).toHaveCount(role === 'Artist' ? 0 : 1);
    await page.getByRole('button', { name: /^Messages/ }).click();
    await expect(button('Close messages')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(button('Close messages')).not.toBeVisible();
    await button('Gallery').click();
    await button('Back to canvas').click();
    await expect(canvas).toBeVisible();
  }
  await selectRole(page, 'Mom');
  await deskButton(page, 'Parent tools');
  await button('Settings').click();
  await selectRole(page, 'Dad');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await button('Back to canvas').click();
  await expect(canvas).toBeVisible();
  await line(page, 'touch');
  // Ink flushes on navigation. An unsent story still needs confirmation.
  await button('Tell a story').click();
  await page.getByLabel('Story note').fill('Still writing');
  await done(page);
  page.once('dialog', dialog => dialog.dismiss());
  await button('Gallery').click();
  await expect(canvas).toBeVisible();
  await expect(button('Undo')).toBeEnabled();
  await button('Tell a story').click();
  await page.getByLabel('Story note').fill('');
  await done(page);
  await button('Undo').click();
  await deskButton(page, 'Parent tools');
  await button('Turn review').click();
  await selectRole(page, 'Artist');
  await expect(canvas).toBeVisible();
  await expect(page.locator('.review')).toHaveCount(0);
});

test('Drafts, stickers, voice comments and study results update across tabs', async ({ page, context }) => {
  test.slow();
  const kid = await context.newPage();
  const button = (tab, name) => tab.getByRole('button', { name, exact: true });
  await openParent(page);
  await pairChild(page, kid);
  await page.getByLabel('Parent interaction').selectOption('together');
  await button(page, 'Send invitation').click();
  await deskButton(page, 'Cheer');
  await expect(page.locator('.cheer-bar')).toBeVisible();
  await kid.getByRole('button', { name: /Magic Castle/ }).first().click();
  await line(kid);
  const ink = tab => drawing(tab).locator('canvas').evaluate(canvas =>
    canvas.getContext('2d').getImageData(0, 0, 800, 600).data.some(value => value > 0));
  await expect.poll(() => ink(page)).toBe(true);
  await expect(kid.locator('.sync')).toContainText('Autosaved');
  await button(kid, 'Undo').click();
  await expect.poll(() => ink(page)).toBe(false);
  await button(kid, 'Redo').click();
  await expect.poll(() => ink(page)).toBe(true);
  await kid.reload();
  await expect.poll(() => ink(kid)).toBe(true);
  await button(page, 'Send rainbow').click();
  await expect(kid.locator('.pop-cheer img')).toHaveAttribute('alt', 'rainbow');
  await expect(drawing(kid).locator('img')).toHaveCount(0);
  await record(page, 'Record voice comment');
  await button(page, 'Send voice comment').click();
  await done(page);
  await deskButton(kid, 'Our story');
  const voice = kid.locator('.cheer-log audio');
  await expect.poll(() => voice.evaluate(node => node.readyState)).toBeGreaterThan(0);
  await voice.evaluate(async node => { await node.play(); node.pause(); });
  await expect(kid.locator('.timeline li')).toHaveCount(1);
  await done(kid);
  await button(kid, 'Save drawing').click();
  await deskButton(page, 'Our story');
  await expect(page.locator('.timeline li')).toHaveCount(2);
  await done(page);
  await deskButton(page, 'Parent tools');
  await button(page, 'New activity').click();
  await page.getByLabel('Parent interaction').selectOption('solo');
  await button(page, 'Send invitation').click();
  await expect(page.getByRole('heading', { name: 'Solo drawing' })).toBeVisible();
  await expect(page.locator('.cheer-bar, .tools-three, .finish, .marker-link, .cheer-link')).toHaveCount(0);
  await button(kid, 'Gallery').click();
  await kid.getByRole('button', { name: /Magic Castle/ }).first().click();
  await expect(kid.locator('.share, .finish .primary, .marker-link')).toHaveCount(0);
  await expect(button(kid, 'Save drawing')).toBeVisible();
  await line(kid);
  await button(kid, 'Gallery').click();
  await button(kid, 'Back to canvas').click();
  await expect.poll(() => ink(kid)).toBe(true);
  await deskButton(page, 'Parent tools');
  await button(page, 'Turn review').click();
  await page.locator('.study summary').click();
  await expect(page.locator('.study tr').filter({ hasText: 'Activities' }).locator('td')).toHaveText(['1','1']);
  await expect(page.locator('.study tr').filter({ hasText: 'Parent cheers' }).locator('td')).toHaveText(['2.0','0.0']);
  await expect(page.locator('.study tr').filter({ hasText: 'Artist strokes' }).locator('td')).toHaveText(['1.0','1.0']);
  await expect(page.locator('.study tr').filter({ hasText: 'Brush colors' }).locator('td')).toHaveText(['1.0','1.0']);
});

test('Transient autosave failure keeps the ink and stale drafts never overwrite newer edits', async ({ page, request }) => {
  await openParent(page);
  await page.getByRole('button', { name: 'Send invitation' }).click();
  const { id } = (await family(request, 'mom')).works[0];
  await page.route('**/draft', route => route.fulfill({ status: 503, json: { error: 'Network busy' } }), { times: 1 });
  await line(page);
  await expect(page.getByRole('alert')).toContainText('Network busy');
  await page.getByRole('button', { name: 'Retry autosave' }).click();
  await expect(page.locator('.sync')).toHaveText('Autosaved');
  // A competing artist can add ink but cannot delete Mom's protected layer.
  const original = (await family(request, 'mom')).works.find(w => w.id === id).draft.layers;
  const competing = [...original, { id: 'dad', name: 'Brush layer 2', type: 'ink', visible: true, owner: 'dad',
    strokes: [{ tool: 'pen', width: 8, color: '#123456', points: [[40, 20]] }] }];
  await page.route('**/draft', async route => {
    const data = route.request().postDataJSON();
    const other = await request.post('/api/works/' + id + '/draft', {
      headers: { 'X-Doodle-Role': 'dad' }, data: { ...data, layers: competing, key: 'competing' },
    });
    expect(other.status()).toBe(200);
    await route.continue();
  }, { times: 1 });
  await line(page);
  await expect(page.getByRole('alert')).toContainText('Someone updated');
  await expect(page.getByRole('button', { name: 'Download my drawing' })).toBeVisible();
  await expect(drawing(page).locator('canvas')).toHaveCount(1);
  expect((await family(request, 'mom')).works.find(w => w.id === id).draft.layers).toEqual(competing);
});

test('Separate devices require pairing and a child cannot unlock parent tools', async ({ browser, page }) => {
  const kid = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await kid.addInitScript(english);
  const artist = { 'X-Doodle-Role': 'child' };
  const mom = { 'X-Doodle-Role': 'mom' };
  const client = kid.request;
  try {
    await page.goto('/');
    await expect(page.getByRole('link', { name: /I’m an artist/ })).toHaveAttribute('href', './child/');
    await page.getByRole('link', { name: /I’m a parent/ }).click();
    await expect(page).toHaveTitle(/Parent Studio/);
    await page.getByLabel('Parent password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    expect((await client.get('/api/family', { headers: mom })).status()).toBe(401);
    expect((await client.get('/api/changes?studio=child')).status()).toBe(401);
    expect((await client.get('/media/unknown')).status()).toBe(401);
    const code = await pairChild(page, kid);
    await expect(kid).toHaveTitle(/Artist Studio/);
    expect((await client.post('/api/login', { headers: artist, data: { password: code } })).status()).toBe(401);
    expect((await client.get('/api/family', { headers: mom })).status()).toBe(401);
    expect((await client.post('/api/pair', { headers: artist, data: {} })).status()).toBe(403);
    expect((await client.post('/api/settings', { headers: artist, data: { ai: false } })).status()).toBe(403);
    expect((await client.post('/api/invite', { headers: mom, data: {} })).status()).toBe(401);
    expect((await family(client, 'child')).settings).not.toHaveProperty('interest');
    await page.getByRole('button', { name: /Space Trip/ }).click();
    await page.getByRole('button', { name: 'Send invitation' }).click();
    await kid.getByRole('button', { name: /Space Trip/ }).first().click();
    await line(kid, 'touch');
    await expect(kid.locator('.sync')).toContainText('Autosaved');
    await kid.reload();
    await expect(drawing(kid)).toBeVisible();
    await kid.goto('/parent');
    await expect(kid.getByLabel('Parent password')).toBeVisible();
    await expect(kid.locator('.parent-nav')).toHaveCount(0);
    await kid.goto('/child');
    await expect(drawing(kid)).toBeVisible();
    await deskButton(page, 'Parent tools');
    await page.getByRole('button', { name: 'Pair device' }).click();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Disconnect all artist devices' }).click();
    await expect(kid.getByLabel('Pairing code')).toBeVisible();
    expect((await client.get('/api/family', { headers: artist })).status()).toBe(401);
    await page.getByRole('button', { name: 'Close pairing' }).click();
    await done(page);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: /I’m a parent/ })).toBeVisible();
    await page.goto('/parent/');
    await expect(page.getByLabel('Parent password')).toBeVisible();
  } finally { await kid.close(); }
});

test('Autosave waits for pen-up and preserves a stroke across a delayed response', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
  await openParent(page);
  await expect(page).toHaveTitle(/Doodle Buddy/);
  await expect(page).toHaveURL(/\/parent\/$/);
  await page.getByRole('button', { name: 'Send invitation' }).click();
  const drafts = [];
  const gate = Promise.withResolvers();
  await page.route('**/draft', async route => {
    drafts.push(route.request().postDataJSON());
    if (drafts.length === 1) await gate.promise;
    await route.continue();
  });
  await line(page);
  const box = await drawing(page).boundingBox();
  async function start(y) {
    await page.mouse.move(box.x + box.width * .2, box.y + box.height * y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .4, box.y + box.height * y);
  }
  await start(.5);
  await page.waitForTimeout(1200);
  expect(drafts).toHaveLength(0);
  await page.mouse.up();
  await expect.poll(() => drafts.length).toBe(1);
  await start(.3);
  const response = page.waitForResponse('**/draft');
  gate.resolve();
  await (await response).finished();
  await page.waitForTimeout(150);
  await expect(page.locator('.sync')).toHaveText('Saving…');
  await page.mouse.move(box.x + box.width * .8, box.y + box.height * .3);
  await page.mouse.up();
  await expect(page.locator('.sync')).toHaveText('Autosaved');
  const strokes = draft => draft.layers.flatMap(layer => layer.strokes || []);
  expect(drafts.map(draft => strokes(draft).length)).toEqual([2, 3]);
  const points = strokes(drafts[1])[2].points;
  expect(points.at(-1)[0]).toBeGreaterThan(points[0][0] * 3);
  await page.reload();
  await expect(drawing(page)).toBeVisible();
  await expect(page.locator('vite-error-overlay')).toHaveCount(0);
  // Both ends of the stroke that crossed the response survived a reload.
  const ink = await drawing(page).locator('canvas').first().evaluate(canvas => {
    const context = canvas.getContext('2d');
    const row = context.getImageData(0, canvas.height * .3, canvas.width, 1).data;
    return [.25, .75].map(x => row[Math.floor(canvas.width * x) * 4 + 3]);
  });
  expect(ink).toEqual([255, 255]);
  await snapshot(page, 'autosave');
  expect(errors).toEqual([]);
});

test('Drawing and sticker tools fit the viewport without page scrolling', async ({ page }) => {
  await openParent(page);
  await deskButton(page, 'Send invitation');
  await expect(drawing(page)).toBeVisible();
  for (const role of ['Mom', 'Artist']) {
    if (role === 'Artist') {
      await selectRole(page, role);
      await page.getByRole('button', { name: /Magic Castle/ }).first().click();
    }
    for (const mode of ['Brush', 'Stickers']) {
      if (mode === 'Stickers') {
        await deskButton(page, 'Stickers · AI stickers');
        await deskButton(page, 'Add Star');
        await expect(page.getByLabel('Sticker rotation')).toBeVisible();
      }
      for (const [width, height] of [[1440,900], [1280,720], [1024,768], [810,1080], [390,844], [375,667], [320,568], [844,390], [667,375], [568,320]]) {
        await page.setViewportSize({ width, height });
        const result = await page.evaluate(() => {
          const root = document.documentElement;
          const outside = [...document.querySelectorAll('.playroom button, .drawing, .transforms input')].filter(node => {
            const rect = node.getBoundingClientRect();
            return rect.top < 0 || rect.left < 0 || rect.bottom > innerHeight || rect.right > innerWidth;
          });
          return [root.scrollWidth, root.scrollHeight, outside.map(node => node.ariaLabel || node.textContent)];
        });
        expect(result, [role, mode, width, height].join(' ')).toEqual([width, height, []]);
        const board = await drawing(page).boundingBox();
        expect(board.width).toBeGreaterThan(170);
        expect(board.width / board.height).toBeCloseTo(4 / 3, 2);
      }
    }
  }
});

async function brush(page, name) {
  await deskButton(page, 'All brushes');
  const library = page.getByRole('dialog', { name: 'All brushes' });
  await expect(library.locator('canvas')).toHaveCount(9);
  await library.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
}

// A compact pixel signature lets a test compare ink across reloads and turns
// without putting long data URLs into a failing test report.
const pixels = container => container.locator('canvas').evaluateAll(nodes => nodes.map(canvas => {
  // Repeated readback on the live canvas can itself switch Chromium from
  // GPU to software rendering in the middle of a test.
  const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d', { willReadFrequently: true });
  copy.drawImage(canvas, 0, 0);
  const bytes = copy.getImageData(0, 0, canvas.width, canvas.height).data;
  return new Uint32Array(bytes.buffer).reduce((value, pixel) => Math.imul(value, 31) + pixel | 0, 0);
}));

async function arc(page, path, steps = 26) {
  const box = await drawing(page).boundingBox();
  for (let i = 0; i <= steps; i++) {
    const [x, y] = path(i / steps);
    await page.mouse.move(box.x + box.width * x / 800, box.y + box.height * y / 600);
    if (!i) await page.mouse.down();
  }
  await page.mouse.up();
}

async function figure(page, name) {
  if (process.env.DOODLE_SCREENSHOTS) await page.getByRole('dialog').screenshot({
    animations: 'disabled', path: join(process.env.DOODLE_SCREENSHOTS, `${name}.png`),
  });
}

test('Material brushes draw distinct marks, survive undo and reload, and match the replay', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openParent(page);
  await page.getByLabel('Activity name').fill('Nine brush samples');
  await deskButton(page, 'Send invitation');
  await expect(drawing(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Replay' })).toBeDisabled();
  const names = ['Pen', 'Crayon', 'Watercolor', 'Stars', 'Pencil', 'Marker', 'Rainbow pen', 'Bubbles', 'Glow'];
  await deskButton(page, 'Bold brush tip');
  const signatures = new Set();
  for (const [i, name] of names.entries()) {
    await brush(page, name);
    const before = await pixels(drawing(page));
    await arc(page, t => [90 + t * 620, 58 + i * 61 + 16 * Math.sin(t * Math.PI * 3)], 18);
    const after = await pixels(drawing(page));
    expect(after, name).not.toEqual(before);
    signatures.add(after[0]);
  }
  expect(signatures.size).toBe(names.length);
  await snapshot(page, 'brush-samples');
  await deskButton(page, 'All brushes');
  await figure(page, 'brush-library');
  await done(page);
  await deskButton(page, 'Undo');
  const undone = await pixels(drawing(page));
  await deskButton(page, 'Redo');
  expect(await pixels(drawing(page))).not.toEqual(undone);
  await deskButton(page, 'Save drawing');
  await expect(page.getByRole('button', { name: 'Replay' })).toBeEnabled();
  const saved = await pixels(drawing(page));
  await page.reload();
  await expect(drawing(page)).toBeVisible();
  expect(await pixels(drawing(page))).toEqual(saved);
  await deskButton(page, 'Replay');
  await page.getByRole('slider', { name: 'Replay position' }).press('End');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  expect(await pixels(page.locator('.replay-frame'))).toEqual(saved);
  await done(page);
  await deskButton(page, 'Crayon');
  await line(page, 'touch');
  await expect(page.locator('.sync')).toHaveText('Autosaved');
  const live = await pixels(drawing(page));
  expect(live).not.toEqual(saved);
  await page.reload();
  await expect(drawing(page)).toBeVisible();
  expect(await pixels(drawing(page))).toEqual(live);
});

test('Creative relay passes a pin both ways, protects ink and replays two saved turns', async ({ page, context }) => {
  test.slow();
  const kid = await context.newPage();
  await kid.emulateMedia({ reducedMotion: 'reduce' });
  await openParent(page);
  await pairChild(page, kid);
  await page.getByRole('button', { name: /Forest Cabin/ }).click();
  await page.getByLabel('Activity name').fill('Rainbow Cabin');
  await deskButton(page, 'Send invitation');
  await kid.getByRole('button', { name: /Rainbow Cabin/ }).first().click();
  await deskButton(kid, 'Stickers · AI stickers');
  await deskButton(kid, 'Add Forest Cabin');
  for (let i = 0; i < 4; i++) await kid.getByLabel('Sticker size').press('PageUp');
  await deskButton(kid, 'Brush · Free draw');
  await deskButton(kid, 'Crayon');
  await deskButton(kid, 'Leaf green');
  await deskButton(kid, 'Bold brush tip');
  await arc(kid, t => [95 + 610 * t, 465 - 18 * Math.sin(5 * Math.PI * t)]);
  await brush(kid, 'Rainbow pen');
  await deskButton(kid, 'Grape purple');
  await arc(kid, t => [400 - 277 * Math.cos(Math.PI * t), 295 - 213 * Math.sin(Math.PI * t)], 48);
  await expect(kid.locator('.sync')).toHaveText('Autosaved');
  const artistsInk = await pixels(drawing(kid));
  await expect.poll(() => pixels(drawing(page))).toEqual(artistsInk);
  await expect(kid.getByRole('button', { name: 'Replay' })).toBeDisabled();
  await deskButton(kid, 'Draw here');
  const target = tab => tab.getByRole('button', { name: 'Choose a spot on the drawing.' });
  const box = await target(kid).boundingBox();
  await target(kid).click({ position: { x: box.width * .73, y: box.height * .39 } });
  await target(kid).press('ArrowLeft');
  await deskButton(kid, 'What could go here?');
  await figure(kid, 'spot-picker');
  await kid.getByText('Add a story or voice note').click();
  await kid.getByLabel('Story note (optional)').fill('What would you put under the rainbow?');
  const position = await kid.locator('.spot-picker .spot').getAttribute('style');
  await deskButton(kid, 'Send to parents');
  const mark = tab => tab.locator('.paper-edge > .spot:has(.handoff-prompt)');
  await expect(mark(page)).toHaveText(/What could go here/);
  await expect(mark(page)).toHaveAttribute('style', position);
  await page.bringToFront();
  if (process.env.DOODLE_SCREENSHOTS) await expect(page.locator('.toast')).toHaveCount(0, { timeout: 9000 });
  await snapshot(page, 'received-prompt');
  await deskButton(page, 'Cheer');
  await deskButton(page, 'Pin to the drawing');
  await target(page).click({ position: { x: 50, y: 85 } });
  await page.getByLabel('Written cheer').fill('I love those colors!');
  await deskButton(page, 'Send encouragement');
  await expect(kid.locator('.pinned-cheer')).toContainText('I love those colors!');
  await done(page);
  await deskButton(page, 'Eraser');
  const beforeErase = await pixels(drawing(page));
  await drawing(page).click({ position: { x: 150, y: 230 } });
  await expect(page.getByText('The other artist’s lines are protected.')).toBeVisible();
  expect(await pixels(drawing(page))).toEqual(beforeErase);
  await deskButton(page, 'Stars');
  await deskButton(page, 'Bold brush tip');
  await deskButton(page, 'Sunny yellow');
  await arc(page, t => [209 + t * 380, 228 - 84 * Math.sin(t * Math.PI)]);
  await expect(mark(page)).toHaveCount(0);
  await deskButton(page, 'Eraser');
  await line(page);
  const both = await pixels(drawing(page));
  expect(both).toHaveLength(2);
  expect(both[0]).toBe(artistsInk[0]);
  await deskButton(page, 'Draw here');
  await page.getByText('Add a story or voice note').click();
  await page.getByLabel('Story note (optional)').fill('I added a trail of stars. Where does it lead?');
  await deskButton(page, 'Send to artist');
  await expect(mark(kid)).toHaveText(/Draw here with me/);
  await expect(kid.locator('.pinned-cheer')).toHaveCount(0);
  await kid.bringToFront();
  await expect.poll(() => pixels(drawing(kid))).toEqual(both);
  await deskButton(kid, 'Our story');
  await expect(kid.locator('.timeline li')).toHaveCount(3);
  await expect(kid.locator('.cheer-log')).toContainText('I love those colors!');
  await kid.getByText('See this spot').click();
  await expect(kid.locator('.cheer-log .spot')).toHaveCount(1);
  await kid.getByRole('dialog').getByRole('button', { name: 'Replay' }).click();
  await expect(kid.getByText('Turn 1 of 2')).toBeVisible();
  await deskButton(kid, 'Turn 1 · Artist');
  await expect(kid.locator('.replay-frame .spot')).toHaveAttribute('style', position);
  expect(await pixels(kid.locator('.replay-frame'))).toEqual(artistsInk);
  await deskButton(kid, 'Next turn');
  await expect(kid.getByText('Turn 2 of 2')).toBeVisible();
  await deskButton(kid, 'Previous turn');
  await deskButton(kid, 'Playback speed 1×');
  await deskButton(kid, 'Play');
  await expect(kid.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await deskButton(kid, 'Pause');
  await deskButton(kid, 'Restart replay');
  await expect(kid.getByRole('slider', { name: 'Replay position' })).toHaveValue('0');
  await deskButton(kid, 'Turn 2 · Mom');
  await expect(kid.locator('.replay-notes')).toContainText('trail of stars');
  expect(await pixels(kid.locator('.replay-frame'))).toEqual(both);
  await figure(kid, 'family-replay');
  await done(kid);
  expect(await pixels(drawing(kid))).toEqual(both);
  await page.bringToFront();
  await deskButton(page, 'Replay');
  await deskButton(page, 'Playback speed 1×');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible({ timeout: 16000 });
  expect(await pixels(page.locator('.replay-frame'))).toEqual(both);
  await done(page);
  await kid.bringToFront();
  await kid.reload();
  await expect(mark(kid)).toHaveText(/Draw here with me/);
  expect(await pixels(drawing(kid))).toEqual(both);
  await kid.setViewportSize({ width: 375, height: 667 });
  await snapshot(kid, 'phone-artist');
  await deskButton(kid, 'Replay');
  await deskButton(kid, 'Turn 2 · Mom');
  await snapshot(kid, 'phone-replay');
  await done(kid);
  await deskButton(kid, 'Crayon');
  await line(kid, 'touch');
  const later = await pixels(drawing(kid));
  expect(later[0]).not.toBe(artistsInk[0]);
  expect(later[1]).toBe(both[1]);
});

test('Creative relay controls fit compact screens in both languages and voice stays optional', async ({ page }) => {
  test.slow();
  await openParent(page);
  await deskButton(page, 'Send invitation');
  await deskButton(page, 'Stars');
  await drawing(page).click();
  await deskButton(page, 'Draw here');
  await page.getByText('Add a story or voice note').click();
  await record(page, 'Record story');
  await deskButton(page, 'Send to artist');
  await deskButton(page, 'Replay');
  const voice = page.locator('.replay audio');
  await expect(voice).toHaveJSProperty('paused', true);
  await voice.evaluate(element => element.play());
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await done(page);
  const sizes = [[1280, 720], [390, 844], [320, 568], [568, 320], [844, 390]];
  for (const zh of [false, true]) {
    if (zh) {
      await page.setViewportSize({ width: 1024, height: 768 });
      await deskButton(page, 'Display settings');
      await deskButton(page, 'Increase Interface size');
      for (let i = 0; i < 3; i++) await deskButton(page, 'Increase Font size');
      await deskButton(page, '中文');
      await deskButton(page, '完成');
    }
    const dialogs = zh ? ['全部笔刷', '定点接画', '加油', '回放'] : ['All brushes', 'Draw here', 'Cheer', 'Replay'];
    for (const name of dialogs) {
      await deskButton(page, name);
      if (name === dialogs[2]) await deskButton(page, zh ? '标在画上' : 'Pin to the drawing');
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const result = await page.getByRole('dialog').evaluate(dialog => {
          const box = dialog.getBoundingClientRect();
          const panel = dialog.querySelector('.desk-content');
          return [box.x, box.y, innerWidth - box.right, innerHeight - box.bottom,
            panel.clientWidth - panel.scrollWidth, dialog.clientWidth - dialog.scrollWidth].map(n => Math.round(Math.min(0, n + 1)));
        });
        expect.soft(result, [name, width, height].join(' ')).toEqual([0, 0, 0, 0, 0, 0]);
        if (name === dialogs[3]) await expect(page.locator('.player-controls .primary')).toBeInViewport({ ratio: .95 });
        if (width === 320 || width === 568) await snapshot(page, `${name}-${width}`);
      }
      await deskButton(page, name === dialogs[1] ? (zh ? '取消' : 'Cancel') : (zh ? '完成' : 'Done'));
    }
  }
});

# Doodle Buddy · Family Art Studio

Draw together one turn at a time. Mom, Dad and Artist share one family workspace. Use the role switcher to change turns in the same tab. The app opens with a sample called **My First Drawing**.

## Run locally

Use Node.js 22.12 or later and npm. From this directory, run the following commands.

```sh
npm ci
npm run dev
```

Open [Doodle Buddy](http://127.0.0.1:4173/). For a production build, run `npm run build && npm start`. If the port is busy, use `PORT=4174 npm run dev`.

## Try a relay

1. As **Mom**, open **New activity**. Choose **Magic Castle** or **Custom theme**. Edit the invitation, optionally record and replay a voice note, then select **Send invitation**. Drawing tips use the child’s age, interests and time available.
2. Switch to **Artist**. Open the invitation in **Messages**. Choose **Stickers**, then tap a picture or choose **Make my own**. Try “a pink castle and a whale with rainbow wings.” Choose **Ask me a question** to add details, then **Make stickers**. Drag each sticker separately and use the size and rotation sliders.
3. Choose **Brush** to draw. Try the colors, brush sizes, eraser and undo. **Help me** offers a hint on request. **Tell a story** lets you write or record a note. The canvas saves automatically. **Save** finishes a turn, **Show Mom and Dad** shares it, and **Pass it on** asks a parent to take a turn.
4. Switch to **Dad**. Open the message and select the dragon in **Stickers**. Under **Layers**, add a **Brush layer**. Draw, choose **Tell a story** to record a reply, then use **Pass it on** to send the drawing back to the child.
5. Switch to **Artist** to hear the reply and keep drawing. Save and reload, then open **Gallery** to revisit the drawing and **Our story** to see earlier turns.
6. In **Settings**, either parent can control free drawing, stickers, hints and sticker requests per drawing. Each successful request counts once, including requests that produce multiple stickers. Failures do not count. Reloading or lowering the limit keeps the current count. Existing drawings remain available.

## Live drawing and encouragement

Open the app in two tabs. Choose **Artist** in one tab and **Mom** or **Dad** in the other. Open the same drawing in both. Parents can send an emoji or sticker from **Cheer on your artist**, or use **Record voice comment**, preview it, then **Send voice comment**. On phones, **Cheer** jumps to the controls. A pop-up floats over the paper without intercepting the pen. Voice comments wait for a tap to play below the picture. Cheers stay separate from the image, story turns and AI reviews.

- After a stroke, sticker edit, undo or redo, the app batches edits for up to 320 ms and writes the latest drawing. Wait for **Autosaved** before closing the browser. Switching roles or leaving the drawing within the app flushes pending edits. Unsent story notes and recordings still require an explicit save or send.
- **Save**, **Pass it on** and **Show Mom and Dad** create reviewed turns. Drafts do not create turns or send images for online review. Save before handing the brush to someone else to retain your own turn review. If someone else edits a draft, their comparison starts from the drawing they saw.
- Updates arrive after a completed edit. Node uses server-sent events for clients on the same private server. The static Pages build uses IndexedDB and BroadcastChannel within one browser profile and origin. It does not sync separate devices.
- Take turns drawing. Parents can cheer while the child draws. If two people edit the same revision, the second writer can download a PNG before reloading. There is no automatic merge. Temporary failures show a retry button.

## Optional classroom comparison

In **New activity → Parent interaction**, leave **Family relay** selected for ordinary play. For the study, choose **Study · With parents** or **Study · Solo (control)**. The condition stays with the drawing. Both groups start from the same preset prompt without custom invitation audio. Solo allows the parent to watch but blocks drawing edits, cheers, replies and child sharing for that activity. The role switcher is for a supervised demo, not participant authentication.

Choose **Turn review → Compare study groups** to compare by theme. Assign conditions outside the app, keep duration, themes, tools and assistance consistent, and obtain permission before collecting children's work. Ordinary activities are excluded. Counts use all assigned drawings, including empty ones, as the denominator. Artist strokes and sticker additions count completed actions even if later undone. Brush colors count distinct pen colors. Drawing seconds sum pen and eraser contact up to 60 seconds per gesture, excluding idle time and sticker dragging. These are engagement indicators. Scores use rated child turns only, with sample sizes shown separately. The dashboard is descriptive and does not establish causality.

## Navigation

**Gallery** and **Messages** are in the same place for all three roles. Open a drawing from either one. **Back to canvas** returns to the selected drawing. Switching family members on the canvas keeps the same drawing open. Switching in the gallery keeps the gallery open. From a parent-only screen, switching to Artist opens the gallery.

The drawing tools and **Save** and **Pass it on** buttons work the same way for everyone. Only the recipient changes. On the canvas, parents can find **New activity**, **Turn review** and **Settings** below the drawing tools.

## Turn review

Parents can choose a drawing and turn in **Turn review** or use **Review this turn** in the story. Compare the before and after images, check the notes, and expand **Ideas and hints in order** to see what the artist and assistant contributed.

Each new saved turn has separate evidence for originality, elaboration and continuity. Each dimension receives 0–2 points when supported by evidence. Uncertain judgments are marked **Unclear**. Continuity is **Not applicable** on the first turn. Invitations and repeat saves without changes do not create reviews. Older turns without enough history keep their original records.

The rubric is experimental and has not been validated against independent human reviews. Use it to discuss a drawing, never to judge a child’s ability. Children see a concrete observation in their story. Scores and the detailed activity trace are available to parents only.

Local rules compare layers, sticker choices, notes and the order of hints and ideas. They cannot recognize freehand objects or interpret voice notes. Built-in labels from older versions are displayed in English. Family members’ own drawings, messages and recordings keep their original content.

## Voice, privacy and optional AI

- **Recording** uses the browser microphone when requested. Use localhost, 127.0.0.1 or trusted HTTPS. If access is denied, type a message instead. Voice notes are saved on the computer running the app when sent. Read-aloud uses an English voice on the device. Offline dictation needs browser support and an installed US English speech pack.
- **Local mode** uses rule-based hints and a built-in sticker collection. If nothing matches, it supplies a sample star. No external service is required.
- **Online tools** are optional. Copy `.env.example` to `.env`, set `OPENAI_API_KEY` on the server, restart and enable **Allow online AI tools** in Settings. Models can be changed with `OPENAI_TEXT_MODEL`, `OPENAI_IMAGE_MODEL` and `OPENAI_TRANSCRIBE_MODEL`. Hints and sticker requests send the submitted idea and basic context to OpenAI. They exclude canvas images and family messages. A separate confirmation is required to send a selected idea recording for transcription. Avoid including personal details.
- **Online turn reviews** require separate parental consent and an image-capable text model. Each finished turn sends the before and after PNGs, theme, invitation, participant roles, current and earlier written notes, layer changes, ideas, hints and sticker names to OpenAI. Reviews exclude recordings. Turning the option off stops future requests and cannot recall data already sent.
- **Feedback approval** happens after saving. If online review fails, the local review remains available and a parent can retry. **Approve and share** replaces the local observation with the approved feedback.
- **Storage** defaults to `.doodle-data/`. Set `DOODLE_DATA_DIR` to use another directory. The family state lives in `family.json`, with recordings and previews under `media/`. Session storage remembers the role and page. Wait for the canvas save indicator before closing the browser. Role switching is for demonstration and does not provide authentication. Keep the local server private.

## Verification

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
# Alternatively, use an installed Chrome browser.
DOODLE_BROWSER_CHANNEL=chrome npm run test:e2e
# Run the two-tab workflow against a local Pages build.
DOODLE_TEST_PAGES=1 DOODLE_BROWSER_CHANNEL=chrome npm run test:e2e
```

Browser tests use an isolated family directory and a simulated microphone. They cover invitations, role switching, mouse and touch drawing, stickers, permissions, retries, persistence and turn reviews. Speech selection and online services use test doubles. Real voice availability and live model responses depend on the device and account.

## GitHub Pages

Run `npm run build:pages` to build `dist-pages/` for the [public demo](https://wyifei26.github.io/doodle-buddy/). The static version stores each family’s data in IndexedDB in the current browser and uses local tools only. Publishing the new build is a separate step.

# Doodle Buddy · Family Art Studio

Draw together one turn at a time. A parent starts a drawing in the **parent studio**. The child opens the same work in the **artist studio**. Both studios share a single family gallery, including the sample **My First Drawing**.

| Address | Who uses it | First screen |
| --- | --- | --- |
| [Home](http://127.0.0.1:4173/) | Everyone | Links to the two studios |
| [Parent studio](http://127.0.0.1:4173/parent/) | Mom and Dad | Parent password, then New activity |
| [Artist studio](http://127.0.0.1:4173/child/) | Child | Device pairing, then Gallery |

Each studio has its own HTML entry, React entry and saved navigation. The artist entry excludes the parent invitation, review, settings and device-management components.

The [illustrated guide to the update](docs/Doodle-Buddy-Update.docx) compares all nine brushes and follows one drawing from the child’s first question to the parent’s reply and the replay of both turns.

## Display settings

Open the gear on the home screen or in either studio. The interface starts in Simplified Chinese. Choose English, adjust interface size (90–110%) and font size (90–130%), or reset all three. Changes apply immediately to tabs in the same browser on this origin. Family permissions are saved separately.

## Run locally

Use Node.js 22.12 or later and npm. From this directory, run the following commands.

```sh
npm ci
npm run dev
```

1. Open [the parent studio](http://127.0.0.1:4173/parent/). On the first local run, create a private password of 12–256 characters. The development server allows setup only on loopback. It stores a salt and scrypt hash in the data directory. A server-provided `DOODLE_PARENT_PASSWORD` overrides this file.
2. Choose **Pair device → Get pairing code**. Open [the artist studio](http://127.0.0.1:4173/child/) in a separate browser tab or profile. Enter the six digits. Each code expires after five minutes, five unsuccessful guesses, one successful use or generation of a new code.
3. Keep both studios open. The child can return directly to the artist URL. Use **Disconnect all artist devices** to cancel outstanding codes and revoke child access. Wait for autosaves first. The exit button signs the parent out or disconnects the current artist browser.

On a shared computer, sign out of the parent studio before handing over the device. Use separate browser profiles for stronger separation. An unlocked parent tab gives access to all parent tools. **Mom** and **Dad** share one password and have separate message inboxes.

If another server is already using this project, give the new process a separate data directory and port, e.g. `PORT=4174 DOODLE_DATA_DIR=.doodle-data/preview npm run dev`. Never run two writers on the same directory.

## Private deployment

This release supports **one family per Node process and data directory**. Run `npm run build && npm start` after local setup, or set `DOODLE_PARENT_PASSWORD` in the server environment before starting. The production server refuses to start without credentials. Set a unique strong secret, keep it out of source control and rotate it by updating the environment and restarting.

For separate physical devices, serve the Node app at the root of a shared HTTPS origin. Use a reverse proxy with the original Host header and unbuffered `/api/changes` event streams. Set `DOODLE_SECURE_COOKIES=1` for HTTPS. Keep the Node port private. A loopback address works only on the same machine. Keep the data directory on a private persistent volume outside the web root.

- Server-side sessions authorize family data, media and updates. A parent request also needs the tab credential. A role header alone grants no access. The child receives drawing permissions and shared story content without parent assessment details or child profile settings.
- The parent session lasts eight hours. Signing in again in the same browser replaces the previous parent session. Artist pairing lasts up to seven days. Sessions and codes live in memory and end on server restart. Drawings, messages and media persist. Save before restarting or revoking access.
- Back up the entire private data directory. If upgrading the original demo, stop the old process before rebuilding and reuse its directory. Existing family data needs no conversion.
- Public multi-family hosting would need account isolation, identity recovery, data deletion and retention controls, and a privacy review for children's content.

## Try a relay

1. As **Mom**, open **New activity**. Choose **Magic Castle** or **Custom theme**. Edit the invitation, optionally record and replay a voice note, then select **Send invitation**. Drawing tips use the child’s age, interests and time available.
2. In the **artist studio**, look for **New from Mom**. Open the invitation in **Messages**. Choose **Stickers**, then tap a picture or choose **Make my own**. Try “a pink castle and a whale with rainbow wings.” Choose **Ask me a question** to add details, then **Make stickers**. Drag each sticker separately and use the size and rotation sliders.
3. Choose **Brush** and tap **More** to see all nine brushes. Try a crayon path and a rainbow above the castle. Under the picture, choose **Draw here**, move the heart to the sky and pick **What could go here?** Add an optional story or voice note and choose **Send to parents**.
4. In the **parent studio**, open the message and look for the pin. Try **Cheer → Pin to the drawing** to comment on the rainbow. Use **Stars** to draw a trail in the sky. Choose **Draw here** to mark the next spot or use **Pass it on** to return the drawing without a pin.
5. In the **artist studio**, open **Replay** to see both turns. Use the thumbnails to compare the two pictures. Open **Our story** to revisit earlier pins, comments and recordings.
6. In **Settings**, either parent can control free drawing, stickers, hints and sticker requests per drawing. Each successful request counts once, including requests that produce multiple stickers. Failures do not count. Reloading or lowering the limit keeps the current count. Existing drawings remain available.

## Live drawing and encouragement

The canvas and drawing tools share one screen. Open **Layers**, **Tell a story** or **Our story** when needed. Choose **Done** to return to drawing. Parents can open **Parent tools** for settings, new activities and turn reviews.

Open the same drawing in both studios. **Draw here** lets either artist invite the other to draw, guess or suggest an idea. Tap the picture, drag the heart or use the arrow keys to move it. The pin stays at a position on the paper even if a sticker moves. It clears as the next artist draws and stays available in **Our story**. The saved picture contains only the artwork.

Parents can use **Cheer** for a reaction, a short message (up to 120 characters) or a voice comment. Use **Pin to the drawing** to point to a detail. The pop-up lets the child keep drawing. A cheer leaves the drawing revision, turn count and reviews unchanged.

### Brush styles and layers

**More** opens Pen, Crayon, Watercolor, Stars, Pencil, Marker, Rainbow pen, Bubbles and Glow. The previews follow the selected color and size. Pick a brush from the library to put it on the quick strip. **Layers** also has a continuous size slider.

Each artist draws on their own ink layers. The desk creates a layer for the first stroke when needed. Erasing, hiding or deleting someone else’s ink is blocked. Older drawings with unattributed lines keep those lines on a separate layer. Stickers remain shared.

### Turn replay

Open **Replay** above the drawing or inside **Our story**. Drag the playhead, jump between turns or change speed (0.5×, 1× or 2×). A thumbnail jumps to the finished picture for that turn. Voice notes play on request and pause the animation. If reduced motion is enabled, playback starts paused.

Replay reconstructs visible strokes, eraser marks and saved sticker positions. The timing is condensed. Intermediate sticker drags and undone marks are omitted. Older turns with a preview appear as still pictures. Invitations and unfinished drafts do not appear as separate turns. Each new turn stores the changes to the visible artwork, with a starting snapshot when needed. The studios fetch these records only when someone opens a replay.

### Saving and sharing

- The app saves after 900 ms of inactivity. During continuous drawing it saves at the next pause between strokes after 5 seconds. Wait for **Autosaved** before closing the browser. Changing parent profiles or leaving the drawing within the app flushes pending edits. Unsent story notes and recordings still require an explicit save or send.
- **Save** finishes a changed drawing. **Show Mom and Dad**, **Pass it on** and a sent **Draw here** invitation also create reviewed turns. Drafts do not create turns or send images for online review. Save before handing the brush to someone else to retain your own turn review. If someone else edits a draft, their comparison starts from the drawing they saw.
- Updates arrive after a completed edit. Node uses server-sent events for clients on the same private server. The static Pages build uses IndexedDB and BroadcastChannel within one browser profile and origin. It does not sync separate devices.
- Take turns drawing. Parents can cheer while the child draws. If two people edit the same revision, the second writer can download a PNG before reloading. There is no automatic merge. Temporary failures show a retry button.

## Optional classroom comparison

In **New activity → Parent interaction**, leave **Family relay** selected for ordinary play. For the study, choose **Study · With parents** or **Study · Solo (control)**. The condition stays with the drawing. Both groups start from the same preset prompt without custom invitation audio. Solo allows the parent to watch but blocks drawing edits, cheers, replies and child sharing for that activity. Each family instance shares a single child identity. Use separate instances for unrelated participants.

Choose **Turn review → Compare study groups** to compare by theme. Assign conditions outside the app, keep duration, themes, tools and assistance consistent, and obtain permission before collecting children's work. Ordinary activities are excluded. Counts use all assigned drawings, including empty ones, as the denominator. Artist strokes and sticker additions count completed actions even if later undone. Brush colors count distinct pen colors. Drawing seconds sum pen and eraser contact up to 60 seconds per gesture, excluding idle time and sticker dragging. These are engagement indicators. Scores use rated child turns only, with sample sizes shown separately. The dashboard is descriptive and does not establish causality.

## Navigation

**Gallery** and **Messages** are in the same place for all three roles. Open a drawing from either one. **Back to canvas** returns to the selected drawing. Changing parent profiles keeps the current drawing or screen. The artist studio restores its own gallery or drawing on refresh.

The drawing tools and **Save** and **Pass it on** buttons work the same way for everyone. Only the recipient changes. On the canvas, parents can find **New activity**, **Turn review**, **Settings** and **Pair device** below the drawing tools.

## Turn review

Parents can choose a drawing and turn in **Turn review** or use **Review this turn** in the story. Compare the before and after images, check the notes, and expand **Ideas and hints in order** to see what the artist and assistant contributed.

Each new saved turn has separate evidence for originality, elaboration and continuity. Each dimension receives 0–2 points when supported by evidence. Uncertain judgments are marked **Unclear**. Continuity is **Not applicable** on the first turn. Invitations and repeat saves without changes do not create reviews. Older turns without enough history keep their original records.

The rubric is experimental and has not been validated against independent human reviews. Use it to discuss a drawing, never to judge a child’s ability. Children see a concrete observation in their story. Scores and the detailed activity trace are available to parents only.

Local rules compare layers, sticker choices, notes and the order of hints and ideas. They cannot recognize freehand objects or interpret voice notes. Family members’ own drawings, messages and recordings keep their original content.

## Voice, privacy and optional AI

- **Recording** uses the browser microphone when requested. Use localhost, 127.0.0.1 or trusted HTTPS. If access is denied, type a message instead. Voice notes are saved on the computer running the app when sent. Read-aloud uses a local voice matching the interface language. Offline dictation needs browser support and a matching speech pack (zh-CN or en-US).
- **Local mode** uses rule-based hints and a built-in sticker collection. If nothing matches, it supplies a sample star. No external service is required.
- **Online tools** are optional. Copy `.env.example` to `.env`, set `OPENAI_API_KEY` on the server, restart and enable **Allow online AI tools** in Settings. Models can be changed with `OPENAI_TEXT_MODEL`, `OPENAI_IMAGE_MODEL` and `OPENAI_TRANSCRIBE_MODEL`. Hints and sticker requests send the submitted idea and basic context to OpenAI. They exclude canvas images and family messages. A separate confirmation is required to send a selected idea recording for transcription. Avoid including personal details.
- **Online turn reviews** require separate parental consent and an image-capable text model. Each finished turn sends the before and after PNGs, theme, invitation, participant roles, current and earlier written notes, layer changes, ideas, hints and sticker names to OpenAI. Reviews exclude recordings. Turning the option off stops future requests and cannot recall data already sent.
- **Feedback approval** happens after saving. If online review fails, the local review remains available and a parent can retry. **Approve and share** replaces the local observation with the approved feedback.
- **Storage** defaults to `.doodle-data/`. Set `DOODLE_DATA_DIR` to use another directory. The family state lives in `family.json`, with recordings and previews under `media/`. Session storage remembers the last page separately for each studio. Wait for the canvas save indicator before closing the browser.

## Verification

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
# Alternatively, use an installed Chrome browser.
DOODLE_BROWSER_CHANNEL=chrome npm run test:e2e
# Check both studios, the brush library, pinned prompts and replay on a local Pages build.
DOODLE_TEST_PAGES=1 DOODLE_BROWSER_CHANNEL=chrome npm run test:e2e
```

Browser tests use an isolated family directory and a simulated microphone. They cover login, pairing, revocation, access control, invitations, mouse and touch drawing, stickers, permissions, retries, persistence and turn reviews. They also compare ink after reload and replay, pass pins between tabs and check the controls on small screens in both languages. Speech selection and online services use test doubles. Real voice availability and live model responses depend on the device and account.

## GitHub Pages

Run `npm run build:pages` to build `dist-pages/` for the [public demo](https://wyifei26.github.io/doodle-buddy/). The static version includes `/doodle-buddy/parent/` and `/doodle-buddy/child/`. Both pages use the same IndexedDB database in the current browser and local tools only. Anyone in that browser can open either page. This demo has no authentication, device pairing or cross-device sync. Publishing the new build is a separate step.

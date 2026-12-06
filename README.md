# My Moments Backend

The REST API for **My Moments**, the Expo / React Native app in the sibling `my-moments` project. It is a Node.js + Express service, deployed to Google Cloud Run.

## What this API is for

Today the My Moments app keeps all of its data on the phone, in AsyncStorage. If you delete the app or change phones, your data is gone, and nothing is shared between devices. This API will store that data on a server instead, so it can be backed up and synced across devices. It will also call third-party services for the app.

Accounts are optional. The app keeps working on the device without one. Signing in adds three things:

- backing up data
- syncing between devices
- sentiment analysis of Journal entries (only for users who turn it on)

The app has five tabs. The API will support each one:

| App feature | What the app stores today (AsyncStorage) | What the API will provide |
| --- | --- | --- |
| **Gratitude**: a daily quote, three gratitudes, three things that would make today great, an affirmation | One `DailyEntry` per day (`YYYY-MM-DD`), plus the cached quote of the day | Save and fetch daily entries; serve the quote of the day |
| **Journal**: last night's sleep times, a free-form journal entry, a calendar of past days | The same `DailyEntry` (`sleep`, `journal`) | The same daily-entries endpoints, plus a date-range query for the calendar |
| **Focus**: a Pomodoro timer, with a log of finished sessions and a task list | Focus sessions per day (`FocusItem`), and tasks (`TaskItem`) | Log focus sessions; create, update and delete tasks |
| **Games**: Tic-Tac-Toe, Connect Four, Mad Libs | Match history (`Match`) | Record and list match results |
| **Settings**: dark/light mode and app color | `ThemeSettings` | Save and fetch the user's settings |

The data shapes come from [`types/data.ts`](../my-moments/types/data.ts) in the app. The API will keep the same field names, so the app's existing data can be uploaded as-is.

### Planned endpoints

None of these exist yet. They are a starting point for discussion and will change. All routes will be versioned under `/api/v1`.

| Method and path | Purpose |
| --- | --- |
| `GET /api/v1/daily-entries?from=YYYY-MM-DD&to=YYYY-MM-DD` | Daily entries in a date range (for the Journal calendar) |
| `GET /api/v1/daily-entries/:date` | One day's entry |
| `PUT /api/v1/daily-entries/:date` | Create or replace one day's entry |
| `GET /api/v1/quote/today` | Quote of the day, fetched from ZenQuotes and cached on the server |
| `GET /api/v1/focus-sessions?date=YYYY-MM-DD` | One day's focus sessions |
| `POST /api/v1/focus-sessions` | Log a finished focus session |
| `GET /api/v1/tasks` | List tasks |
| `POST /api/v1/tasks`, `PATCH /api/v1/tasks/:id`, `DELETE /api/v1/tasks/:id` | Add, update (e.g. complete) and delete a task |
| `GET /api/v1/matches`, `POST /api/v1/matches` | List and record game results |
| `GET /api/v1/settings`, `PUT /api/v1/settings` | Fetch and save settings: theme, and `sentimentOptIn` |
| `GET /api/v1/sentiment?from=YYYY-MM-DD&to=YYYY-MM-DD` | Sentiment results for Journal entries in a date range (opted-in users only) |

### Decisions

- **Sign-in:** Firebase Authentication with Google and email/password, with email verification.
  - Firebase handles sign-up, so this API has no registration endpoints.
  - The app sends a Firebase ID token as `Authorization: Bearer <token>`, and the API verifies it with `firebase-admin`.
  - Only `/api/v1/*` routes need a token.
- **Database:** [Firestore with MongoDB compatibility](https://docs.cloud.google.com/firestore/mongodb-compatibility/docs/overview).
  - Cloud Run connects with its own service account (IAM), so there is no IP allowlist, VPC or NAT to set up.
  - It uses the MongoDB Node.js driver, with `retryWrites=false`, which the service requires. That keeps a move to MongoDB Atlas possible later.
- **Encryption:** this API encrypts sensitive fields itself before saving them. A leaked database or backup then shows only ciphertext.
  - Fields encrypted: `journal`, `gratitude`, `great`, `affirmation`, and sentiment results.
  - Each user has an AES-256-GCM data key, wrapped by a Google Cloud KMS key. Deleting that key makes all of the user's data unreadable, including in backups.
  - `userId` and dates stay unencrypted so they can be queried.
  - The data is not end-to-end encrypted, because the backend has to read journal text to analyse it.
- **Sentiment analysis:** a separate, private Cloud Run service.
  - When an opted-in user saves a Journal entry, the API publishes a Pub/Sub message holding only the user id and date.
  - The service decrypts the entry and sends only its text to the Claude API (`claude-opus-5-5`, structured JSON output).
  - It stores the result encrypted. Turning the setting off deletes the results.

### Open questions

- **Sign in with Apple:** the App Store requires an equivalent privacy-focused sign-in, in practice Sign in with Apple, when an app offers Google sign-in. Decide before the first App Store submission.
- **Anthropic data retention:** check Anthropic's data retention terms for API requests, and whether Zero Data Retention is needed for journal text. Mention Claude in the privacy policy.
- **Offline use:** the app should keep working offline and sync when it reconnects, so it needs a rule for resolving conflicts between edits made on different devices.

## What exists today

| Route | Response |
| --- | --- |
| `GET /` | `{ "name": "my-moments-backend", "version": "<package version>" }` |
| `GET /health` | `{ "status": "ok" }`. Use it as a liveness check. |

Every error is returned as JSON: `{ "error": "<message>" }`. Unknown routes return 404, malformed JSON bodies 400, bodies over 100 KB 413, and unexpected errors 500.

The health route is `/health`, not `/healthz`, because Cloud Run reserves some URL paths that end in `z`.

## Running it locally

You need Node.js 22 or newer (`node -v`).

```sh
npm install
npm run dev     # restarts automatically when a file changes
# or
npm start       # runs the server the same way Cloud Run does
```

The server listens on port 8080. Set `PORT` to use another port:

```sh
PORT=3000 npm start
```

Check that it is running:

```sh
curl http://localhost:8080/health
# {"status":"ok"}
```

### Calling it from the app

- **iOS Simulator**: use `http://localhost:8080`.
- **Android Emulator**: use `http://10.0.2.2:8080`.
- **A real phone running Expo Go**: use your computer's LAN IP address, e.g. `http://192.168.1.20:8080`. The phone must be on the same Wi-Fi network.

## Tests

```sh
npm test
```

The tests use [Jest](https://jestjs.io/), the same test runner as the mobile app, and [supertest](https://github.com/ladjs/supertest). They live in [`__tests__/`](__tests__/). `src/app.js` builds the Express app without starting a server, so supertest can send requests to it without opening a port. When you add a route, add tests for it there.

## Project layout

```text
src/
  app.js        builds the Express app: middleware, routes, error handling
  server.js     entry point: reads PORT, starts listening, shuts down on SIGTERM
__tests__/      Jest + supertest tests
```

## Deploying to Cloud Run

Cloud Run tells the service which port to listen on through `PORT`, and sends `SIGTERM` before it stops an instance. `src/server.js` handles both: on `SIGTERM` it finishes the requests in progress, then exits.

There is no Dockerfile yet. Cloud Run can build the image from the source code with Google Cloud's buildpacks, which run `npm start`:

```sh
gcloud run deploy my-moments-backend --source . --region <region>
```

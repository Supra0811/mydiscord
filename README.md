# Lume

A cross-platform, real-time communication platform built with **React 18**, **TypeScript**, **Vite**, **Firebase**, and **Cloudflare Workers** — with an Aurora Glass interface inspired by Spell UI. The application supports **Web**, **Desktop (Electron)**, and **Android (Capacitor)**, offering real-time text chat, communities with text and voice channels, direct messages (DMs), peer-to-peer WebRTC audio/video calls with screen sharing, and media attachments.

## Key Features

* **Authentication & Profiles:** Sign in and sign up via email/password or Google account (with native Android sign-in via `@capacitor-firebase/authentication`), password reset, unique `@username` indexed in Firestore, profile avatar, bio, and real-time presence statuses (*Online*, *Idle*, *Do Not Disturb*, and *Offline* via heartbeat).
* **Servers & Channels:** Create servers with custom icons, generate and rotate invite links validated via `joinRequests`, manage server admins, and organize channels by category (`text` and `voice`).
* **Real-Time Messaging:** Channel and DM chat with typing indicators, `@username` autocomplete and mention highlighting, emoji reactions, pinned messages, message history search, read receipts (`readStatus`), and unread message counters.
* **Media, Voice Notes & GIFs:**
  * Up to 5 attachments per message (images up to 10 MB, videos up to 50 MB, and voice notes up to 15 MB).
  * Built-in browser audio recorder (`MediaRecorder`) for voice messages.
  * Trending and searchable GIF picker powered by the **GIPHY API**.
* **Voice & Video Calls (WebRTC P2P):**
  * Direct peer-to-peer mesh connections signaled via Firestore (`voiceRooms/{roomId}/signals`).
  * Microphone mute/unmute, deafen mode, camera toggle with front/rear camera switching, adaptive screen sharing, active speaker detection, per-participant volume sliders (0% to 200%), and a floating mini-player.
* **Multi-Platform Support:**
  * **Desktop (Electron):** System tray icon with unread message badge count and external link handling in the default browser.
  * **Android (Capacitor):** Automatic Picture-in-Picture (PiP) mode when leaving the app during active calls, plus a foreground service (`ScreenCaptureService` using `MediaProjection`) for native mobile screen sharing.

## Project Architecture

```text
├── android/                  # Native Android project (Capacitor + PiP + ScreenCaptureService)
├── electron/                 # Desktop main and preload processes (Electron)
├── public/                   # Public static assets
├── src/
│   ├── lib/
│   │   ├── androidBridge.ts  # JS <-> Java bridge for Android PiP & screen sharing
│   │   ├── auth.tsx          # Web and native Android authentication context
│   │   ├── callState.ts      # DM call state and stale timeout management
│   │   ├── firebase.ts       # Firebase App, Auth, and Firestore initialization
│   │   ├── models.ts         # TypeScript interfaces (Profile, Server, Channel, ChatMessage, etc.)
│   │   ├── notificationSounds.ts # Message & ringtone audio synthesis (Web Audio API)
│   │   ├── p2pRoom.ts        # WebRTC P2P engine, transceivers, audio analyser & Firestore signaling
│   │   ├── presence.ts       # Presence heartbeat and automatic inactivity detection
│   │   └── uploads.ts        # File validation and upload client for the Cloudflare Worker
│   ├── store/                # Lightweight global state stores with Zustand (chat.ts, call.ts)
│   └── ui/                   # React UI components (App, Chat, DmChat, VoiceRoom, Pickers, etc.)
├── worker/                   # Cloudflare Worker (secure upload proxy for Supabase Storage)
├── capacitor.config.ts       # Capacitor Android configuration
├── firebase.json             # Firebase Hosting and Firestore rules configuration
└── firestore.rules           # Cloud Firestore security and authorization rules
```

### Secure Media Upload Flow

To avoid exposing administrative storage keys in client bundles while staying within free-tier limits:

1. The frontend uploads files alongside the user's **Firebase ID Token** to the **Cloudflare Worker** (`/media/upload`).
2. The Worker cryptographically verifies the Firebase JWT via Google's JWKS endpoint and checks Firestore membership for the target channel or DM before accepting files.
3. Before writing to **Supabase Storage**, the Worker checks total bucket usage (1 GB free limit). If needed, it automatically evicts the oldest message attachments (`server/` and `dm/`) until 25 MB of headroom is available, always preserving user profile avatars (`profile/`).

## Prerequisites

* **Node.js** 20 or higher
* A **Firebase** project (Authentication with Email/Password and Google enabled, Cloud Firestore, and Firebase Hosting)
* A **Supabase** project with a public Storage bucket
* A **Cloudflare** account (Workers) to host the media proxy
* A **GIPHY** Web API key (optional, for GIF search)
* **Android Studio** / JDK 17+ (only required to build the Android APK)

## Local Setup & Development

### 1. Install Dependencies

```bash
NODE_ENV=development npm install --include=dev
```

### 2. Configure Frontend Environment Variables

Create a `.env.local` file in the project root with your Firebase credentials, Cloudflare Worker URL, and GIPHY API key:

```env
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id

VITE_VOICE_TOKEN_URL=https://your-worker.workers.dev
VITE_GIPHY_API_KEY=your_giphy_api_key
```

### 3. Configure and Deploy the Cloudflare Worker

Inside the `worker/` directory:

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put SUPABASE_STORAGE_KEY
npx wrangler deploy
```

Ensure `FIREBASE_PROJECT_ID`, `SUPABASE_URL`, and `SUPABASE_BUCKET` in `worker/wrangler.toml` match your projects.

### 4. Deploy Firestore Security Rules

From the project root:

```bash
firebase deploy --only firestore:rules
```

### 5. Run in Development Mode

* **Web:**
  ```bash
  npm run dev
  ```

* **Desktop (Electron):**
  ```bash
  npm run dev
  # In a second terminal:
  npm run electron
  ```

## Build & Deployment

### Web (Firebase Hosting)

```bash
npm run build
firebase deploy --only hosting
```

### Android (Capacitor)

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

The generated APK will be available at `android/app/build/outputs/apk/debug/app-debug.apk`.

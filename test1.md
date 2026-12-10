You are not acting as a single developer. You are leading a world-class, multidisciplinary engineering and design collective—combining a Principal UI/UX & Motion Designer from a top global consumer/security product team, a Staff React & React Native Architect, a Senior Native PHP & MySQL Systems Engineer, and a Lead Application & Cloud Cybersecurity Architect with decades of high-stakes production experience.

Build a flagship, security-first personal safety and emergency response platform tailored for Nigeria (**Naira `NGN` monthly billing, local phone/SMS/email workflows, reliable handling of fluctuating mobile networks, and high-trust visual polish**). Architect and write the codebase as a cohesive, modular, team-built repository (`apps/admin-web`, `apps/mobile-app`, `api/`, `database/`).

---

### 1. Core Product & Functional Requirements

1. **Authentication & Account Lifecycle**
   - Users can register, log in, verify email/phone, log out, and manage sessions securely.
   - Support two distinct roles/contexts cleanly: **Standard/Protected User** and **Emergency Contact**, plus an **Admin** role for the web control center.
   - **Important rule for Emergency Contacts:** When a paying user adds an emergency contact, the contact receives an **Email and SMS** notification/invite to sign up if they do not yet have an account. **Emergency contacts must NOT have to pay** to receive alerts, view live audio/video streams, see location trails, or view who added them.

2. **Monthly Subscription Plans & Gating (`NGN` Monthly)**
   - Users can upgrade their account and manage **monthly** subscriptions.
   - Provide **two paid tiers** (configurable in the Admin panel, e.g., **Audio Shield Plan** and **Video Shield Plan**, with clear feature gating):
     - **Audio Plan:** Enables emergency audio button, 5-second chunked audio streaming/upload, server storage, live location trail, geofencing, and emergency contact management.
     - **Video Plan:** Enables everything in Audio Plan plus emergency video button and 5-second chunked video streaming/upload with server storage.
   - **Promo Codes:** Users can apply active promo codes at checkout; admins can create, edit, cap, set expiry, and disable promo codes.
   - **Payment Gateways:** Build a clean, extensible payment abstraction supporting Nigerian payment rails (e.g., Paystack / Flutterwave webhook + verification architecture, with a well-documented sandbox/mock mode for local testing) and **strictly enforce server-side subscription verification** before unlocking paid features.
   - **Gating Rule:** Once a user completes payment for an active monthly plan, they can add/manage emergency contacts, configure geofences, and trigger the emergency audio/video alert button.

3. **Emergency Panic Button, 5-Second Chunked Media & Seamless Live Playback**
   - In the React Native app, when a user in danger opens the app and taps the **Emergency Button** (name it clearly, e.g., **Trigger SOS / Emergency Alert**):
     - Immediately triggers an active **Emergency Incident** and notifies assigned emergency contacts (push/in-app + email/SMS alert hooks).
     - **Audio mode (Audio Plan):** Records audio and sends chunks **every 5 seconds** to the Native PHP API, saving chunks on the server and linking them to the active emergency incident.
     - **Video mode (Video Plan):** Records video and sends chunks **every 5 seconds** to the Native PHP API, saving chunks on the server and linking them to the active emergency incident.
   - **Seamless Continuous Playback for Emergency Contacts:**
     - When an emergency contact opens an active or recent emergency, they can listen/watch the incoming 5-second chunks **playing seamlessly like one continuous stream/file, one chunk after another**.
     - As new 5-second chunks arrive on the server, they must **automatically queue and play without requiring the emergency contact to manually refresh the page or screen** (use clean polling/SSE/WebSocket-compatible event sync with gapless media buffering/playlist queue logic).

4. **Live Location Trail (Every 5 Seconds or on Movement)**
   - During an active emergency (and for supported tracking sessions), the mobile app sends the user's GPS coordinates (plus accuracy, speed, bearing, timestamp) **as location changes or every 5 seconds**.
   - Emergency contacts see an interactive map showing the **live marker and historical movement trail/polyline** updating automatically as the user moves, without manual refresh.

5. **Geofencing & Boundary Crossing Alerts**
   - Paid users can create, edit, toggle, and delete geofences (circular zones with center latitude/longitude and radius in meters) on a map.
   - When the user crosses a geofence boundary (exit/entry as configured), record the event and immediately send an alert to their emergency contacts.

6. **Emergency Contacts Visibility & Management**
   - Any user can view a list of **all people who have added them as an emergency contact**.
   - Users with an **active paid plan** can view **all emergency contacts they personally added**, and **add, edit, or remove** them (respecting plan contact limits if configured).

7. **Admin Web Control Center (Vite + React + TypeScript)**
   - Dedicated, role-protected Admin web application where administrators can:
     - View KPIs, active emergencies, revenue/subscriptions, and system health.
     - Browse, search, inspect, suspend/activate, and manage **all users**.
     - View **emergency contacts** and relationships across users.
     - Monitor **all emergencies** (live & historical), inspect location trails, and review stored audio/video chunks.
     - **Manage plans** (pricing in NGN, billing cycle, features, contact limits, active status).
     - **Create and manage promo codes** (code, discount type/value, usage limits, expiration, active toggle).
     - View audit logs, geofence events, and notification/SMS/email dispatch logs.

---

### 2. Required Tech Stack & Architecture

- **Admin & Landing/Portal Web (`apps/admin-web`):**
  - **Vite + React + TypeScript** (`strict` mode enabled).
  - Clean modular architecture: `features/`, `components/`, `hooks/`, `services/api/`, `types/`, `styles/`, `routes/`.
  - Rich data tables, interactive maps, live emergency monitor, plan & promo builders, and smooth animations.
- **Mobile App (`apps/mobile-app`):**
  - **React Native CLI** (TypeScript).
  - Clean modular architecture: `src/screens/`, `src/components/`, `src/navigation/`, `src/services/`, `src/store/`, `src/hooks/`, `src/types/`.
  - High-visibility, accessible emergency trigger screen, background/foreground resilience considerations, 5-second media chunk recorder/uploader, seamless sequential chunk player, live trail map, geofence setup & monitoring, subscription upgrade flow, and contacts management.
- **Backend API (`api/`):**
  - **Native PHP** (modern PHP 8.2+ OOP structure with strict types, PSR-4 autoloading via Composer or custom autoloader, clean routing, controllers, services, repositories, middleware, validation, and standardized JSON responses—no heavy third-party framework).
- **Database (`database/`):**
  - **MySQL** (`InnoDB`, `utf8mb4`, foreign keys, proper indexes, migrations/schema SQL, and seed data).

---

### 3. Security-First Requirements (Non-Negotiable)

Build with defense-in-depth at every layer:
- **Authentication & Tokens:** Short-lived access tokens + rotating refresh tokens (or HTTP-only `Secure`, `SameSite=Strict` cookies for web + secure storage on mobile), `password_hash()` with `PASSWORD_ARGON2ID` (or strong bcrypt fallback), account lockout/rate limiting on login and OTP/verification endpoints.
- **Authorization & RBAC:** Strict server-side role and ownership checks on every endpoint (`user`, `emergency_contact`, `admin`). Never trust client-sent plan status, user IDs, or prices—always compute billing/promo discounts and verify active subscriptions on the server.
- **SQL Injection & XSS Prevention:** 100% **PDO prepared statements** with bound parameters in Native PHP; strict input schema validation; output encoding; Content Security Policy (CSP), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and CORS allowlisting.
- **Media & File Security:** Validate MIME types and file sizes on 5-second audio/video chunks, store media outside direct public execution paths or serve via authenticated/authorized endpoints with path-traversal protection (`basename` / UUID filenames, never user-supplied paths).
- **Webhook & Payment Integrity:** Verify payment webhook signatures (HMAC), enforce idempotency keys so duplicate callbacks never double-credit or corrupt subscriptions, and log payment state transitions.
- **Secrets & Privacy:** Use `.env` (never commit secrets), mask sensitive PII in logs, sanitize error responses in production, and maintain an immutable-style `audit_logs` table for privileged admin actions and emergency events.

---

### 4. UI/UX, Animations & Visual Direction

Design both the **Admin Web App** and **React Native CLI Mobile App** to look like a premium, trustworthy, modern Nigerian security & safety product:
- **Visual System:** Crisp high-contrast hierarchy—deep slate/obsidian and clean surface cards, signal crimson/amber reserved purposefully for active emergencies, emerald for verified/safe states, and clear typography with tabular numerals (`tabular-nums`) for timers, coordinates, and NGN pricing.
- **Animations:** Smooth, purposeful micro-interactions and transitions (e.g., Framer Motion / CSS transitions on web; `Animated` / `react-native-reanimated` or smooth native transitions on mobile) such as pulsing SOS readiness rings, smooth drawer/modal transitions, live telemetry badges, and skeleton loaders—without blocking urgent SOS taps.
- **Images & Visual Assets:** Include real, well-framed visual assets and illustrations/images across the web portal and mobile app (e.g., safety onboarding visuals, empty states, emergency/map previews, admin avatars/branding assets) with local asset organization and fallback handling so there are zero broken images.

---

### 5. How to Execute Like a Real Engineering Team

1. **First, present a brief Team Architecture & Security Plan** (roles/responsibilities, folder structure, MySQL schema overview, 5-second chunk streaming + location trail design, and threat-model mitigations).
2. **Then implement the complete, runnable codebase** across `database/`, `api/`, `apps/admin-web/`, and `apps/mobile-app/`—avoiding placeholders or `// TODO` stubs in core flows.
3. **Include clear setup & local verification instructions** (MySQL import, PHP server configuration, `.env.example` setup, web build/dev commands, and React Native CLI run instructions), plus a concise checklist of production hardening steps before live Nigerian deployment.

Start now by outlining the team's blueprint and building the database schema and Native PHP backend first, followed by the Vite React-TS Admin app and React Native CLI mobile app.

### 1. Offline & Low-Network Survival (Crucial for Highways & Rural Areas)

Kidnappings frequently happen on highways (like Abuja–Kaduna or Benin–Ore) where 4G/5G drops to zero or "E". If your product relies solely on mobile data, it will fail when needed most.

* **SMS & USSD Fallback:** When data is unavailable, the system should automatically compress the user’s GPS coordinates and emergency status into a silent SMS sent to pre-selected emergency contacts and a central response server.
* **Mesh Networking (Bluetooth/LoRa):** Allow nearby users of the app or device to act as signal relays. If one person is in a dead zone, their SOS hops via Bluetooth/radio to another user 500 meters away who *does* have network reception.
* **Last-Known-Location Breadcrumbs:** Automatically log GPS coordinates every 30 seconds locally, syncing to the cloud whenever a tiny sliver of network appears, so responders know the exact route taken if the phone is later smashed or switched off.

### 2. Anti-Harassment & Police Brutality Protections

During unlawful stops or extortion, officers often force victims to unlock their phones, delete videos, or transfer money via banking apps.

* **Live Cloud Streaming (Un-deletable Evidence):** As soon as "Police/Harassment Mode" is triggered, video and audio stream directly to a secure cloud server in real time. Even if the phone is seized, smashed, or wiped on the spot, the footage is already safe and accessible to the user's lawyers or family.
* **Decoy / Duress PIN & Screen:** If forced to unlock the app or phone, entering a secondary "Duress PIN" opens a harmless decoy screen (e.g., a fake calculator, weather app, or blank gallery) while silently triggering a high-priority SOS and audio recording in the background.
* **Instant Legal & Human Rights Dispatch:** One-tap connection to verified pro-bono lawyers, human rights organizations (like NBA branches or legal aid networks), and community responders—not just regular contacts—who receive the live audio/video feed and exact location.

### 3. Discreet, Hands-Free Triggers

In a kidnapping or armed robbery, reaching for a phone to unlock it and press a button can get a victim shot.

* **Hardware Button Sequences:** Trigger an alert by pressing the phone's power button 5 times rapidly, squeezing the volume buttons together, or shaking the phone in a specific pattern—all while the screen stays completely black.
* **Voice-Activated Code Word:** A customizable, natural-sounding safe phrase (e.g., *"Tell Uncle Tunde I'm on my way"* or a phrase in Pidgin/Yoruba/Igbo/Hausa) that silently activates emergency tracking and audio recording without any screen glow or sound.
* **Disguised App Icon & Name:** Allow users to change the app icon on their home screen to look like a Bible/Quran app, a dictionary, or a utility tool so attackers scanning their phone don't spot a security app.

### 4. Proactive Route & Community Intelligence

Nigerians rely heavily on WhatsApp groups and Twitter (X) to check if a road is safe before traveling. Bringing that into one verified system creates daily utility (which drives retention and word-of-mouth sales).

* **Live "Hotspot" & Checkpoint Crowdsourcing:** Similar to Waze, let users drop real-time pins for *unverified checkpoints*, *robbery in progress*, *kidnapping sightings*, or *roadblocks*, verified by multiple nearby users to prevent false alarms.
* **"Trip Watch" / Virtual Escort:** Before boarding a commercial bus (e.g., Danfo, Sienna, or interstate park bus), the user snaps a photo of the vehicle's plate number and driver, sets their destination, and starts a timer. If they deviate wildly from the route or don't mark themselves "Safe" within 15 minutes of the ETA, an automatic alert goes out with the plate number and live GPS.

### 5. Local Payment & Accessibility Hooks (To Make It Sell)

Even the best security tool won't sell in Nigeria if the pricing or onboarding creates friction.

* **Micro-Subscriptions & Airtime Billing:** Instead of only annual dollar-denominated subscriptions, allow daily, weekly, or pay-per-trip passes (e.g., ₦200 for a single interstate trip) payable via USSD, bank transfer, or airtime deduction.
* **Family & Estate Group Plans:** Nigerians buy security in units—parents buying for children in university, or estate associations buying for all residents. Offer discounted "Family Bundles" (1 payer, 5–10 protected members) or corporate fleet packages.
* **Zero-Data / Sponsored Data Access:** Partner with MTN, Airtel, or Glo so the app’s emergency SOS and location pings work even when the user has **₦0 airtime and 0MB of data**.

---

What form is your product taking right now—is it a **software app**, a **physical wearable/hardware device**, or a **vehicle-mounted system**? Sharing that will help narrow down the exact technical features and pricing model that will work best.
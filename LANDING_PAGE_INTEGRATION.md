# Landing page integration

This page was built on the `Landing-page` branch. It is ready to move into `full_stack` as an addition. Do not replace the existing application files with this branch.

## 1. Files to transfer

Copy these into `frontend/src/` on `full_stack`:

- `pages/LandingPage.tsx`
- `components/landing/destinations.ts`
- `components/landing/LandingHeader.tsx`
- `components/landing/HeroSection.tsx`
- `components/landing/HowItWorks.tsx`
- `components/landing/FeaturesSection.tsx`
- `components/landing/ProblemSection.tsx`
- `components/landing/LandingFooter.tsx`
- `styles/landing.css`

`landing.css` is imported by `LandingPage.tsx`. Every rule is under `.landing-page` or a class that only exists inside that page.

## 2. Files that should not be transferred

Do not copy these from `Landing-page` over `full_stack`:

- `frontend/src/App.tsx`
- `frontend/package.json` and `frontend/package-lock.json`
- `frontend/src/styles/global.css`, `app.css`, and `auth.css`
- `frontend/src/main.tsx`
- Authentication pages, `state/auth.tsx`, and `api/auth.ts`
- Search pages, room results, room details, favorites, and `state/studentWorkflow.tsx`
- Anything under `backend/` or `web-scraper/`

`.gitignore` on this branch has one extra line, `!/LANDING_PAGE_INTEGRATION.md`, so this document is not ignored by the root `/*.md` rule. That exception is optional on `full_stack`.

## 3. Import the page

In the `full_stack` `frontend/src/App.tsx`, add:

```tsx
import LandingPage from './pages/LandingPage'
```

Leave the existing page imports in place.

## 4. Show the landing page at `/`

`full_stack` currently sends `/` to login:

```tsx
<Route path="/" element={<Navigate to="/login" replace />} />
```

Replace only that route:

```tsx
<Route path="/" element={<LandingPage />} />
```

Keep every other route, including `/login`, `/signup`, `/verify-email`, `/spaces`, room details, and `/favorites`.

## 5. Connect Log In and Get Started

Destinations live in `frontend/src/components/landing/destinations.ts`:

- Log In uses `login` (`/login`)
- **Get Started** uses `signUp` (`/signup`)
- **Find Your Space** uses `login` (`/login`) when nobody is signed in, and `search` (`/spaces`) when `useAuth()` already has a user

Those paths already match `full_stack`. No router rewrite is required if the routes stay the same.

## 6. Preserve authenticated search

The landing page reads the existing `useAuth()` user for the Find Your Space link. It does not call `/api` itself or render the search form. After login, the existing app still sends students to `/spaces`. Saved rooms, room details, and availability stay on their current pages.

## 7. Avoid CSS conflicts

Do not merge `landing.css` into `global.css`, `app.css`, or `auth.css`. The landing styles set color, type, and link appearance only inside `.landing-page`. Login, search, and room screens do not use that wrapper, so they keep their current styles.

## 8. Test after integration

1. Open `/` and confirm the landing page, not the login redirect.
2. Use **How It Works** and **Features** and confirm they scroll on the same page.
3. Use **Log In** and **Find Your Space** and confirm `/login`.
4. Use **Get Started** and confirm `/signup`.
5. Sign in and confirm `/spaces` still searches and room details still open.
6. Resize to 1440px, 768px, and 375px.
7. In the browser network panel, confirm the landing page does not request `/api/availability`.

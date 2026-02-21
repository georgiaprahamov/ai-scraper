# Project Roadmap & TODOs

## 🛠️ Technical Debt & Infrastructure
- [ ] **Docker**: Create a `Dockerfile` and `docker-compose.yml` for easy deployment.
- [ ] **GitHub Actions**: Add CI/CD pipeline for automated testing and linting.
- [ ] **Tests**: Add unit tests for API endpoints (Jest/Supertest) and E2E tests for scraping flows.

## 🚀 New Features (Backend)
- [ ] **Password Recovery**: Add email functionality (Nodemailer) for "Forgot Password" flow.
- [ ] **Admin Panel**: Create a dashboard for managing users and viewing global system stats.
- [ ] **Scheduled Scraping**: Allow users to subscribe to a URL and receive daily summaries automatically (Cron jobs).
- [ ] **Data Export**: Allow users to download their entire history as CSV or PDF (server-side generation).


## 🎨 Frontend & UX Improvements
- [ ] **Search & Filtering**: Add a search bar to filter history by keywords, date, or domain.
- [ ] **Pagination**: Implement pagination for history list (currently limits to 50 items).
- [ ] **PWA Support**: Make the app installable on mobile devices (manifest.json, service worker).
- [ ] **Social Sharing**: Add buttons to share the AI summary directly to Twitter/Facebook/LinkedIn.
- [ ] **Infinite Scroll**: Replace "Load More" with infinite scrolling for history.


## 🔒 Security & Privacy
- [x] **Rate Limiting**: Prevent abuse by limiting scraping requests per user per minute.
- [x] **Delete Account**: Allow users to permanently delete their account and all associated data (GDPR compliance).

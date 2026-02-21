# 🔍 NewsLens — AI-Powered News Article Summarizer

**NewsLens** is a full-stack web application that scrapes news articles from any URL, extracts the core content and relevant images, generates concise AI-powered summaries in Bulgarian using the Groq LLaMA 3.3 70B model, and evaluates summary quality through a built-in metrics engine.

---

## ✨ Features

### 🧠 AI Summarization
- Powered by **Groq's LLaMA 3.3 70B Versatile** model via the OpenAI-compatible API
- Generates concise, 3–4 sentence summaries in **Bulgarian**
- Processes full article text extracted via headless browser scraping

### 🌐 Intelligent Web Scraping
- Uses **Puppeteer** with a headless Chromium browser for JavaScript-rendered pages
- Multi-strategy content extraction with cascading CSS selectors (tries `article`, `[itemprop="articleBody"]`, `main`, etc.)
- Automatic fallback to broader selectors if specific ones fail
- Realistic `User-Agent` spoofing to bypass basic bot detection

### 🖼️ Image Extraction
- Extracts the **Open Graph** (`og:image`) meta image as the primary article image
- Collects additional images from the article body using context-aware selectors
- Filters out icons, tracking pixels, avatars, social media buttons, and ads by size and URL pattern
- Deduplication to prevent the same image from appearing twice

### 📊 Quality Metrics Dashboard
- **Compression Ratio** — Measures how concise the summary is vs. the original (ideal: 85–95% reduction)
- **Content Coverage** — Keyword overlap between source text and summary
- **Information Density** — Unique keywords per sentence in the summary (ideal: 5–12)
- **Readability** — Based on average sentence length (ideal: 15–25 words/sentence)
- **Overall Accuracy** — Weighted composite score (20% compression, 35% coverage, 25% density, 20% readability)
- Animated circular gauge and progress bars with color-coded indicators (🟢 ≥80%, 🔵 ≥60%, 🟠 <60%)

### 📁 Persistent History
- All scraped articles are saved to `news_data.json` on disk
- History is displayed in the UI with clickable cards to revisit past analyses
- Newest articles appear first

### 🎨 Modern UI
- Glassmorphism design with backdrop blur effects
- Animated ambient background blobs for visual depth
- Smooth micro-animations and hover transitions
- Fully responsive layout for mobile and desktop
- Dark theme with curated color palette
- Inter font family from Google Fonts
- Image lightbox with keyboard (Escape) and click-to-close support

---

## 📁 Project Structure

```
project/
├── server.js              # Express backend — API routes, scraping, AI, metrics
├── package.json           # Node.js dependencies
├── .env                   # Environment variables (Groq API key)
├── .gitignore             # Git exclusions
├── news_data.json         # Persistent article history (auto-generated)
└── public/                # Static frontend assets
    ├── index.html         # Main HTML page
    ├── app.js             # Frontend JavaScript — UI logic, rendering, animations
    └── style.css          # Complete CSS — design system, components, responsive
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** v18 or higher
- **npm** (comes with Node.js)
- A **Groq API key** — get one for free at [console.groq.com](https://console.groq.com)
- **Google Chrome** or Chromium (required by Puppeteer for headless scraping)

### 1. Clone the Repository

```bash
git clone <repository-url>
cd project
```

### 2. Install Dependencies

```bash
npm install
```

This installs the following packages:

| Package | Purpose |
|---------|---------|
| `express` | Web server and REST API framework |
| `puppeteer` | Headless Chrome browser for web scraping |
| `openai` | OpenAI-compatible SDK (used with Groq endpoint) |
| `dotenv` | Loads environment variables from `.env` |
| `cheerio` | HTML parsing utility (available for future use) |
| `axios` | HTTP client (available for future use) |
| `@google/generative-ai` | Google AI SDK (available for future use) |

### 3. Configure Environment Variables

Create a `.env` file in the project root:

```env
GROQ_API_KEY=your_groq_api_key_here
```

> ⚠️ **Important:** Never commit your `.env` file. It's already listed in `.gitignore`.

### 4. Start the Server

```bash
node server.js
```

You should see:

```
🌐 News Scraper Web UI is running at: http://localhost:3000
```

### 5. Open in Browser

Navigate to **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 🔌 API Reference

### `POST /api/scrape`

Scrapes an article from the given URL, generates an AI summary, computes quality metrics, and saves the result to history.

**Request Body:**
```json
{
  "url": "https://example.com/news-article"
}
```

**Success Response** (`200 OK`):
```json
{
  "success": true,
  "data": {
    "title": "Article Title",
    "content": "Full extracted article text...",
    "summary": "AI-generated summary in Bulgarian...",
    "images": [
      { "src": "https://example.com/image.jpg", "alt": "Image description" }
    ],
    "metrics": {
      "compressionRatio": 92,
      "contentCoverage": 85,
      "informationDensity": 78,
      "readability": 88,
      "accuracy": 85,
      "meta": {
        "originalWords": 1250,
        "summaryWords": 45,
        "sentenceCount": 3,
        "keywordsFound": 12,
        "totalSummaryKeywords": 15
      }
    },
    "url": "https://example.com/news-article",
    "scrapedAt": "2026-02-11T09:30:00.000Z"
  }
}
```

**Error Response** (`400` / `500`):
```json
{
  "error": "Error description message"
}
```

---

### `GET /api/history`

Returns all previously scraped articles, sorted newest first.

**Response** (`200 OK`):
```json
[
  {
    "title": "Article Title",
    "content": "...",
    "summary": "...",
    "images": [],
    "metrics": { ... },
    "url": "https://...",
    "scrapedAt": "2026-02-11T09:30:00.000Z"
  }
]
```

Returns an empty array `[]` if no history exists.

---

## 📊 Metrics Engine — How It Works

The quality evaluation system compares the AI-generated summary against the original article text using four heuristic-based metrics:

| Metric | Weight | What It Measures | Ideal Range |
|--------|--------|------------------|-------------|
| **Compression Ratio** | 20% | How much shorter the summary is vs. original | 85–95% reduction |
| **Content Coverage** | 35% | % of summary keywords found in the original | Higher is better |
| **Information Density** | 25% | Unique keywords per sentence in summary | 5–12 per sentence |
| **Readability** | 20% | Average words per sentence | 15–25 words |

The **Overall Accuracy** is a weighted average of all four metrics, capped at 100%.

### Keyword Extraction

The engine strips common **stop words** in both English and Bulgarian before computing keyword overlap. Tokens shorter than 3 characters are also excluded. This ensures that only meaningful content words contribute to the coverage score.

---

## ⚙️ Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `GROQ_API_KEY` | `.env` | — | Your Groq API key (required) |
| `PORT` | `server.js:15` | `3000` | HTTP server port |
| AI Model | `server.js:38` | `llama-3.3-70b-versatile` | Groq model identifier |
| Scrape timeout | `server.js:72` | `60000` ms | Max wait for page load |
| Data file | `server.js:28` | `news_data.json` | Path to history storage |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Node.js, Express 5 |
| **Scraping** | Puppeteer (headless Chromium) |
| **AI** | Groq Cloud API (LLaMA 3.3 70B) via OpenAI SDK |
| **Frontend** | Vanilla HTML, CSS, JavaScript |
| **Typography** | Inter (Google Fonts) |
| **Data Storage** | JSON file on disk |
| **Environment** | dotenv |

---

## 🧑‍💻 Development

### Running in Development

```bash
node server.js
```

The server serves static files from `public/` and exposes the API. Changes to frontend files (`public/`) take effect on page refresh. Changes to `server.js` require a server restart.

### Adding a New Metric

1. Add the computation logic inside `computeMetrics()` in `server.js`
2. Include the new metric in the returned object and update the `accuracy` weighted average
3. Add a corresponding `<div class="metric-item">` block in `index.html`
4. Register the new bar in `renderMetrics()` inside `app.js` with an `animateBar()` call
5. No CSS changes needed — the existing `.metric-item` styles apply automatically

### Changing the AI Language

The summary language is controlled by the system prompt in `summarizeWithAI()` (`server.js:40`). To change it, modify the system message:

```js
{ role: "system", content: "You are a news expert. Write summaries in English only." }
```

---

## 📝 License

This project is provided as-is for educational and personal use.

---

## 🤝 Acknowledgements

- [Groq](https://groq.com/) — Ultra-fast AI inference for LLaMA models
- [Puppeteer](https://pptr.dev/) — Headless Chrome automation by Google
- [Express](https://expressjs.com/) — Minimalist Node.js web framework
- [Inter Typeface](https://rsms.me/inter/) — Beautiful open-source font family

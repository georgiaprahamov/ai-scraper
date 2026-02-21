/**
 * @file Express Web Server for News Scraper & AI Summarizer
 * @description Serves a modern web interface and provides REST API endpoints
 *              for scraping news articles and generating AI-powered summaries.
 */

const express = require('express');
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const OpenAI = require('openai');
require('dotenv').config();
const multer = require('multer');

const winston = require('winston');
require('winston-daily-rotate-file');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const rateLimit = require('express-rate-limit');

// --- Multer Configuration for Avatar Uploads ---
const avatarStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, 'public/uploads')),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        cb(null, `avatar_${req.session.userId}_${Date.now()}${ext}`);
    }
});
const avatarUpload = multer({
    storage: avatarStorage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const allowed = /jpeg|jpg|png|gif|webp/;
        const ok = allowed.test(path.extname(file.originalname).toLowerCase()) && allowed.test(file.mimetype.split('/')[1]);
        cb(null, ok);
    }
});

// --- Custom Discord Logger Transport ---
const axios = require('axios');

class DiscordTransport extends winston.Transport {
    constructor(opts) {
        super(opts);
        this.webhookUrl = opts.webhookUrl;
    }

    async log(info, callback) {
        if (!this.webhookUrl || this.webhookUrl.includes('your_discord_webhook_url_here')) {
            return callback();
        }

        setImmediate(() => this.emit('logged', info));

        try {
            const level = info.level.toUpperCase();
            const message = info.message;
            const timestamp = info.timestamp || new Date().toISOString();

            // Choose color based on log level
            let color = 0x3498db; // Blue for info
            if (level === 'ERROR') color = 0xe74c3c; // Red
            if (level === 'WARN') color = 0xf1c40f; // Yellow

            const payload = {
                embeds: [{
                    title: `[${level}] News Scraper Log`,
                    description: message,
                    color: color,
                    timestamp: timestamp,
                    footer: { text: "News Scraper Service" }
                }]
            };

            await axios.post(this.webhookUrl, payload);
        } catch (err) {
            console.error('Failed to send log to Discord:', err.message);
            if (err.response) {
                console.error('Discord response data:', JSON.stringify(err.response.data));
            }
        }

        callback();
    }
}

// --- Logger Configuration ---
const logger = winston.createLogger({
    level: 'info',
    format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
    ),
    defaultMeta: { service: 'news-scraper-ui' },
    transports: [
        // Error logs rotation - kept for 7 days
        new winston.transports.DailyRotateFile({
            filename: 'logs/error-%DATE%.log',
            datePattern: 'YYYY-MM-DD',
            zippedArchive: true,
            maxSize: '20m',
            maxFiles: '7d',
            level: 'error'
        }),
        // Combined logs rotation - kept for 7 days
        new winston.transports.DailyRotateFile({
            filename: 'logs/combined-%DATE%.log',
            datePattern: 'YYYY-MM-DD',
            zippedArchive: true,
            maxSize: '20m',
            maxFiles: '7d'
        }),
        // Discord Transport
        new DiscordTransport({
            webhookUrl: process.env.DISCORD_WEBHOOK_URL,
            level: 'info'
        })
    ],
});

if (process.env.NODE_ENV !== 'production') {
    logger.add(new winston.transports.Console({
        format: winston.format.combine(
            winston.format.colorize(),
            winston.format.simple()
        )
    }));
}

const app = express();
const PORT = process.env.PORT || 3000;

// --- Middleware ---
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
    secret: process.env.SESSION_SECRET || 'news-scraper-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 24 * 60 * 60 * 1000 } // 24 hours
}));

// --- Rate Limiting ---
const scrapeLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 10, // Limit each IP to 10 requests per windowMs
    message: { error: 'Твърде много заявки. Моля, опитайте отново след минута.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// --- Database Initialization ---
const db = new Database('database.sqlite');
db.pragma('journal_mode = WAL');

// Create tables
db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        profile_picture TEXT DEFAULT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        url TEXT NOT NULL,
        title TEXT,
        summary TEXT,
        sentiment TEXT,
        content TEXT,
        keywords TEXT,
        images TEXT,
        scraped_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS preferences (
        user_id INTEGER PRIMARY KEY,
        theme TEXT DEFAULT 'light',
        language TEXT DEFAULT 'bg',
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
`);

// Migrations in case tables already exist without new columns
try {
    db.exec(`ALTER TABLE users ADD COLUMN profile_picture TEXT DEFAULT NULL`);
} catch (e) { /* Column exists */ }

try {
    db.exec(`ALTER TABLE history ADD COLUMN sentiment TEXT DEFAULT NULL`);
} catch (e) { /* Column exists */ }

// --- Groq API Configuration ---
const openai = new OpenAI({
    baseURL: 'https://api.groq.com/openai/v1',
    apiKey: process.env.GROQ_API_KEY
});

// Path to the persistent JSON data file
const DATA_FILE = path.join(__dirname, 'news_data.json');

/**
 * Generates an AI summary with sentiment analysis and custom style.
 * @param {string} text - The article text.
 * @param {string} style - The summary style (standard, simple, bullet, academic, detailed).
 * @returns {Promise<object>} JSON object { summary, sentiment: 'positive'|'neutral'|'negative', score: 0-100 }
 */
async function summarizeWithAI(text, style = 'standard') {
    const stylePrompts = {
        standard: "Balanced and professional summary (3-4 sentences).",
        simple: "Explain like I'm 5 (ELI5). Very simple language, short sentences.",
        detailed: "Comprehensive summary covering all main points (5-6 sentences)."
    };
    const targetStyle = stylePrompts[style] || stylePrompts.standard;

    // We explicitly ask for JSON mode
    const systemPrompt = `You are a Senior Risk Analyst. Your Output MUST be valid JSON.
    
    OUTPUT FORMAT:
    {
        "summary": "Summary text in the SAME language as the input article...",
        "sentiment": "positive" | "neutral" | "negative",
        "sentiment_score": 75
    }

    RULES:
    1. Language: MUST MATCH input article language.
    2. Style: ${targetStyle}
    3. Sentiment: Analyze the IMPACT of the event.
       - Death, Crime, Accident, loss, defeat -> NEGATIVE (Score < 45)
       - Success, win, cure, profit, breakthrough -> POSITIVE (Score > 65)
       - Announcements, neutral reports, weather -> NEUTRAL (Score 45-65)
    4. Do NOT verify facts, just summarize.`;

    const userPrompt = `Analyze this text:\n\n${text.substring(0, 15000)}`;

    try {
        const response = await openai.chat.completions.create({
            model: process.env.AI_MODEL || "llama-3.3-70b-versatile",
            max_tokens: 1000,
            temperature: 0.2, // Lower temperature for more consistent JSON
            response_format: { type: "json_object" },
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt },
            ]
        });

        let content = response.choices[0].message.content;

        // Cleanup Markdown if present (sometimes models add it despite json_object mode)
        content = content.replace(/```json/g, '').replace(/```/g, '').trim();

        return JSON.parse(content);

    } catch (error) {
        logger.error(`Groq AI Error: ${error.message}`);

        // Only return fallback if it's a JSON parse error or API error
        return {
            summary: "Възникна грешка при анализ на текста. Моля опитайте отново.",
            sentiment: "neutral",
            sentiment_score: 50,
            error: error.message
        };
    }
}

/**
 * Scrapes a news article from the given URL using Puppeteer.
 * @param {string} url - The URL to scrape.
 * @returns {Promise<object>} An object containing { title, content }.
 */
async function scrapeArticle(url) {
    let browser;
    try {
        browser = await puppeteer.launch({
            headless: "new",
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-blink-features=AutomationControlled']
        });

        const page = await browser.newPage();

        // 1. Resource Blocking (Speed up & Privacy)
        await page.setRequestInterception(true);
        page.on('request', (req) => {
            const resourceType = req.resourceType();
            if (['font', 'media', 'texttrack', 'object', 'beacon', 'csp_report', 'imageset'].includes(resourceType)) {
                req.abort();
            } else {
                req.continue();
            }
        });

        // Set a realistic User-Agent to avoid bot detection
        await page.setUserAgent(
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
            'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 ' +
            'NewsLensBot/1.0 (gogo46219@gmail.com)'
        );

        // 2. Navigation with robust timeout
        try {
            // We use domcontentloaded for speed, relying on dynamic wait later if needed
            await page.goto(url, {
                waitUntil: 'domcontentloaded',
                timeout: parseInt(process.env.PUPPETEER_TIMEOUT) || 30000
            });
        } catch (e) {
            logger.warn('⚠️ Navigation timeout/partial load:', e.message);
        }

        // 3. Wait for content to settle (simulating cookie interaction time)
        await new Promise(r => setTimeout(r, parseInt(process.env.PUPPETEER_WAIT_MS) || 2000));

        const data = await page.evaluate(() => {
            const title = document.querySelector('title')?.innerText || 'Untitled';

            // --- Paywall Detection ---
            const paywallIndicators = [
                // CSS Classes/IDs
                '.paywall', '.premium-content', '.subscription-modal', '.reg-wall',
                '.gateway-content', '.hard-paywall', '#paywall', '#premium-msg',
                '.article-exclusive', '.exclusive-content', '.subscription-gate',
                '.p-paywall', '.article-paywall', '.piano-paywall',
                // Bulgarian specific (e.g., Dnevnik, Capital, etc.)
                '.subscription-form', '.paywall-content', '.article-subscription',
                '.js-paywall-content', '.cap-paywall'
            ];

            const paywallKeywords = [
                'Абонирайте се', 'Само за абонати', 'Subscription required',
                'Register to read', 'Premium article', 'Exclusive for members',
                'Пълният достъп е за абонати', 'Статията е достъпна само за абонати'
            ];

            let isPaywalled = false;

            // Check selectors
            for (const selector of paywallIndicators) {
                if (document.querySelector(selector)) {
                    isPaywalled = true;
                    break;
                }
            }

            // Check body text for keywords if not already detected
            if (!isPaywalled) {
                const bodyText = document.body.innerText;
                for (const kw of paywallKeywords) {
                    if (bodyText.includes(kw)) {
                        isPaywalled = true;
                        break;
                    }
                }
            }

            if (isPaywalled) {
                return { title, isPaywalled: true };
            }

            // --- Extract article text ---
            // Strategy: try specific selectors first, then broader fallbacks
            const articleContainerSelectors = [
                'article', '.article-text', '.article-body', '.article-content',
                '.story-body', '.post-content', '.entry-content', '.content-body',
                '.field-item', '.text-content', '.news-content', '.single-content',
                '.td-post-content', '.jeg_inner_content', '.c-article-body',
                '[itemprop="articleBody"]', '[role="main"]', 'main'
            ];

            let content = '';

            // Try each container selector
            for (const selector of articleContainerSelectors) {
                const container = document.querySelector(selector);
                if (!container) continue;

                const paragraphs = Array.from(container.querySelectorAll('p, h2, h3, blockquote'))
                    .map(el => el.innerText.trim())
                    .filter(t => t.length > 20);

                if (paragraphs.length >= 2) {
                    content = paragraphs.join('\n\n');
                    break;
                }
            }

            // Fallback: grab all body paragraphs if nothing specific was found
            if (content.length < 100) {
                const allParagraphs = Array.from(document.querySelectorAll('body p'))
                    .map(p => p.innerText.trim())
                    .filter(t => t.length > 30);
                if (allParagraphs.length > 0) {
                    content = allParagraphs.join('\n\n');
                }
            }

            // Last resort: use the longest text block on the page
            if (content.length < 100) {
                const allText = Array.from(document.querySelectorAll('div, section'))
                    .map(el => ({ el, text: el.innerText.trim() }))
                    .filter(({ text }) => text.length > 200)
                    .sort((a, b) => b.text.length - a.text.length);
                if (allText.length > 0) {
                    content = allText[0].text.substring(0, 10000);
                }
            }

            // --- Extract article images ---
            const images = [];
            // We use a Set to store "fingerprints" of images we've seen.
            // A fingerprint can be the full URL, or the filename without dimensions.
            const seenFingerprints = new Set();

            /**
             * Generates a list of fingerprints for an image URL.
             * If any of these fingerprints have been seen, the image is a duplicate.
             */
            const getFingerprints = (url) => {
                const fingerprints = [];
                try {
                    const u = new URL(url, document.baseURI);

                    // 1. Strict URL (origin + path, no query params)
                    fingerprints.push((u.origin + u.pathname).toLowerCase());

                    // 2. Filename-based deduplication (Aggressive)
                    // Extracts 'my-image' from '.../my-image-800x600.jpg'
                    const pathname = u.pathname;
                    const filename = pathname.substring(pathname.lastIndexOf('/') + 1);

                    // Remove file extension
                    let nameBase = filename.replace(/\.[^/.]+$/, "");

                    if (nameBase.length > 3) {
                        // Remove common dimension patterns (e.g., -800x600, _1024x768, -300xAUTO)
                        nameBase = nameBase.replace(/[-_]\d{2,5}[xX]\d{2,5}.*$/, '');

                        // Remove common size suffixes
                        nameBase = nameBase.replace(/[-_](thumb|small|medium|large|cover|header)$/i, '');

                        // Add the cleaned filename as a fingerprint
                        fingerprints.push(nameBase.toLowerCase());
                    }
                } catch (e) {
                    fingerprints.push(url.toLowerCase());
                }
                return fingerprints;
            };

            const isDuplicate = (url) => {
                if (!url) return true;
                const fps = getFingerprints(url);
                for (const fp of fps) {
                    if (seenFingerprints.has(fp)) return true;
                }
                return false;
            };

            const markAsSeen = (url) => {
                if (!url) return;
                const fps = getFingerprints(url);
                fps.forEach(fp => seenFingerprints.add(fp));
            };

            // 1. Get Main Image (OG Image)
            // We trust this one the most.
            const ogImage = document.querySelector('meta[property="og:image"]')?.content ||
                document.querySelector('meta[name="twitter:image"]')?.content;

            if (ogImage && !ogImage.startsWith('data:')) {
                const absoluteOgUrl = new URL(ogImage, document.baseURI).href;
                markAsSeen(absoluteOgUrl);
                images.push({ src: absoluteOgUrl, alt: title, isMain: true });
            }

            // 2. Get Article Body Images
            const articleBodySelectors = [
                'article img', '.article-content img', '.entry-content img', '.post-content img',
                '.mw-body-content img', '[itemprop="articleBody"] img', 'main img', 'figure img'
            ];

            const bodyImgs = document.querySelectorAll(articleBodySelectors.join(', '));

            bodyImgs.forEach(img => {
                const src = img.src || img.dataset.src;
                // Пропускаме, ако няма сорс или е base64 формат
                if (!src || src.startsWith('data:')) return;

                // Проверка на размера: пропускаме малки изображения (под 350px)
                const width = img.naturalWidth || parseFloat(img.getAttribute('width')) || 0;
                if (width > 0 && width < 350) return;

                // Взимаме alt текста и го изчистваме за сравнение
                const altText = img.alt ? img.alt.trim().toLowerCase() : '';

                try {
                    const absoluteUrl = new URL(src, document.baseURI).href;

                    // 1. Проверяваме дали URL-ът или отпечатъкът му вече съществуват
                    const urlIsDuplicate = isDuplicate(absoluteUrl);

                    // 2. Проверяваме дали alt текстът вече е бил срещан (ако не е празен)
                    const altIsDuplicate = altText && seenFingerprints.has(altText);

                    if (!urlIsDuplicate && !altIsDuplicate) {
                        // Маркираме URL отпечатъка като видян
                        markAsSeen(absoluteUrl);

                        // Добавяме и alt текста към списъка с видяни обекти
                        if (altText) {
                            seenFingerprints.add(altText);
                        }

                        images.push({
                            src: absoluteUrl,
                            alt: img.alt || title // Използваме заглавието на статията като резервен вариант
                        });
                    }
                } catch (e) {
                    // Игнорираме невалидни URL адреси
                }
            });

            // Return up to 3 unique images
            return { title, content, images: images.slice(0, 3) };
        });

        await browser.close();
        return data;
    } catch (error) {
        if (browser) await browser.close();
        throw error;
    }
}

// =====================
//   METRICS ENGINE
// =====================

/**
 * Extracts meaningful keywords from text (removes stop words and short tokens).
 * @param {string} text - The input text.
 * @returns {Set<string>} A set of unique lowercase keywords.
 */
function extractKeywords(text) {
    const stopWords = new Set([
        // English
        'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
        'of', 'with', 'by', 'from', 'is', 'was', 'are', 'were', 'be', 'been',
        'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
        'could', 'should', 'may', 'might', 'shall', 'can', 'that', 'which',
        'who', 'whom', 'this', 'these', 'those', 'it', 'its', 'he', 'she',
        'they', 'them', 'his', 'her', 'their', 'my', 'your', 'our', 'not',
        'no', 'nor', 'as', 'if', 'then', 'than', 'so', 'up', 'out', 'about',
        'into', 'over', 'after', 'before', 'between', 'under', 'again',
        'there', 'here', 'when', 'where', 'how', 'all', 'each', 'every',
        // Bulgarian
        'и', 'в', 'на', 'за', 'че', 'се', 'да', 'е', 'не', 'от', 'по', 'с',
        'ще', 'той', 'тя', 'то', 'те', 'това', 'този', 'тези', 'тези', 'са',
        'си', 'му', 'им', 'ме', 'ми', 'ни', 'ви', 'го', 'я', 'ги', 'как', 'какво',
        'кой', 'коя', 'кое', 'кои', 'като', 'до', 'при', 'над', 'под', 'пред',
        'зад', 'през', 'след', 'към', 'срещу', 'между', 'или', 'а', 'но', 'ала',
        'обаче', 'ама', 'въпреки', 'ако', 'защото', 'тъй', 'всички', 'всеки',
        'цял', 'много', 'малко', 'няколко', 'със', 'във', 'още', 'вече', 'беше',
        'стана', 'може', 'само', 'дори', 'нито', 'нищо', 'нещо', 'някой', 'някоя',
        'някое', 'някои', 'както', 'така', 'където', 'когато', 'заради', 'поради',
        'отново', 'повече', 'най', 'по', 'един', 'една', 'едно', 'едни'
    ]);

    const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    return new Set(words.filter(w => w.length > 2 && !stopWords.has(w)));
}

/**
 * Computes evaluation metrics comparing the summary against the original content.
 * @param {string} content - The original article text.
 * @param {string} summary - The AI-generated summary.
 * @returns {object} An object with individual metrics and an overall accuracy score.
 */
function computeMetrics(content, summary) {
    if (!content || !summary) {
        return { compressionRatio: 0, contentCoverage: 0, informationDensity: 0, readability: 0, accuracy: 0 };
    }

    // --- 1. Compression Ratio (how concise is the summary) ---
    const contentWords = content.split(/\s+/).length;
    const summaryWords = summary.split(/\s+/).length;
    const rawRatio = 1 - (summaryWords / contentWords);
    // Ideal compression: 85-95% reduction. Score peaks at ~90%.
    const compressionRatio = Math.min(100, Math.max(0, Math.round(
        rawRatio >= 0.80 && rawRatio <= 0.97 ? 80 + (20 * (1 - Math.abs(rawRatio - 0.90) / 0.10))
            : rawRatio >= 0.60 ? 60 + (20 * ((rawRatio - 0.60) / 0.20))
                : rawRatio * 100
    )));

    // --- 2. Content Coverage (keyword overlap between source and summary) ---
    const contentKeywords = extractKeywords(content);
    const summaryKeywords = extractKeywords(summary);
    let overlapCount = 0;
    for (const keyword of summaryKeywords) {
        if (contentKeywords.has(keyword)) overlapCount++;
    }
    const contentCoverage = summaryKeywords.size > 0
        ? Math.min(100, Math.round((overlapCount / summaryKeywords.size) * 100))
        : 0;

    // --- 3. Information Density (unique keywords per sentence in summary) ---
    const summarySentences = summary.split(/[.!?。]+/).filter(s => s.trim().length > 5);
    const keywordsPerSentence = summarySentences.length > 0
        ? summaryKeywords.size / summarySentences.length
        : 0;
    // Ideal: 5-12 unique keywords per sentence
    const informationDensity = Math.min(100, Math.round(
        keywordsPerSentence >= 5 && keywordsPerSentence <= 12 ? 85 + (15 * (keywordsPerSentence - 5) / 7)
            : keywordsPerSentence > 12 ? 80
                : (keywordsPerSentence / 5) * 85
    ));

    // --- 4. Readability (based on average sentence length) ---
    const avgWordsPerSentence = summarySentences.length > 0
        ? summaryWords / summarySentences.length
        : summaryWords;
    // Ideal: 15-25 words per sentence
    const readability = Math.min(100, Math.round(
        avgWordsPerSentence >= 12 && avgWordsPerSentence <= 28 ? 85 + (15 * (1 - Math.abs(avgWordsPerSentence - 20) / 8))
            : avgWordsPerSentence < 12 ? 60 + (25 * (avgWordsPerSentence / 12))
                : Math.max(40, 85 - ((avgWordsPerSentence - 28) * 2))
    ));

    // --- 5. Overall Accuracy (weighted average) ---
    const accuracy = Math.min(100, Math.round(
        compressionRatio * 0.20 +
        contentCoverage * 0.35 +
        informationDensity * 0.25 +
        readability * 0.20
    ));

    return {
        compressionRatio,
        contentCoverage,
        informationDensity,
        readability,
        accuracy,
        meta: {
            originalWords: contentWords,
            summaryWords,
            sentenceCount: summarySentences.length,
            keywordsFound: overlapCount,
            totalSummaryKeywords: summaryKeywords.size
        }
    };
}

// --- Middleware helpers ---
function requireAuth(req, res, next) {
    if (req.session.userId) {
        next();
    } else {
        res.status(401).json({ error: 'Изисква се вход в системата.' });
    }
}

// =====================
//      AUTH ROUTES
// =====================

/**
 * POST /api/auth/register
 * Create a new user account.
 */
app.post('/api/auth/register', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Потребителско име и парола са задължителни.' });
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const stmt = db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)');
        const result = stmt.run(username, hashedPassword);

        req.session.userId = result.lastInsertRowid;
        req.session.username = username;

        res.status(201).json({ message: 'Регистрацията е успешна.', username });
    } catch (err) {
        if (err.message.includes('UNIQUE')) {
            return res.status(400).json({ error: 'Това потребителско име вече е заето.' });
        }
        logger.error('Registration error:', err.message);
        res.status(500).json({ error: 'Възникна грешка при регистрацията.' });
    }
});

/**
 * POST /api/auth/login
 * Log in an existing user.
 */
app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Потребителско име и парола са задължителни.' });
    }

    try {
        const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            return res.status(401).json({ error: 'Грешно потребителско име или парола.' });
        }

        req.session.userId = user.id;
        req.session.username = user.username;

        res.json({ message: 'Влизането е успешно.', username: user.username });
    } catch (err) {
        logger.error('Login error:', err.message);
        res.status(500).json({ error: 'Възникна грешка при влизане.' });
    }
});

/**
 * POST /api/auth/logout
 * Log out the current user.
 */
app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).json({ error: 'Грешка при излизане.' });
        }
        res.clearCookie('connect.sid');
        res.json({ message: 'Излязохте успешно.' });
    });
});

/**
 * GET /api/auth/me
 * Check if the user is logged in and return their profile.
 */
app.get('/api/auth/me', (req, res) => {
    if (req.session.userId) {
        const user = db.prepare('SELECT profile_picture FROM users WHERE id = ?').get(req.session.userId);
        res.json({ loggedIn: true, username: req.session.username, profilePicture: user?.profile_picture || null });
    } else {
        res.json({ loggedIn: false });
    }
});

// =====================
//    PROFILE ROUTES
// =====================

/**
 * GET /api/profile
 * Return full profile data with statistics.
 */
app.get('/api/profile', requireAuth, (req, res) => {
    try {
        const user = db.prepare('SELECT id, username, profile_picture, created_at FROM users WHERE id = ?').get(req.session.userId);
        if (!user) return res.status(404).json({ error: 'Потребителят не е намерен.' });

        // Statistics
        const totalArticles = db.prepare('SELECT COUNT(*) as count FROM history WHERE user_id = ?').get(req.session.userId).count;
        const totalKeywords = db.prepare(`SELECT SUM(json_array_length(keywords)) as count FROM history WHERE user_id = ? AND keywords IS NOT NULL`).get(req.session.userId).count || 0;
        const totalImages = db.prepare(`SELECT SUM(json_array_length(images)) as count FROM history WHERE user_id = ? AND images IS NOT NULL`).get(req.session.userId).count || 0;

        // Top domains
        const domainRows = db.prepare(`
            SELECT url FROM history WHERE user_id = ? ORDER BY scraped_at DESC
        `).all(req.session.userId);

        const domainCounts = {};
        domainRows.forEach(row => {
            try {
                const hostname = new URL(row.url).hostname.replace('www.', '');
                domainCounts[hostname] = (domainCounts[hostname] || 0) + 1;
            } catch { }
        });
        const topDomains = Object.entries(domainCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([domain, count]) => ({ domain, count }));

        // Activity over last 7 days
        const activityRows = db.prepare(`
            SELECT DATE(scraped_at) as date, COUNT(*) as count
            FROM history WHERE user_id = ? AND scraped_at >= DATE('now', '-7 days')
            GROUP BY DATE(scraped_at) ORDER BY date ASC
        `).all(req.session.userId);

        // Last article date
        const lastArticle = db.prepare('SELECT scraped_at FROM history WHERE user_id = ? ORDER BY scraped_at DESC LIMIT 1').get(req.session.userId);

        res.json({
            username: user.username,
            profilePicture: user.profile_picture,
            createdAt: user.created_at,
            stats: {
                totalArticles,
                totalKeywords,
                totalImages,
                topDomains,
                activity: activityRows,
                lastArticleAt: lastArticle?.scraped_at || null
            }
        });
    } catch (err) {
        logger.error('Profile fetch error:', err.message);
        res.status(500).json({ error: 'Грешка при зареждане на профила.' });
    }
});

/**
 * POST /api/profile/avatar
 * Upload a new profile picture.
 */
app.post('/api/profile/avatar', requireAuth, avatarUpload.single('avatar'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Моля, изберете валидна снимка (JPEG, PNG, GIF, WebP, макс. 5MB).' });
    }

    // Delete old avatar if exists
    const user = db.prepare('SELECT profile_picture FROM users WHERE id = ?').get(req.session.userId);
    if (user?.profile_picture) {
        const oldPath = path.join(__dirname, 'public', user.profile_picture);
        fs.unlink(oldPath, () => { });
    }

    const avatarPath = `/uploads/${req.file.filename}`;
    db.prepare('UPDATE users SET profile_picture = ? WHERE id = ?').run(avatarPath, req.session.userId);

    res.json({ message: 'Профилната снимка е обновена.', profilePicture: avatarPath });
});

/**
 * POST /api/profile/password
 * Change the user's password.
 */
app.post('/api/profile/password', requireAuth, async (req, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!currentPassword || !newPassword || !confirmPassword) {
        return res.status(400).json({ error: 'Всички полета са задължителни.' });
    }
    if (newPassword.length < 4) {
        return res.status(400).json({ error: 'Новата парола трябва да бъде поне 4 символа.' });
    }
    if (newPassword !== confirmPassword) {
        return res.status(400).json({ error: 'Новата парола и потвърждението не съвпадат.' });
    }

    try {
        const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.session.userId);
        const valid = await bcrypt.compare(currentPassword, user.password_hash);
        if (!valid) {
            return res.status(401).json({ error: 'Текущата парола е грешна.' });
        }

        const newHash = await bcrypt.hash(newPassword, 10);
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, req.session.userId);

        res.json({ message: 'Паролата е сменена успешно.' });
    } catch (err) {
        logger.error('Password change error:', err.message);
        res.status(500).json({ error: 'Грешка при смяна на паролата.' });
    }
});

/**
 * DELETE /api/profile
 * Permanently delete the user account and all data.
 */
app.delete('/api/profile', requireAuth, (req, res) => {
    try {
        const userId = req.session.userId;

        // Transaction to ensure all or nothing
        const deleteTransaction = db.transaction(() => {
            // Delete history items
            db.prepare('DELETE FROM history WHERE user_id = ?').run(userId);
            // Delete preferences
            db.prepare('DELETE FROM preferences WHERE user_id = ?').run(userId);
            // Delete user record
            db.prepare('DELETE FROM users WHERE id = ?').run(userId);
        });

        deleteTransaction();

        // Destroy session after deletion
        req.session.destroy(err => {
            if (err) {
                logger.error('Session destroy error during account deletion:', err);
                return res.status(500).json({ error: 'Акаунтът е изтрит, но възникна грешка при излизане.' });
            }
            res.clearCookie('connect.sid');
            res.json({ message: 'Акаунтът е изтрит успешно.' });
        });

    } catch (err) {
        logger.error('Delete account error:', err.message);
        res.status(500).json({ error: 'Грешка при изтриване на акаунта.' });
    }
});

// =====================
//     API ROUTES
// =====================

/**
 * POST /api/scrape
 * Accepts { url } in the request body, scrapes the article, summarizes it,
 * saves to disk, and returns the result.
 */
app.post('/api/scrape', requireAuth, scrapeLimiter, async (req, res) => {
    const { url } = req.body;

    if (!url) {
        return res.status(400).json({ error: 'Липсва URL адрес.' });
    }

    try {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
            return res.status(400).json({ error: 'Поддържат се само HTTP и HTTPS протоколи.' });
        }
    } catch (_) {
        return res.status(400).json({ error: 'Невалиден URL формат.' });
    }

    try {
        logger.info(`📡 Scrape request received for: ${url}`);

        // Step 1: Scrape the article
        logger.info('🚀 Launching browser and scraping...');
        let data;
        try {
            data = await scrapeArticle(url);

            // Check for paywall immediately
            if (data.isPaywalled) {
                logger.warn(`💸 Paywall detected for: ${url}`);
                return res.status(403).json({
                    error: 'Тази статия изисква платен абонамент и не може да бъде анализирана автоматично.'
                });
            }
        } catch (scrapeErr) {
            logger.error('❌ Browser Scraping Failed:', scrapeErr.message);
            // Translate common puppeteer errors
            if (scrapeErr.message.includes('timeout')) {
                throw new Error('TIMEOUT: Сайтът не отговори навреме (30 сек).');
            } else if (scrapeErr.message.includes('net::ERR_name_not_resolved')) {
                throw new Error('DNS: Невалиден домейн или няма интернет връзка.');
            } else if (scrapeErr.message.includes('403') || scrapeErr.message.includes('404')) {
                throw new Error('ACCESS: Достъпът до страницата е отказан или не е намерена.');
            }
            throw scrapeErr;
        }

        // Step 2: Generate AI summary if enough content was extracted
        let aiResult = { summary: '', sentiment: 'neutral', sentiment_score: 50 };
        const { style } = req.body;

        if (!data.content || data.content.length < 50) {
            aiResult.summary = 'Не бе открито достатъчно текстово съдържание за генериране на резюме.';
        } else {
            logger.info(`🧠 Generating AI summary (Style: ${style || 'standard'})...`);
            try {
                aiResult = await summarizeWithAI(data.content, style);
            } catch (aiError) {
                logger.error('⚠️ AI Summary failed:', aiError.message);
                aiResult.summary = 'Възникна грешка при генерирането на резюме от ИИ.';
                data.aiError = true;
            }
        }

        data.summary = aiResult.summary;
        // Structure sentiment as object to match DB/Frontend expectations
        data.sentiment = {
            type: aiResult.sentiment,
            score: aiResult.sentiment_score
        };
        // Remove redundant top-level property if not needed, 
        // but keep data.sentiment consistent with history items.

        // Step 3: Compute quality metrics
        logger.info('📊 Computing quality metrics...');
        data.metrics = computeMetrics(data.content, data.summary);

        // Step 4: Extract top keywords from the article
        const allKeywords = extractKeywords(data.content);
        data.keywords = Array.from(allKeywords).slice(0, 15);
        logger.info(`🔑 Extracted ${data.keywords.length} keywords.`);

        // Step 5: Attach metadata
        data.url = url;
        data.scrapedAt = new Date().toISOString();
        logger.info(`📸 Found ${data.images ? data.images.length : 0} article images.`);

        // Step 6: Persist to SQLite
        const stmt = db.prepare(`
            INSERT INTO history (user_id, url, title, summary, sentiment, content, keywords, images, scraped_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        stmt.run(
            req.session.userId,
            url,
            data.title,
            data.summary,
            JSON.stringify(data.sentiment), // Store sentiment as JSON
            data.content,
            JSON.stringify(data.keywords),
            JSON.stringify(data.images),
            data.scrapedAt
        );


        // Step 7: Find Related Articles
        let relatedArticles = [];
        try {
            // Get last 50 history items to compare against
            const historyRows = db.prepare(`
                SELECT id, title, url, scraped_at, keywords, sentiment, summary
                FROM history 
                WHERE user_id = ? AND url != ? 
                ORDER BY scraped_at DESC LIMIT 50
            `).all(req.session.userId, url);

            const currentKeywordsSet = new Set(data.keywords);

            relatedArticles = historyRows.map(row => {
                let rowKeywords = [];
                try {
                    rowKeywords = JSON.parse(row.keywords || '[]');
                } catch (e) { rowKeywords = []; }

                // Calculate overlap
                const overlap = rowKeywords.filter(k => currentKeywordsSet.has(k)).length;

                return {
                    ...row,
                    overlap,
                    scrapedAt: row.scraped_at // Normalize for frontend
                };
            })
                .filter(item => item.overlap > 1) // Must have at least 2 keywords in common
                .sort((a, b) => b.overlap - a.overlap) // Sort by most overlap
                .slice(0, 3); // Top 3

        } catch (err) {
            logger.error('⚠️ Related articles search failed:', err.message);
        }

        // Attach related to response
        data.related = relatedArticles;

        logger.info(`🔗 Found ${relatedArticles.length} related articles.`);
        res.json({ success: true, data });

    } catch (error) {
        logger.error('❌ Scrape processing failed:', error.message);
        // Return friendly error if possible
        const userMsg = error.message.startsWith('TIMEOUT') || error.message.startsWith('DNS') || error.message.startsWith('ACCESS')
            ? error.message
            : 'Възникна неочаквана сървърна грешка при обработката.';

        res.status(500).json({ error: userMsg, debug: error.message });
    }
});

/**
 * GET /api/history
 * Returns the saved scrape history for the logged-in user from SQLite.
 */
app.get('/api/history', requireAuth, (req, res) => {
    try {
        const rows = db.prepare('SELECT * FROM history WHERE user_id = ? ORDER BY scraped_at DESC LIMIT 50')
            .all(req.session.userId);

        // Map back to expected frontend format
        const history = rows.map(row => ({
            ...row,
            scrapedAt: row.scraped_at,
            sentiment: row.sentiment ? JSON.parse(row.sentiment) : null,
            keywords: JSON.parse(row.keywords || '[]'),
            images: JSON.parse(row.images || '[]')
        }));

        res.json(history);
    } catch (err) {
        logger.error('History fetch error:', err.message);
        res.json([]);
    }
});

/**
 * GET /api/rss
 * Fetches latest news from configured RSS feed.
 */
const RSSParser = require('rss-parser');
const rssParser = new RSSParser();
const RSS_URL = process.env.RSS_FEED_URL || 'https://www.24chasa.bg/rss';

app.get('/api/rss', async (req, res) => {
    try {
        const feed = await rssParser.parseURL(RSS_URL);
        // Return top 5 items
        const items = feed.items.slice(0, 5).map(item => ({
            title: item.title,
            link: item.link,
            pubDate: item.pubDate,
            source: feed.title || 'RSS Feed'
        }));
        res.json(items);
    } catch (error) {
        logger.error('RSS Fetch Failed:', error.message);
        res.status(500).json({ error: 'Failed to fetch RSS feed.' });
    }
});

// --- Start Server ---
app.listen(PORT, () => {
    const os = require('os');
    const interfaces = os.networkInterfaces();
    let localIP = 'localhost';

    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                localIP = iface.address;
                break;
            }
        }
    }

    logger.info(`\n🌐 News Scraper Web UI is running at:`);
    logger.info(`   - Local:    http://localhost:${PORT}`);
    logger.info(`   - Network:  http://${localIP}:${PORT}\n`);
});
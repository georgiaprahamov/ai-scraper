/**
 * @file Frontend Application Logic
 * @description Handles form submission, API communication, status updates,
 *              and dynamic rendering of scrape results and history.
 */

// --- DOM References ---
const scrapeForm = document.getElementById('scrapeForm');
const urlInput = document.getElementById('urlInput');
const submitBtn = document.getElementById('submitBtn');
const btnText = submitBtn.querySelector('.btn-text');
const btnLoader = submitBtn.querySelector('.btn-loader');
const statusBar = document.getElementById('statusBar');
const resultSection = document.getElementById('resultSection');
const errorSection = document.getElementById('errorSection');
const errorMessage = document.getElementById('errorMessage');
const historyList = document.getElementById('historyList');
const downloadBtn = document.getElementById('downloadBtn');
const printBtn = document.getElementById('printBtn');

// Auth elements
const authModal = document.getElementById('authModal');
const loginBtn = document.getElementById('loginBtn');
const registerBtn = document.getElementById('registerBtn');
const logoutBtn = document.getElementById('logoutBtn');

const guestSection = document.getElementById('guestSection');
const userSection = document.getElementById('userSection');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const toRegister = document.getElementById('toRegister');
const toLogin = document.getElementById('toLogin');
const loginFormContainer = document.getElementById('loginFormContainer');
const registerFormContainer = document.getElementById('registerFormContainer');
const modalClose = document.querySelector('.modal-close');

// Status step elements
const stepScrape = document.getElementById('step-scrape');
const stepAI = document.getElementById('step-ai');
const stepDone = document.getElementById('step-done');
const connectors = document.querySelectorAll('.status-connector');

// Result elements
const resultTitle = document.getElementById('resultTitle');
const resultLink = document.getElementById('resultLink');
const resultSummary = document.getElementById('resultSummary');
const sentimentBadge = document.getElementById('sentimentBadge');
const metricsGrid = document.getElementById('metricsGrid');
const relatedSection = document.getElementById('relatedSection');
const relatedList = document.getElementById('relatedList');
const resultContent = document.getElementById('resultContent');
const resultTime = document.getElementById('resultTime');

// Keywords elements
const keywordsSection = document.getElementById('keywordsSection');
const keywordsList = document.getElementById('keywordsList');

// Image gallery elements
const imageGallery = document.getElementById('imageGallery');
const imageGrid = document.getElementById('imageGrid');

// Metrics dashboard elements
const metricsDashboard = document.getElementById('metricsDashboard');
const overallScore = document.getElementById('overallScore');
const overallGaugeFill = document.getElementById('overallGaugeFill');
const metricsMeta = document.getElementById('metricsMeta');
const themeToggle = document.getElementById('themeToggle');
const iconMoon = themeToggle.querySelector('.icon-moon');
const iconSun = themeToggle.querySelector('.icon-sun');

let currentUser = null;

// --- Theme Management ---
function setTheme(isDark) {
    if (isDark) {
        document.body.setAttribute('data-theme', 'dark');
        iconMoon.style.display = 'none';
        iconSun.style.display = 'block';
        localStorage.setItem('theme', 'dark');
    } else {
        document.body.removeAttribute('data-theme');
        iconMoon.style.display = 'block';
        iconSun.style.display = 'none';
        localStorage.setItem('theme', 'light');
    }
}

// Initialize Theme
const savedTheme = localStorage.getItem('theme');
const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

if (savedTheme === 'dark' || (!savedTheme && systemPrefersDark)) {
    setTheme(true);
}

themeToggle.addEventListener('click', () => {
    const isDark = document.body.getAttribute('data-theme') === 'dark';
    setTheme(!isDark);
});

// --- Dynamic Greeting ---
function getGreeting(username) {
    const hour = new Date().getHours();
    if (hour >= 6 && hour < 12) {
        return `Добро утро, ${username}`;
    } else if (hour >= 12 && hour < 17) {
        return `Добър ден, ${username}`;
    } else if (hour >= 17 && hour < 22) {
        return `Добър вечер, ${username}`;
    } else {
        return `Не спиш ли, ${username}?`;
    }
}

// --- Auth Management ---
async function initAuth() {
    try {
        const res = await fetch('/api/auth/me');
        const data = await res.json();
        if (data.loggedIn) {
            currentUser = data.username;
            updateAuthUI(true);
            loadHistory();
        } else {
            currentUser = null;
            updateAuthUI(false);
        }
    } catch {
        currentUser = null;
        updateAuthUI(false);
    }
}

function updateAuthUI(isLoggedIn) {
    const lockOverlay = document.getElementById('lockOverlay');
    const mainTitle = document.getElementById('mainTitle');
    if (isLoggedIn) {
        guestSection.hidden = true;
        userSection.hidden = false;

        if (mainTitle) mainTitle.textContent = getGreeting(currentUser);
        historyList.innerHTML = '';
        renderEmptyHistory('Зареждане на история...');
        // Unlock the scrape form
        urlInput.disabled = false;
        submitBtn.disabled = false;
        if (lockOverlay) lockOverlay.hidden = true;
    } else {
        guestSection.hidden = false;
        userSection.hidden = true;
        if (mainTitle) mainTitle.textContent = 'AI Резюмиране на статии';
        renderEmptyHistory('Моля, влезте в профила си, за да видите историята.');
        // Lock the scrape form
        urlInput.disabled = true;
        submitBtn.disabled = true;
        if (lockOverlay) lockOverlay.hidden = false;
        resultSection.hidden = true;
    }
}

function renderEmptyHistory(message) {
    historyList.innerHTML = `
        <div class="history-empty">
            <p>${message}</p>
        </div>`;
}

// Modal Toggle
function openAuthModal(mode = 'login') {
    authModal.hidden = false;
    if (mode === 'login') {
        loginFormContainer.hidden = false;
        registerFormContainer.hidden = true;
    } else {
        loginFormContainer.hidden = true;
        registerFormContainer.hidden = false;
    }
}

modalClose.onclick = () => authModal.hidden = true;
window.onclick = (e) => { if (e.target === authModal) authModal.hidden = true; };

loginBtn.onclick = () => openAuthModal('login');
registerBtn.onclick = () => openAuthModal('register');

toRegister.onclick = (e) => { e.preventDefault(); openAuthModal('register'); };
toLogin.onclick = (e) => { e.preventDefault(); openAuthModal('login'); };

// Login form
loginForm.onsubmit = async (e) => {
    e.preventDefault();
    const username = document.getElementById('loginUsername').value;
    const password = document.getElementById('loginPassword').value;

    const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });

    const data = await res.json();
    if (res.ok) {
        authModal.hidden = true;
        currentUser = data.username;
        updateAuthUI(true);
        loadHistory();
    } else {
        alert(data.error);
    }
};

// Register form
registerForm.onsubmit = async (e) => {
    e.preventDefault();
    const username = document.getElementById('regUsername').value;
    const password = document.getElementById('regPassword').value;
    const confirm = document.getElementById('regConfirm').value;

    if (password !== confirm) {
        alert('Паролите не съвпадат!');
        return;
    }

    const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
    });

    const data = await res.json();
    if (res.ok) {
        authModal.hidden = true;
        currentUser = data.username;
        updateAuthUI(true);
        loadHistory();
    } else {
        alert(data.error);
    }
};

logoutBtn.onclick = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    currentUser = null;
    updateAuthUI(false);
    resultSection.hidden = true;
};

/**
 * Load the scrape history from the server and render it.
 */
async function loadHistory() {
    try {
        const res = await fetch('/api/history');
        const history = await res.json();
        renderHistory(history);
    } catch {
        // Silently fail — history is non-critical
    }
}

/**
 * Render the history list from an array of scraped articles.
 * @param {Array} history - Array of article data objects.
 */
function renderHistory(history) {
    if (!history || history.length === 0) {
        historyList.innerHTML = `
            <div class="history-empty">
                <p>Все още няма анализирани статии.</p>
            </div>`;
        return;
    }

    historyList.innerHTML = history.map((item, index) => {
        const sentimentIcon = item.sentiment?.type === 'positive' ? '🙂' :
            (item.sentiment?.type === 'negative' ? '☹️' : '');
        const domain = getDomain(item.url);
        return `
            <div class="history-card" data-index="${index}" onclick="showHistoryItem(${index})">
                <div class="history-item-header">
                    <span class="history-date">${item.scrapedAt ? formatDate(item.scrapedAt) : ''} ${sentimentIcon}</span>
                    <button class="history-delete-btn" aria-label="Изтрий">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                        </svg>
                    </button>
                </div>
                <h4 class="history-title">${escapeHTML(item.title || 'Без заглавие')}</h4>
                <div class="history-meta">
                    <span class="history-card-url" title="${escapeHTML(item.url || '')}">
                        🔗 ${escapeHTML(domain || 'Линк')}
                    </span>
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Extract the domain name from a URL.
 * @param {string} urlString 
 * @returns {string}
 */
function getDomain(urlString) {
    try {
        const url = new URL(urlString);
        return url.hostname.replace('www.', '');
    } catch {
        return urlString;
    }
}

/**
 * Display a specific history item in the result section.
 * @param {number} index - Index in the history array.
 */
async function showHistoryItem(index) {
    try {
        const res = await fetch('/api/history');
        const history = await res.json();
        const item = history[index];
        if (item) {
            displayResult(item);
            resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    } catch {
        // Silently fail
    }
}

/**
 * Display a scrape result in the result card.
 * @param {object} data - The article data object.
 */
function displayResult(data) {
    resultSection.hidden = false;
    resultTitle.textContent = data.title || 'Без заглавие';
    resultLink.href = data.url || '#';

    // Style sentiment badge
    if (data.sentiment) {
        const sentimentMap = {
            positive: { text: 'Позитивен', icon: '🙂', class: 'sentiment-positive' },
            neutral: { text: 'Неутрален', icon: '😐', class: 'sentiment-neutral' },
            negative: { text: 'Негативен', icon: '☹️', class: 'sentiment-negative' }
        };
        const s = sentimentMap[data.sentiment.type] || sentimentMap.neutral;
        sentimentBadge.textContent = `${s.icon} ${s.text} (${data.sentiment.score || 50}%)`;
        sentimentBadge.className = `sentiment-badge ${s.class}`;
        sentimentBadge.hidden = false;
    } else {
        sentimentBadge.hidden = true;
    }

    resultSummary.textContent = data.summary || 'Няма налично резюме.';
    resultContent.textContent = data.content || 'Няма извлечено съдържание.';
    resultTime.textContent = data.scrapedAt ? `Анализирано на ${formatDate(data.scrapedAt)}` : '';

    // Render keyword tags if available
    if (data.keywords && data.keywords.length > 0) {
        keywordsSection.hidden = false;
        keywordsList.innerHTML = data.keywords.map(k => `<span class="keyword-tag">#${k}</span>`).join('');
    } else {
        keywordsSection.hidden = true;
    }

    // Render related articles
    if (data.related && data.related.length > 0) {
        relatedSection.hidden = false;
        relatedList.innerHTML = data.related.map(item => {
            const domain = getDomain(item.url);
            let sentimentIcon = '';
            try {
                const s = JSON.parse(item.sentiment);
                if (s?.type === 'positive') sentimentIcon = '🙂';
                if (s?.type === 'negative') sentimentIcon = '☹️';
            } catch (e) { }

            return `
                <a href="${item.url}" target="_blank" class="related-card">
                    <div class="related-card-content">
                        <div class="related-meta">
                            <span class="related-domain">${domain}</span>
                            <span class="related-date">${formatDateShort(item.scraped_at)} ${sentimentIcon}</span>
                        </div>
                        <h4 class="related-title">${item.title || 'Без заглавие'}</h4>
                    </div>
                    <div class="related-arrow">→</div>
                </a>
            `;
        }).join('');
    } else {
        relatedSection.hidden = true;
    }

    // Render images if available
    if (data.images && data.images.length > 0) {
        renderImageGallery(data.images);
    } else {
        imageGallery.hidden = true;
    }

    // Render metrics if available
    if (data.metrics) {
        renderMetrics(data.metrics);
    } else {
        metricsDashboard.hidden = true;
    }

    errorSection.hidden = true;
    resultSection.hidden = false;
}

// ===========================
//    IMAGE GALLERY
// ===========================

/**
 * Render the article image gallery.
 * @param {Array} images - Array of {src, alt} objects.
 */
function renderImageGallery(images) {
    imageGrid.innerHTML = images.map((img, i) => `
        <div class="image-grid-item" onclick="openLightbox('${escapeAttr(img.src)}')">
            <img src="${escapeAttr(img.src)}" alt="${escapeAttr(img.alt)}" loading="lazy"
                 onerror="this.parentElement.remove()">
            <div class="image-overlay">
                <span>${escapeHTML(img.alt || '')}</span>
            </div>
        </div>
    `).join('');

    imageGallery.hidden = false;
}

/**
 * 
 * Open a full-screen lightbox for an image.
 * @param {string} src - The image URL.
 */
function openLightbox(src) {
    const lightbox = document.createElement('div');
    lightbox.className = 'lightbox';
    lightbox.innerHTML = `
        <button class="lightbox-close" onclick="this.parentElement.remove()">&times;</button>
        <img src="${src}" alt="">
    `;
    lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox) lightbox.remove();
    });
    document.body.appendChild(lightbox);

    // Close on Escape key
    const onKey = (e) => {
        if (e.key === 'Escape') {
            lightbox.remove();
            document.removeEventListener('keydown', onKey);
        }
    };
    document.addEventListener('keydown', onKey);
}

// ===========================
//    METRICS DASHBOARD
// ===========================

/**
 * Render the quality metrics dashboard.
 * @param {object} metrics - Metrics object from server.
 */
function renderMetrics(metrics) {
    // Overall gauge
    const score = metrics.accuracy || 0;
    overallScore.textContent = score;

    // Animate the SVG ring
    const circumference = 2 * Math.PI * 52; // r=52
    overallGaugeFill.style.strokeDasharray = `${circumference}`;
    overallGaugeFill.style.strokeDashoffset = `${circumference}`;

    // Set color based on score
    const gaugeColor = score >= 80 ? 'var(--success)' : score >= 60 ? 'var(--accent-bright)' : '#f97316';
    overallGaugeFill.style.stroke = gaugeColor;

    // Trigger animation after a frame
    requestAnimationFrame(() => {
        const offset = circumference - (score / 100) * circumference;
        overallGaugeFill.style.transition = 'stroke-dashoffset 1s ease-out';
        overallGaugeFill.style.strokeDashoffset = `${offset}`;
    });

    // Individual bars
    animateBar('metricCompression', 'metricCompressionBar', metrics.compressionRatio);
    animateBar('metricCoverage', 'metricCoverageBar', metrics.contentCoverage);
    animateBar('metricDensity', 'metricDensityBar', metrics.informationDensity);
    animateBar('metricReadability', 'metricReadabilityBar', metrics.readability);

    // Meta information
    if (metrics.meta) {
        const m = metrics.meta;
        metricsMeta.innerHTML = `
            <span class="meta-pill"><strong>Оригинал:</strong> ${metrics.meta.originalWords} думи</span>
            <span class="meta-pill"><strong>Резюме:</strong> ${metrics.meta.summaryWords} думи</span>
            <span class="meta-pill"><strong>Изречения:</strong> ${metrics.meta.sentenceCount}</span>
            <span class="meta-pill"><strong>Ключови думи:</strong> ${metrics.meta.keywordsFound}/${metrics.meta.totalSummaryKeywords}</span>
        `;
    }

    metricsDashboard.hidden = false;
}

/**
 * Animate a metric progress bar.
 * @param {string} valueId - ID of the value label element.
 * @param {string} barId - ID of the bar fill element.
 * @param {number} value - The metric value (0-100).
 */
function animateBar(valueId, barId, value) {
    const valueEl = document.getElementById(valueId);
    const barEl = document.getElementById(barId);
    if (!valueEl || !barEl) return;

    valueEl.textContent = `${value}% `;

    const color = value >= 80 ? 'var(--success)' : value >= 60 ? 'var(--accent-bright)' : '#f97316';
    barEl.style.background = color;
    barEl.style.width = '0%';

    requestAnimationFrame(() => {
        barEl.style.transition = 'width 0.8s ease-out';
        barEl.style.width = `${value}% `;
    });
}

/**
 * Escape a string for safe use in HTML attributes.
 * @param {string} str
 * @returns {string}
 */
function escapeAttr(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Render the article keywords as tags.
 * @param {Array<string>} keywords - Array of strings.
 */
function renderKeywords(keywords) {
    keywordsList.innerHTML = keywords.map(kw => `
        <span class="keyword-tag">#${escapeHTML(kw)}</span>
    `).join('');
    keywordsSection.hidden = false;
}

// ===========================
//    FORM SUBMISSION
// ===========================
scrapeForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    // Block action if not logged in
    if (!currentUser) {
        openAuthModal('login');
        return;
    }

    let url = urlInput.value.trim();
    if (!url) return;

    // Basic URL validation
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = 'https://' + url; // Auto-prefix
    }

    try {
        new URL(url);
    } catch (_) {
        errorMessage.textContent = 'Моля, въведете валиден URL адрес (напр. bntnews.bg).';
        errorSection.hidden = false;
        resultSection.hidden = true;
        return;
    }

    // Reset UI state
    setLoading(true);
    resultSection.hidden = true;
    errorSection.hidden = true;
    showStatusBar();

    try {
        // Step 1: Scraping
        activateStep('scrape');

        const res = await fetch('/api/scrape', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                url,
                style: document.getElementById('styleSelector').value
            })
        });

        const result = await res.json();

        if (!res.ok) {
            throw new Error(result.error || 'Unknown error occurred.');
        }

        // Step 2 & 3: AI + Done (the server already did both)
        activateStep('ai');
        await sleep(400); // Brief visual pause for the step transition
        activateStep('done');
        await sleep(300);

        // Display the result
        displayResult(result.data);

        // Refresh history
        await loadHistory();

        // Clear input
        urlInput.value = '';

    } catch (error) {
        errorMessage.textContent = error.message;
        errorSection.hidden = false;
        resultSection.hidden = true;
    } finally {
        setLoading(false);
        setTimeout(() => {
            statusBar.hidden = true;
            resetSteps();
        }, 2000);
    }
});

// ===========================
//    STATUS BAR HELPERS
// ===========================
function showStatusBar() {
    statusBar.hidden = false;
    resetSteps();
}

function resetSteps() {
    [stepScrape, stepAI, stepDone].forEach(s => {
        s.classList.remove('active', 'done');
    });
    connectors.forEach(c => c.classList.remove('active'));
}

/**
 * Advance the visual status pipeline to the given step.
 * @param {'scrape'|'ai'|'done'} step
 */
function activateStep(step) {
    // Reset all
    resetSteps();

    if (step === 'scrape') {
        stepScrape.classList.add('active');
    } else if (step === 'ai') {
        stepScrape.classList.add('done');
        connectors[0]?.classList.add('active');
        stepAI.classList.add('active');
    } else if (step === 'done') {
        stepScrape.classList.add('done');
        connectors[0]?.classList.add('active');
        stepAI.classList.add('done');
        connectors[1]?.classList.add('active');
        stepDone.classList.add('done');
    }
}

// ===========================
//    UI HELPERS
// ===========================

/**
 * Toggle the loading state of the submit button.
 * @param {boolean} loading
 */
function setLoading(loading) {
    submitBtn.disabled = loading;
    urlInput.disabled = loading;
    btnText.hidden = loading;
    btnLoader.hidden = !loading;
}

/**
 * Escape HTML entities to prevent XSS in rendered content.
 * @param {string} str
 * @returns {string}
 */
function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

/**
 * Format an ISO date string into a human-readable format.
 * @param {string} isoString
 * @returns {string}
 */
function formatDate(isoString) {
    try {
        const d = new Date(isoString);
        return d.toLocaleDateString('bg-BG', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return isoString;
    }
}

/**
 * Formats an ISO date string into a localized short date (e.g. "12 Feb").
 * @param {string} isoString - The ISO date string to format.
 * @returns {string} The formatted date string.
 */
function formatDateShort(isoString) {
    if (!isoString) return '';
    try {
        const date = new Date(isoString);
        return date.toLocaleDateString('bg-BG', {
            day: 'numeric',
            month: 'short'
        });
    } catch {
        return isoString;
    }
}

/**
 * Simple sleep utility for async/await.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// --- Initialize on page load ---
const rssFeedList = document.getElementById('rssFeedList');

/**
 * Load and display RSS feed items.
 */
async function loadRSS() {
    try {
        const res = await fetch('/api/rss');
        const items = await res.json();

        if (!items || items.length === 0) {
            rssFeedList.innerHTML = '<div class="history-empty"><p>Няма намерени новини.</p></div>';
            return;
        }

        rssFeedList.innerHTML = items.map((item, index) => `
            <div class="rss-item" onclick="analyzeRSSItem('${escapeAttr(item.link)}')">
                ${index === 0 ? '<span class="rss-badge">NEW</span>' : ''}
                <div class="rss-title">${escapeHTML(item.title)}</div>
                <div class="rss-meta">
                    <span>${item.pubDate ? formatDate(item.pubDate) : ''}</span>
                    <span class="rss-action-hint">Анализирай &rarr;</span>
                </div>
            </div>
        `).join('');
    } catch (err) {
        rssFeedList.innerHTML = '<div class="history-empty"><p>Грешка при зареждане.</p></div>';
    }
}

/**
 * Populate URL input with RSS link and submit.
 * @param {string} url 
 */
function analyzeRSSItem(url) {
    urlInput.value = url;
    // Trigger submit manually
    submitBtn.click();
}

// --- Initialize on page load ---
document.addEventListener('DOMContentLoaded', () => {
    initAuth();
    loadRSS();

    // Export Handlers
    downloadBtn.addEventListener('click', () => {
        const text = `# ${resultTitle.textContent}\n\nИсточник: ${resultLink.href}\n\n## Резюме\n${resultSummary.textContent}\n\n## Ключови думи\n${keywordsList.innerText.replace(/\n/g, ', ')}`;
        const blob = new Blob([text], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'summary.md';
        a.click();
        URL.revokeObjectURL(url);
    });

    printBtn.addEventListener('click', () => {
        window.print();
    });
});

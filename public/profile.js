/**
 * @file Profile Page Logic
 * @description Handles profile loading, avatar upload, password change,
 *              and rendering of user statistics.
 */

// --- Theme Management (shared with main app) ---
const themeToggle = document.getElementById('themeToggle');
const iconMoon = themeToggle.querySelector('.icon-moon');
const iconSun = themeToggle.querySelector('.icon-sun');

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

const savedTheme = localStorage.getItem('theme');
const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
if (savedTheme === 'dark' || (!savedTheme && systemPrefersDark)) {
    setTheme(true);
}

themeToggle.addEventListener('click', () => {
    const isDark = document.body.getAttribute('data-theme') === 'dark';
    setTheme(!isDark);
});

// --- DOM References ---
const avatarImage = document.getElementById('avatarImage');
const avatarDefault = document.getElementById('avatarDefault');
const avatarEditBtn = document.getElementById('avatarEditBtn');
const avatarInput = document.getElementById('avatarInput');
const avatarContainer = document.getElementById('avatarContainer');

const profileUsername = document.getElementById('profileUsername');
const profileJoinDate = document.getElementById('profileJoinDate');

const statArticles = document.getElementById('statArticles');
const statKeywords = document.getElementById('statKeywords');
const statImages = document.getElementById('statImages');

const activityChart = document.getElementById('activityChart');
const topDomains = document.getElementById('topDomains');

const lastArticleDate = document.getElementById('lastArticleDate');
const memberSince = document.getElementById('memberSince');
const avgKeywords = document.getElementById('avgKeywords');
const avgImages = document.getElementById('avgImages');

const passwordForm = document.getElementById('passwordForm');
const passwordMessage = document.getElementById('passwordMessage');

// --- Format Date ---
function formatDate(isoString) {
    try {
        const d = new Date(isoString);
        return d.toLocaleDateString('bg-BG', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
        });
    } catch {
        return isoString;
    }
}

function formatDateShort(isoString) {
    try {
        const d = new Date(isoString);
        return d.toLocaleDateString('bg-BG', {
            day: 'numeric',
            month: 'short'
        });
    } catch {
        return isoString;
    }
}

function getDayName(isoString) {
    try {
        const d = new Date(isoString);
        return d.toLocaleDateString('bg-BG', { weekday: 'short' });
    } catch {
        return '';
    }
}

// --- Load Profile Data ---
async function loadProfile() {
    try {
        // First check auth
        const authRes = await fetch('/api/auth/me');
        const authData = await authRes.json();

        if (!authData.loggedIn) {
            showLoginPrompt();
            return;
        }

        // Load full profile
        const profileRes = await fetch('/api/profile');
        const profile = await profileRes.json();

        if (profileRes.ok) {
            renderProfile(profile);
        } else {
            console.error('Profile load failed:', profile.error);
        }
    } catch (err) {
        console.error('Profile load error:', err);
    }
}

// --- Show Login Prompt ---
function showLoginPrompt() {
    const layout = document.querySelector('.profile-layout');
    layout.innerHTML = `
        <div class="profile-login-prompt glass-card">
            <div class="prompt-icon">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                    stroke-linecap="round" stroke-linejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                </svg>
            </div>
            <h2>Влезте в профила си</h2>
            <p>Моля, влезте в акаунта си, за да видите профила и статистиките.</p>
            <a href="/" class="btn-auth-solid">← Към началната страница</a>
        </div>
    `;
}

// --- Render Profile ---
function renderProfile(profile) {
    // Username
    profileUsername.textContent = profile.username;

    // Avatar
    if (profile.profilePicture) {
        avatarImage.src = profile.profilePicture;
        avatarImage.classList.add('loaded');
        avatarDefault.classList.add('hidden');
    } else {
        avatarImage.classList.remove('loaded');
        avatarDefault.classList.remove('hidden');
    }

    // Join date
    profileJoinDate.textContent = `Член от ${formatDate(profile.createdAt)}`;

    // Quick stats with animation
    animateNumber(statArticles, profile.stats.totalArticles);
    animateNumber(statKeywords, profile.stats.totalKeywords);
    animateNumber(statImages, profile.stats.totalImages);

    // Activity chart
    renderActivityChart(profile.stats.activity);

    // Top domains
    renderTopDomains(profile.stats.topDomains);

    // Info
    lastArticleDate.textContent = profile.stats.lastArticleAt
        ? formatDate(profile.stats.lastArticleAt)
        : 'Няма налични';
    memberSince.textContent = formatDate(profile.createdAt);

    // Averages
    const totalArticles = profile.stats.totalArticles || 1;
    avgKeywords.textContent = Math.round(profile.stats.totalKeywords / totalArticles);
    avgImages.textContent = Math.round(profile.stats.totalImages / totalArticles);
}

// --- Animate Number Counter ---
function animateNumber(element, target) {
    const duration = 800;
    const start = 0;
    const startTime = performance.now();

    function step(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3); // ease out cubic
        const current = Math.round(start + (target - start) * eased);
        element.textContent = current;

        if (progress < 1) {
            requestAnimationFrame(step);
        }
    }

    requestAnimationFrame(step);
}

// --- Activity Chart ---
function renderActivityChart(activityData) {
    // Build 7-day array
    const days = [];
    for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];
        const found = activityData.find(a => a.date === dateStr);
        days.push({
            date: dateStr,
            count: found ? found.count : 0
        });
    }

    const maxCount = Math.max(...days.map(d => d.count), 1);
    const hasActivity = days.some(d => d.count > 0);

    if (!hasActivity) {
        activityChart.innerHTML = `
            <div class="chart-empty">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
                </svg>
                <p>Все още няма активност за показване.</p>
            </div>
        `;
        return;
    }

    activityChart.innerHTML = days.map(day => {
        const heightPercent = (day.count / maxCount) * 100;
        const dayLabel = getDayName(day.date);

        return `
            <div class="chart-bar-wrapper">
                <div class="chart-bar" style="height: ${Math.max(heightPercent, 3)}%">
                    ${day.count > 0 ? `<span class="chart-bar-value">${day.count}</span>` : ''}
                </div>
                <span class="chart-bar-label">${dayLabel}</span>
            </div>
        `;
    }).join('');

    // Animate bars in
    setTimeout(() => {
        const bars = activityChart.querySelectorAll('.chart-bar');
        bars.forEach((bar, i) => {
            const targetHeight = bar.style.height;
            bar.style.height = '0%';
            setTimeout(() => {
                bar.style.height = targetHeight;
            }, i * 80);
        });
    }, 50);
}

// --- Top Domains ---
function renderTopDomains(domains) {
    if (!domains || domains.length === 0) {
        topDomains.innerHTML = `
            <div class="domains-empty">
                <p>Все още няма данни за източници.</p>
            </div>
        `;
        return;
    }

    topDomains.innerHTML = domains.map((d, i) => `
        <div class="domain-item" style="animation: slideUp 0.3s ease-out ${i * 0.08}s both;">
            <div class="domain-rank ${i < 3 ? 'rank-' + (i + 1) : ''}">${i + 1}</div>
            <span class="domain-name">${escapeHTML(d.domain)}</span>
            <span class="domain-count">${d.count} ${d.count === 1 ? 'статия' : 'статии'}</span>
        </div>
    `).join('');
}

// --- Avatar Upload ---
avatarEditBtn.addEventListener('click', () => {
    avatarInput.click();
});

avatarInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Preview immediately
    const reader = new FileReader();
    reader.onload = (ev) => {
        avatarImage.src = ev.target.result;
        avatarImage.classList.add('loaded');
        avatarDefault.classList.add('hidden');
    };
    reader.readAsDataURL(file);

    // Upload
    avatarContainer.classList.add('uploading');
    const formData = new FormData();
    formData.append('avatar', file);

    try {
        const res = await fetch('/api/profile/avatar', {
            method: 'POST',
            body: formData
        });

        const data = await res.json();
        if (res.ok) {
            // Use server path
            avatarImage.src = data.profilePicture;
            showToast('Профилната снимка е обновена!', 'success');
        } else {
            showToast(data.error || 'Грешка при качване.', 'error');
        }
    } catch (err) {
        showToast('Грешка при качване на снимката.', 'error');
    } finally {
        avatarContainer.classList.remove('uploading');
        avatarInput.value = '';
    }
});

// --- Password Change ---
passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmNewPassword').value;

    if (newPassword !== confirmPassword) {
        showFormMessage('Новата парола и потвърждението не съвпадат.', 'error');
        return;
    }

    if (newPassword.length < 4) {
        showFormMessage('Паролата трябва да бъде поне 4 символа.', 'error');
        return;
    }

    const btn = document.getElementById('changePasswordBtn');
    btn.disabled = true;
    btn.textContent = 'Обработка...';

    try {
        const res = await fetch('/api/profile/password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                currentPassword,
                newPassword,
                confirmPassword
            })
        });

        const data = await res.json();
        if (res.ok) {
            showFormMessage(data.message, 'success');
            passwordForm.reset();
        } else {
            showFormMessage(data.error, 'error');
        }
    } catch (err) {
        showFormMessage('Грешка при смяна на паролата.', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                stroke-linecap="round" stroke-linejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            Смени паролата
        `;
    }
});

function showFormMessage(text, type) {
    passwordMessage.textContent = text;
    passwordMessage.className = `form-message ${type}`;
    passwordMessage.hidden = false;

    setTimeout(() => {
        passwordMessage.hidden = true;
    }, 5000);
}

// --- Password Toggle Visibility ---
document.querySelectorAll('.password-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-target');
        const input = document.getElementById(targetId);
        if (input.type === 'password') {
            input.type = 'text';
            btn.innerHTML = `
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                    stroke-linecap="round" stroke-linejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                    <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
            `;
        } else {
            input.type = 'password';
            btn.innerHTML = `
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                    stroke-linecap="round" stroke-linejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                </svg>
            `;
        }
    });
});

// --- Delete Account ---
const deleteAccountBtn = document.getElementById('deleteAccountBtn');
if (deleteAccountBtn) {
    deleteAccountBtn.addEventListener('click', async () => {
        if (!confirm('Сигурни ли сте, че искате да изтриете целия си акаунт? Това действие НЕ МОЖЕ да бъде отменено!')) {
            return;
        }

        try {
            // Disable button
            deleteAccountBtn.disabled = true;
            deleteAccountBtn.textContent = 'Обработка...';

            const res = await fetch('/api/profile', {
                method: 'DELETE'
            });

            const data = await res.json();

            if (res.ok) {
                alert('Акаунтът Ви е изтрит успешно.');
                window.location.href = '/';
            } else {
                alert(data.error || 'Грешка при изтриване на акаунта.');
                deleteAccountBtn.disabled = false;
                deleteAccountBtn.innerHTML = `
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                    Изтрий акаунта
                `;
            }
        } catch (err) {
            console.error(err);
            alert('Грешка при комуникация със сървъра.');
            deleteAccountBtn.disabled = false;
            // Restore icon content on error
            deleteAccountBtn.innerHTML = `
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
                Изтрий акаунта
            `;
        }
    });
}

// --- Toast Notification ---
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
            stroke-linecap="round" stroke-linejoin="round">
            ${type === 'success'
            ? '<polyline points="20 6 9 17 4 12"></polyline>'
            : '<circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line>'
        }
        </svg>
        <span>${escapeHTML(message)}</span>
    `;

    // Style the toast
    Object.assign(toast.style, {
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        padding: '14px 20px',
        borderRadius: '8px',
        fontFamily: 'Inter, sans-serif',
        fontSize: '0.9rem',
        fontWeight: '600',
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        zIndex: '9999',
        animation: 'slideUp 0.3s ease-out',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.15)',
        background: type === 'success' ? '#059669' : '#dc2626',
        color: 'white',
        border: 'none'
    });

    document.body.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'slideUp 0.3s ease-out reverse';
        setTimeout(() => toast.remove(), 280);
    }, 3000);
}

// --- Utility ---
function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// --- Initialize ---
document.addEventListener('DOMContentLoaded', () => {
    loadProfile();
});

import { state } from './state.js';
import { config } from './config.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[ch]));

const safeUrl = (url, fallback = '') => {
    if (!url) return fallback;
    const str = String(url).trim();
    if (str.startsWith('https://') || str.startsWith('http://') || str.startsWith('data:image/')) {
        return escapeHtml(str);
    }
    return fallback;
};

const getYearString = (raw) => {
    const match = String(raw || '').match(/^(\d{4})/);
    return match ? match[1] : '';
};

export const dom = {
    body: document.body,
    darkModeToggle: document.getElementById('darkModeToggle'),
    themeColorMeta: document.getElementById('themeColorMeta'),
    searchInput: document.getElementById('searchInput'),
    searchResults: document.getElementById('searchResults'),
    tabs: document.querySelector('.tabs'),
    bucketLists: document.getElementById('bucketLists'),
    detailModalOverlay: document.getElementById('detailModalOverlay'),
    confirmModalOverlay: document.getElementById('confirmModalOverlay'),

    // Auth DOM
    authModalOverlay: document.getElementById('authModalOverlay'),
    authContainer: document.getElementById('authContainer'),
    loginBtn: document.getElementById('loginBtn'),
    logoutBtn: document.getElementById('logoutBtn'),
    googleSignInBtn: document.getElementById('googleSignInBtn'),
    emailLoginForm: document.getElementById('emailLoginForm'),
    emailInput: document.getElementById('emailInput'),
    passwordInput: document.getElementById('passwordInput'),
    toggleAuthModeBtn: document.getElementById('toggleAuthModeBtn'),

    // Bottom Nav
    bottomNav: document.querySelector('.bottom-nav')
};

const syncBodyLock = () => {
    const anyOpen = [dom.detailModalOverlay, dom.confirmModalOverlay, dom.authModalOverlay]
        .some(el => el?.classList.contains('show'));
    document.body.classList.toggle('modal-open', anyOpen);
};

export const ui = {
    renderAll() {
        this.renderTheme();
        this.renderTabs();
        this.renderLists();
    },

    renderTheme() {
        dom.body.classList.toggle('dark-mode', state.isDarkMode);
        if (dom.themeColorMeta) {
            dom.themeColorMeta.setAttribute('content', state.isDarkMode ? '#0b0d12' : '#f4f4f1');
        }
        if (dom.darkModeToggle) {
            dom.darkModeToggle.innerHTML = state.isDarkMode
                ? '<i class="fa-solid fa-sun" aria-hidden="true"></i>'
                : '<i class="fa-solid fa-moon" aria-hidden="true"></i>';
            dom.darkModeToggle.setAttribute('aria-label', state.isDarkMode ? 'Switch to light mode' : 'Switch to dark mode');
        }
    },

    renderTabs() {
        if (dom.tabs) {
            dom.tabs.innerHTML = `
                <button type="button" role="tab" aria-selected="${state.activeTab === 'movies'}" class="tab-button ${state.activeTab === 'movies' ? 'active' : ''}" data-tab="movies">Movies</button>
                <button type="button" role="tab" aria-selected="${state.activeTab === 'series'}" class="tab-button ${state.activeTab === 'series' ? 'active' : ''}" data-tab="series">Series</button>
            `;
        }

        if (dom.bottomNav) {
            dom.bottomNav.innerHTML = `
                <button type="button" class="nav-item ${state.activeTab === 'movies' ? 'active' : ''}" data-tab="movies" ${state.activeTab === 'movies' ? 'aria-current="page"' : ''}>
                    <i class="fa-solid fa-film" aria-hidden="true"></i>
                    <span>Movies</span>
                </button>
                <button type="button" class="nav-item ${state.activeTab === 'series' ? 'active' : ''}" data-tab="series" ${state.activeTab === 'series' ? 'aria-current="page"' : ''}>
                    <i class="fa-solid fa-tv" aria-hidden="true"></i>
                    <span>Series</span>
                </button>
            `;
        }
    },

    renderLists() {
        if (!dom.bucketLists) return;
        if (!state.user) {
            dom.bucketLists.innerHTML = `<div class="auth-prompt"><h2>Sign in to view your watchlist</h2><button type="button" class="add-to-list-btn open-auth-btn">Login</button></div>`;
            return;
        }

        const createGrid = (items, title) => {
            if (items.length === 0) return `<div class="list-category"><h2>${escapeHtml(title)}</h2><p class="empty-msg">No items yet.</p></div>`;
            return `
                <div class="list-category">
                    <h2>${escapeHtml(title)}</h2>
                    <div class="item-grid">
                        ${items.map(item => {
                            const safeTitle = escapeHtml(item.title || 'Untitled');
                            const safeYear = escapeHtml(item.year || 'N/A');
                            const safeType = escapeHtml(item.type || 'movie');
                            const safeId = escapeHtml(item.id);
                            const posterSrc = safeUrl(item.poster, config.placeholder);
                            return `
                            <div class="grid-item">
                                <a href="#" class="poster-link" data-id="${safeId}" data-type="${safeType}">
                                    <img src="${posterSrc}" alt="${safeTitle}" loading="lazy">
                                </a>
                                <div class="item-content">
                                    <div class="item-title">${safeTitle}</div>
                                    <div class="item-year">${safeYear}</div>
                                    <div class="item-actions">
                                        <button type="button" class="action-btn toggle-watched" data-id="${safeId}" data-type="${safeType}" title="${item.watched ? 'Mark Unwatched' : 'Mark Watched'}" aria-label="${item.watched ? 'Mark unwatched' : 'Mark watched'}">
                                            <i class="fa-solid ${item.watched ? 'fa-eye-slash' : 'fa-eye'}" aria-hidden="true"></i>
                                        </button>
                                        <button type="button" class="action-btn remove" data-id="${safeId}" data-type="${safeType}" data-title="${safeTitle}" title="Remove" aria-label="Remove ${safeTitle}">
                                            <i class="fa-solid fa-trash" aria-hidden="true"></i>
                                        </button>
                                    </div>
                                </div>
                            </div>`;
                        }).join('')}
                    </div>
                </div>`;
        };

        dom.bucketLists.innerHTML = `
            <div class="bucket-list ${state.activeTab === 'movies' ? 'active' : ''}">
                ${createGrid(state.watchlist.movies.filter(m => !m.watched), 'Movies to Watch')}
                ${createGrid(state.watchlist.movies.filter(m => m.watched), 'Watched Movies')}
            </div>
            <div class="bucket-list ${state.activeTab === 'series' ? 'active' : ''}">
                ${createGrid(state.watchlist.series.filter(s => !s.watched), 'Series to Watch')}
                ${createGrid(state.watchlist.series.filter(s => s.watched), 'Watched Series')}
            </div>`;
    },

    renderSearchResults(results) {
        if (!dom.searchResults) return;
        if (!results || results.length === 0) {
            dom.searchResults.innerHTML = '';
            dom.searchResults.classList.remove('active');
            return;
        }
        const validResults = results.filter(r => (r.media_type === 'movie' || r.media_type === 'tv') && r.poster_path);

        if (validResults.length === 0) {
            dom.searchResults.innerHTML = '';
            dom.searchResults.classList.remove('active');
            return;
        }

        dom.searchResults.innerHTML = `<ul>${validResults.map(item => {
            const title = escapeHtml(item.title || item.name || 'Untitled');
            const year = escapeHtml(getYearString(item.release_date || item.first_air_date) || 'N/A');
            const posterSrc = safeUrl(config.tmdbImageBaseUrl + item.poster_path, config.placeholder);
            return `
            <li data-id="${escapeHtml(item.id)}" data-type="${escapeHtml(item.media_type)}">
                <img src="${posterSrc}" alt="" loading="lazy">
                <div class="item-info">
                    <div class="title">${title}</div>
                    <div class="year">${year}</div>
                </div>
            </li>`;
        }).join('')}</ul>`;

        dom.searchResults.classList.add('active');
    },

    renderDetailModal(data) {
        if (!dom.detailModalOverlay) return;
        if (!data) {
            dom.detailModalOverlay.innerHTML = `<div class="modal-container"><button type="button" class="close-detail-btn" aria-label="Close">&times;</button><p>Error loading details.</p></div>`;
            dom.detailModalOverlay.classList.add('show');
            syncBodyLock();
            return;
        }
        const isSeries = data.number_of_seasons !== undefined || data.seasons !== undefined || data.first_air_date !== undefined;
        const type = isSeries ? 'series' : 'movie';
        const providers = data['watch/providers']?.results?.[config.region] || data['watch/providers']?.results?.['US'];
        const imdbId = data.external_ids?.imdb_id;
        const listKey = type === 'movie' ? 'movies' : 'series';
        const isInWatchlist = state.user && state.watchlist[listKey].some(item => String(item.id) === String(data.id));
        const title = escapeHtml(data.title || data.name || 'Untitled');
        const year = escapeHtml(getYearString(data.release_date || data.first_air_date));
        const plot = escapeHtml(data.overview || 'Not available.');
        const posterSrc = data.poster_path ? safeUrl(config.tmdbImageBaseUrl + data.poster_path, config.placeholder) : config.placeholder;
        const rating = Number.isFinite(Number(data.vote_average)) && Number(data.vote_average) > 0
            ? Number(data.vote_average).toFixed(1)
            : 'N/A';

        dom.detailModalOverlay.innerHTML = `
            <div class="modal-container">
                <button type="button" class="close-detail-btn" aria-label="Close">&times;</button>
                <div class="detail-content-wrapper">
                    <div class="detail-poster"><img src="${posterSrc}" alt="${title}"></div>
                    <div class="detail-info">
                        <h1>${title}</h1>
                        <div class="meta">
                            <span>${year}</span>
                            ${data.runtime ? `<span> &bull; ${escapeHtml(data.runtime)} min</span>` : ''}
                        </div>
                        <h2>Synopsis</h2><p class="plot">${plot}</p>
                        <h2>Ratings</h2>
                        <div class="ratings">
                            <span>TMDb: <b>${rating}</b>/10</span>
                            ${imdbId ? `<a href="https://www.imdb.com/title/${encodeURIComponent(imdbId)}" target="_blank" rel="noopener noreferrer" class="imdb-link">IMDb</a>` : ''}
                        </div>
                        <h2>Where to Watch</h2>
                        <div class="providers-list">${providers?.flatrate?.map(p => `<img src="${safeUrl(config.tmdbImageBaseUrl + p.logo_path, '')}" alt="${escapeHtml(p.provider_name)}" title="${escapeHtml(p.provider_name)}" loading="lazy">`).join('') || '<p class="subtle">Not available for streaming.</p>'}</div>
                    </div>
                    ${!isInWatchlist ? `
                        <div class="add-btn-container">
                            <div class="detail-add-actions">
                                <button type="button" class="add-to-list-btn" data-action="plan_to_watch">
                                    <i class="fa-solid fa-plus" aria-hidden="true"></i> Add to Watchlist
                                </button>
                                ${type === 'series' ? `
                                    <button type="button" class="add-to-list-btn start-watching-now-btn" data-action="watching">
                                        <i class="fa-solid fa-play" aria-hidden="true"></i> Start Watching
                                    </button>
                                ` : ''}
                                <button type="button" class="add-to-list-btn already-watched-btn" data-action="completed">
                                    <i class="fa-solid fa-circle-check" aria-hidden="true"></i> Already Watched
                                </button>
                            </div>
                        </div>` : `
                        <div class="add-btn-container">
                            <div class="detail-in-watchlist-status">
                                <p class="success-text"><i class="fa-solid fa-check" aria-hidden="true"></i> In Watchlist</p>
                            </div>
                        </div>`
                    }
                </div>
            </div>`;
        dom.detailModalOverlay.classList.add('show');
        syncBodyLock();
        history.pushState({ modal: 'detail' }, '');
    },

    showConfirmModal(title, onConfirm) {
        if (!dom.confirmModalOverlay) return;
        const safeTitle = escapeHtml(title);
        dom.confirmModalOverlay.innerHTML = `
            <div class="modal-content">
                <h2>Remove Item</h2><p>Are you sure you want to remove "${safeTitle}" from your list?</p>
                <div class="modal-actions"><button type="button" class="modal-btn cancel">Cancel</button><button type="button" class="modal-btn confirm">Remove</button></div>
            </div>`;
        dom.confirmModalOverlay.classList.add('show');
        syncBodyLock();
        dom.confirmModalOverlay.querySelector('.cancel')?.addEventListener('click', () => this.hideConfirmModal());
        dom.confirmModalOverlay.querySelector('.confirm')?.addEventListener('click', () => {
            onConfirm();
            this.hideConfirmModal();
        });
        history.pushState({ modal: 'confirm' }, '');
    },

    hideConfirmModal(fromPopState = false) {
        dom.confirmModalOverlay?.classList.remove('show');
        syncBodyLock();
        if (fromPopState !== true && history.state?.modal === 'confirm') history.back();
    },

    hideDetailModal(fromPopState = false) {
        dom.detailModalOverlay?.classList.remove('show');
        syncBodyLock();
        if (fromPopState !== true && history.state?.modal === 'detail') history.back();
    },

    showAuthModal() {
        dom.authModalOverlay?.classList.add('show');
        syncBodyLock();
        history.pushState({ modal: 'auth' }, '');
    },

    hideAuthModal(fromPopState = false) {
        dom.authModalOverlay?.classList.remove('show');
        syncBodyLock();
        if (fromPopState !== true && history.state?.modal === 'auth') history.back();
    },

    updateAuthUI() {
        if (state.user) {
            if (dom.loginBtn) dom.loginBtn.style.display = 'none';
            if (dom.logoutBtn) dom.logoutBtn.style.display = 'inline-flex';
            if (dom.authModalOverlay?.classList.contains('show')) {
                this.hideAuthModal();
            }
        } else {
            if (dom.loginBtn) dom.loginBtn.style.display = 'inline-flex';
            if (dom.logoutBtn) dom.logoutBtn.style.display = 'none';
        }
    }
};

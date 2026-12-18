import { state } from './state.js';
import { config } from './config.js';
import { api } from './api.js';
import { fb } from './firebase.js';
import { dom, ui } from './ui.js';

const getYearString = (raw) => {
    const match = String(raw || '').match(/^(\d{4})/);
    return match ? match[1] : 'N/A';
};

const app = {
    searchSeq: 0,
    searchController: null,

    init() {
        this.bindEvents();
        ui.renderAll();

        fb.initAuthListener(
            () => { ui.updateAuthUI(); },
            () => { ui.updateAuthUI(); ui.renderLists(); }
        );

        document.addEventListener('watchlistUpdated', () => {
            ui.renderLists();
        });
    },

    bindEvents() {
        // Handle Mobile Back Gesture (History API)
        window.addEventListener('popstate', () => {
            if (dom.confirmModalOverlay?.classList.contains('show')) {
                ui.hideConfirmModal(true);
            } else if (dom.detailModalOverlay?.classList.contains('show')) {
                ui.hideDetailModal(true);
            } else if (dom.authModalOverlay?.classList.contains('show')) {
                ui.hideAuthModal(true);
            }
        });

        // Theme Toggle
        dom.darkModeToggle?.addEventListener('click', () => {
            state.isDarkMode = !state.isDarkMode;
            try { localStorage.setItem('isDarkMode', state.isDarkMode); } catch { /* ignore */ }
            ui.renderTheme();
        });

        // Search Input (Debounced + abortable + race-safe)
        let searchTimeout;
        dom.searchInput?.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            if (this.searchController) {
                this.searchController.abort();
                this.searchController = null;
            }
            const query = e.target.value.trim();
            const seq = ++this.searchSeq;
            searchTimeout = setTimeout(async () => {
                if (query.length < 2) {
                    ui.renderSearchResults([]);
                    return;
                }
                const controller = new AbortController();
                this.searchController = controller;
                const data = await api.search(query, { signal: controller.signal });
                if (seq !== this.searchSeq || controller.signal.aborted) return;
                ui.renderSearchResults(data?.results);
            }, 320);
        });

        // Close search results on outside click
        document.addEventListener('click', (e) => {
            if (!dom.searchInput?.contains(e.target) && !dom.searchResults?.contains(e.target)) {
                dom.searchResults?.classList.remove('active');
            }
        });

        // Tabs (Desktop & Mobile)
        const handleTabChange = (e) => {
            const btn = e.target.closest('.tab-button, .nav-item[data-tab]');
            if (btn) {
                state.activeTab = btn.dataset.tab;
                ui.renderAll();
            }
        };
        dom.tabs?.addEventListener('click', handleTabChange);
        dom.bottomNav?.addEventListener('click', handleTabChange);

        // Search Results Click
        dom.searchResults?.addEventListener('click', async (e) => {
            const li = e.target.closest('li');
            if (!li) return;
            const id = parseInt(li.dataset.id, 10);
            if (!Number.isFinite(id)) return;
            const type = li.dataset.type;
            ui.renderSearchResults([]);
            if (dom.searchInput) dom.searchInput.value = '';
            state.currentDetailItem = await api.getDetails(id, type);
            ui.renderDetailModal(state.currentDetailItem);
        });

        // Watchlist Actions (View details, Mark watched, Remove, Login prompt)
        dom.bucketLists?.addEventListener('click', async (e) => {
            if (e.target.closest('.open-auth-btn')) {
                ui.showAuthModal();
                return;
            }
            const link = e.target.closest('.poster-link');
            const btn = e.target.closest('.action-btn');

            if (link) {
                e.preventDefault();
                const id = parseInt(link.dataset.id, 10);
                if (!Number.isFinite(id)) return;
                const type = link.dataset.type;
                state.currentDetailItem = await api.getDetails(id, type);
                ui.renderDetailModal(state.currentDetailItem);
            }

            if (btn) {
                const id = parseInt(btn.dataset.id, 10);
                if (!Number.isFinite(id)) return;
                const type = btn.dataset.type;

                if (btn.classList.contains('toggle-watched')) {
                    this.toggleWatched(id, type);
                }
                if (btn.classList.contains('remove')) {
                    ui.showConfirmModal(btn.dataset.title || 'this item', () => this.removeItem(id, type));
                }
            }
        });

        // Detail Modal Actions
        dom.detailModalOverlay?.addEventListener('click', (e) => {
            if (e.target === dom.detailModalOverlay || e.target.closest('.close-detail-btn')) {
                ui.hideDetailModal();
                return;
            }
            const addBtn = e.target.closest('.add-to-list-btn');
            if (addBtn) {
                if (!state.user) {
                    ui.hideDetailModal(true);
                    ui.showAuthModal();
                    return;
                }
                const action = addBtn.dataset.action || 'plan_to_watch';
                this.addItem(action);
            }
        });

        // Confirm Modal backdrop close
        dom.confirmModalOverlay?.addEventListener('click', (e) => {
            if (e.target === dom.confirmModalOverlay) {
                ui.hideConfirmModal();
            }
        });

        // Escape key closes ONLY the topmost open modal
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (dom.confirmModalOverlay?.classList.contains('show')) {
                ui.hideConfirmModal();
            } else if (dom.detailModalOverlay?.classList.contains('show')) {
                ui.hideDetailModal();
            } else if (dom.authModalOverlay?.classList.contains('show')) {
                ui.hideAuthModal();
            }
        });

        // Auth Modal Events
        dom.loginBtn?.addEventListener('click', () => ui.showAuthModal());
        dom.logoutBtn?.addEventListener('click', () => fb.logout());
        dom.authModalOverlay?.addEventListener('click', (e) => {
            if (e.target === dom.authModalOverlay) ui.hideAuthModal();
        });
        dom.googleSignInBtn?.addEventListener('click', () => {
            fb.signInWithGoogle();
        });

        let isSignup = false;
        dom.toggleAuthModeBtn?.addEventListener('click', (e) => {
            e.preventDefault();
            isSignup = !isSignup;
            const submitBtn = dom.emailLoginForm?.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.textContent = isSignup ? 'Sign Up' : 'Login';
            if (dom.toggleAuthModeBtn) {
                dom.toggleAuthModeBtn.textContent = isSignup ? 'Already have an account? Login' : 'Need an account? Sign Up';
            }
            if (dom.passwordInput) {
                dom.passwordInput.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
            }
        });

        dom.emailLoginForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            const email = dom.emailInput?.value.trim() || '';
            const password = dom.passwordInput?.value || '';
            if (isSignup) {
                fb.signUpWithEmail(email, password);
            } else {
                fb.signInWithEmail(email, password);
            }
        });
    },

    addItem(action = 'plan_to_watch') {
        const item = state.currentDetailItem;
        if (!item || !state.user) return;

        const isSeries = item.number_of_seasons !== undefined || item.seasons !== undefined || item.first_air_date !== undefined;
        const type = isSeries ? 'series' : 'movie';
        const listKey = type === 'movie' ? 'movies' : 'series';
        const list = state.watchlist[listKey];

        if (list.some(i => String(i.id) === String(item.id))) return;

        const isCompleted = action === 'completed';
        const newItem = {
            id: item.id,
            title: item.title || item.name || 'Untitled',
            year: getYearString(item.release_date || item.first_air_date),
            poster: item.poster_path ? config.tmdbImageBaseUrl + item.poster_path : null,
            watched: isCompleted,
            type
        };

        state.watchlist = {
            ...state.watchlist,
            [listKey]: [newItem, ...list]
        };

        ui.renderLists();
        fb.saveWatchlist();
        ui.hideDetailModal();
    },

    toggleWatched(id, type) {
        if (!state.user) return;
        const listKey = type === 'movie' ? 'movies' : 'series';
        state.watchlist = {
            ...state.watchlist,
            [listKey]: state.watchlist[listKey].map(i =>
                String(i.id) === String(id) ? { ...i, watched: !i.watched } : i
            )
        };
        ui.renderLists();
        fb.saveWatchlist();
    },

    removeItem(id, type) {
        if (!state.user) return;
        const listKey = type === 'movie' ? 'movies' : 'series';
        state.watchlist = {
            ...state.watchlist,
            [listKey]: state.watchlist[listKey].filter(i => String(i.id) !== String(id))
        };
        ui.renderLists();
        fb.saveWatchlist();
    }
};

document.addEventListener('DOMContentLoaded', () => {
    app.init();
});

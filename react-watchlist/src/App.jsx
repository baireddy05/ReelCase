import React, { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import Header from './components/Header';
import BottomNav from './components/BottomNav';
import SearchBar from './components/SearchBar';
import GridItem from './components/GridItem';
import SeriesProgressCard from './components/SeriesProgressCard';
import StatsBar from './components/StatsBar';
import LibraryToolbar from './components/LibraryToolbar';
import DiscoverRow from './components/DiscoverRow';
import Toaster from './components/Toaster';
import DetailModal from './components/modals/DetailModal';
import { useAuth } from './contexts/AuthContext';
import { useWatchlist } from './contexts/WatchlistContext';
import { tmdb } from './services/tmdb';
import { notify } from './utils/notifications';
import { getSeriesCategory } from './utils/seriesProgress';
import { PlayCircle, Clock, CheckCircle2, Film, Tv, Compass, Heart } from 'lucide-react';

const AuthModal = lazy(() => import('./components/modals/AuthModal'));
const ConfirmModal = lazy(() => import('./components/modals/ConfirmModal'));

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const triggerDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};

function App() {
    const { user, authLoading } = useAuth();
    const { watchlist, watchlistLoading, deleteModalState, cancelDelete, confirmDelete, importWatchlist, enrichMovieMetadata } = useWatchlist();
    const [activeTab, setActiveTab] = useState('movies');
    const [seriesFilter, setSeriesFilter] = useState('all');
    const [moviesFilter, setMoviesFilter] = useState('all');
    const [librarySearch, setLibrarySearch] = useState('');
    const [isDarkMode, setIsDarkMode] = useState(() => {
        try {
            return localStorage.getItem('isDarkMode') !== 'false';
        } catch {
            return true;
        }
    });
    const [showAuthModal, setShowAuthModal] = useState(false);
    const [detailData, setDetailData] = useState(null);
    const [detailType, setDetailType] = useState('movie');
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [sortBy, setSortBy] = useState('added');
    const [showExportMenu, setShowExportMenu] = useState(false);
    const fileInputRef = useRef(null);
    const modalStateRef = useRef({ showDetailModal: false, showAuthModal: false, showConfirm: false });

    useEffect(() => {
        modalStateRef.current = {
            showDetailModal,
            showAuthModal,
            showConfirm: Boolean(deleteModalState?.show)
        };
    }, [showDetailModal, showAuthModal, deleteModalState?.show]);

    useEffect(() => {
        try {
            localStorage.setItem('isDarkMode', String(isDarkMode));
        } catch { /* private mode */ }
    }, [isDarkMode]);

    // Close backup dropdown on tab change
    useEffect(() => {
        setShowExportMenu(false);
    }, [activeTab]);

    // Reserve bottom-nav padding on mobile only when the bottom nav is rendered
    useEffect(() => {
        document.body.classList.toggle('has-bottom-nav', Boolean(user));
        return () => document.body.classList.remove('has-bottom-nav');
    }, [user]);

    // Global "/" shortcut to focus main TMDb search
    useEffect(() => {
        const onKey = (e) => {
            const tag = document.activeElement?.tagName;
            if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !e.metaKey && !e.ctrlKey && !e.altKey) {
                if (modalStateRef.current.showDetailModal || modalStateRef.current.showAuthModal) return;
                e.preventDefault();
                document.getElementById('searchInput')?.focus();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // Handle browser/hardware back gesture without losing ConfirmModal state
    useEffect(() => {
        const handlePopState = () => {
            const cur = modalStateRef.current;
            if (cur.showConfirm) return;
            if (cur.showDetailModal) setShowDetailModal(false);
            else if (cur.showAuthModal) setShowAuthModal(false);
        };
        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, []);

    const openDetailWithData = useCallback((initialItem, resolvedType) => {
        setDetailType(resolvedType);
        setDetailData({
            ...initialItem,
            media_type: resolvedType === 'series' ? 'tv' : 'movie'
        });
        setShowDetailModal(true);
        history.pushState({ modal: 'detail' }, '');
    }, []);

    const handleSelectSearchItem = useCallback((id, type, initialItem) => {
        const resolvedType = type === 'tv' || type === 'series' ? 'series' : 'movie';
        if (initialItem) {
            openDetailWithData(initialItem, resolvedType);
        }

        tmdb.getDetails(id, resolvedType).then(data => {
            if (!data) return;
            setDetailData(prev => {
                if (!initialItem || (prev && String(prev.id) === String(id))) {
                    return { ...(prev || {}), ...data };
                }
                return prev;
            });
            if (!initialItem) {
                setDetailType(resolvedType);
                setShowDetailModal(true);
                history.pushState({ modal: 'detail' }, '');
            }
        });
    }, [openDetailWithData]);

    const handleGridItemClick = useCallback((item, forcedType) => {
        const type = forcedType
            || (item.total_seasons !== undefined || item.media_type === 'tv' || item.first_air_date ? 'series' : 'movie');

        openDetailWithData(item, type);

        tmdb.getDetails(item.id, type).then(fullData => {
            if (!fullData) return;
            setDetailData(prev => {
                if (prev && String(prev.id) === String(item.id)) {
                    return { ...prev, ...fullData };
                }
                return prev;
            });
            if (type === 'movie') {
                const updates = {};
                if (!item.backdrop_path && fullData.backdrop_path) updates.backdrop_path = fullData.backdrop_path;
                if (!item.runtime && Number(fullData.runtime) > 0) updates.runtime = Number(fullData.runtime);
                if (!item.vote_average && Number(fullData.vote_average) > 0) updates.vote_average = Number(fullData.vote_average);
                if (Object.keys(updates).length > 0) {
                    enrichMovieMetadata(item.id, updates);
                }
            }
        });
    }, [openDetailWithData, enrichMovieMetadata]);

    const handleCloseDetail = useCallback(() => {
        setShowDetailModal(false);
        if (history.state?.modal === 'detail') history.back();
    }, []);

    const handleCloseAuth = useCallback(() => {
        setShowAuthModal(false);
        if (history.state?.modal === 'auth') history.back();
    }, []);

    const openAuthModal = useCallback(() => {
        setShowAuthModal(true);
        history.pushState({ modal: 'auth' }, '');
    }, []);

    // Export library as a standalone interactive HTML file
    const exportInteractiveHtml = useCallback(() => {
        setShowExportMenu(false);
        const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[c]));
        const yearOf = (i) => {
            const match = String(i.year || i.release_date || i.first_air_date || '').match(/^(\d{4})/);
            return match ? match[1] : '';
        };
        const posterOf = (i) => {
            const p = i.poster_path || i.poster || '';
            if (!p) return '';
            const str = String(p).trim();
            if (str.startsWith('https://') || str.startsWith('http://')) return esc(str);
            return esc(`https://image.tmdb.org/t/p/w300${str.startsWith('/') ? str : '/' + str}`);
        };
        const card = (i, extra = '') => `
            <div class="card" data-title="${esc((i.title || '').toLowerCase())}">
                ${posterOf(i) ? `<img loading="lazy" src="${posterOf(i)}" alt="${esc(i.title || '')}">` : `<div class="noimg">Reelcase</div>`}
                <div class="t">${esc(i.title || 'Untitled')}</div>
                <div class="y">${esc(yearOf(i))}${extra ? ` &bull; ${esc(extra)}` : ''}</div>
            </div>`;
        const seriesExtra = (s) => {
            const cat = getSeriesCategory(s);
            if (cat === 'completed') return 'Completed';
            if (cat === 'watching') return `S${s.currentSeason || 1} E${s.currentEpisode || 0}`;
            return 'Plan to watch';
        };
        const section = (title, inner) => (inner ? `<section><h2>${esc(title)}</h2><div class="grid">${inner}</div></section>` : '');

        const movies = watchlist.movies;
        const series = watchlist.series;
        const exportDate = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
        const unwatchedM = movies.filter(m => !m.watched);
        const watchedM = movies.filter(m => m.watched);
        const watchingS = series.filter(s => getSeriesCategory(s) === 'watching');
        const planS = series.filter(s => getSeriesCategory(s) === 'plan');
        const doneS = series.filter(s => getSeriesCategory(s) === 'completed');

        const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reelcase Library &bull; ${esc(exportDate)}</title>
<style>
:root{--bg:#0b0d12;--card:#14161c;--border:rgba(236,238,242,0.12);--text:#eceef2;--sub:#9197a6;--accent:#d9a441}
body{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;margin:0;background:var(--bg);color:var(--text);line-height:1.5}
.wrap{max-width:1180px;margin:0 auto;padding:36px 20px}
header{margin-bottom:28px;display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:16px;border-bottom:1px solid var(--border);padding-bottom:20px}
h1{font-size:1.75rem;letter-spacing:-.03em;margin:0}
.sub{color:var(--sub);font-size:.9rem;margin:4px 0 0}
.search-box{padding:10px 14px;border-radius:8px;background:var(--card);border:1px solid var(--border);color:var(--text);width:100%;max-width:300px;font-size:.9rem}
.search-box:focus{outline:2px solid var(--accent);outline-offset:1px}
section{margin-bottom:36px}
h2{font-size:1.1rem;margin:0 0 14px;color:var(--text)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:16px}
.card{background:var(--card);border:1px solid var(--border);border-radius:10px;overflow:hidden}
.card img{width:100%;aspect-ratio:2/3;object-fit:cover;display:block}
.noimg{aspect-ratio:2/3;display:flex;align-items:center;justify-content:center;color:var(--sub);font-size:.8rem}
.t{font-size:.84rem;font-weight:500;padding:8px 10px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.y{font-size:.75rem;color:var(--sub);padding:2px 10px 10px}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div>
    <h1>Reelcase Library</h1>
    <p class="sub">${movies.length} movies &bull; ${series.length} series &bull; Exported ${esc(exportDate)}</p>
  </div>
  <input type="text" class="search-box" id="q" placeholder="Filter titles..." oninput="filterTitles(this.value)">
</header>
<main>
${section(`Movies to watch (${unwatchedM.length})`, unwatchedM.map(m => card(m)).join(''))}
${section(`Watched movies (${watchedM.length})`, watchedM.map(m => card(m)).join(''))}
${section(`Currently watching (${watchingS.length})`, watchingS.map(s => card(s, seriesExtra(s))).join(''))}
${section(`Plan to watch (${planS.length})`, planS.map(s => card(s, seriesExtra(s))).join(''))}
${section(`Completed series (${doneS.length})`, doneS.map(s => card(s, seriesExtra(s))).join(''))}
</main>
</div>
<script>
function filterTitles(query){
  var q=(query||'').toLowerCase().trim();
  document.querySelectorAll('.card').forEach(function(c){
    var t=c.getAttribute('data-title')||'';
    c.style.display=(!q||t.indexOf(q)!==-1)?'':'none';
  });
}
</script>
</body>
</html>`;

        triggerDownload(new Blob([html], { type: 'text/html' }), `reelcase-library-${new Date().toISOString().slice(0, 10)}.html`);
        notify('Library exported as HTML page', 'success');
    }, [watchlist]);

    const exportJsonBackup = useCallback(() => {
        setShowExportMenu(false);
        const payload = {
            version: 1,
            exportedAt: new Date().toISOString(),
            movies: watchlist.movies,
            series: watchlist.series
        };
        triggerDownload(
            new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
            `reelcase-backup-${new Date().toISOString().slice(0, 10)}.json`
        );
        notify('Library backup exported as JSON', 'success');
    }, [watchlist]);

    const handleTriggerImport = useCallback(() => {
        setShowExportMenu(false);
        fileInputRef.current?.click();
    }, []);

    const handleFileImport = useCallback((e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > MAX_IMPORT_BYTES) {
            notify('Backup file is larger than 5 MB.', 'error');
            e.target.value = '';
            return;
        }
        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                const parsed = JSON.parse(String(event.target?.result || ''));
                await importWatchlist(parsed);
            } catch {
                notify('Invalid JSON backup file.', 'error');
            }
        };
        reader.onerror = () => notify('Could not read backup file.', 'error');
        reader.readAsText(file);
        e.target.value = '';
    }, [importWatchlist]);

    const sortItems = useCallback((items) => {
        const arr = [...items];
        if (sortBy === 'title_asc') {
            arr.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
        } else if (sortBy === 'title_desc') {
            arr.sort((a, b) => (b.title || '').localeCompare(a.title || ''));
        } else if (sortBy === 'newest' || sortBy === 'oldest') {
            const yearOf = (i) => parseInt(String(i.year || i.release_date || i.first_air_date || '0').slice(0, 4), 10) || 0;
            arr.sort((a, b) => (sortBy === 'newest' ? yearOf(b) - yearOf(a) : yearOf(a) - yearOf(b)));
        } else if (sortBy === 'rating') {
            arr.sort((a, b) => (Number(b.vote_average) || 0) - (Number(a.vote_average) || 0));
        }
        return arr;
    }, [sortBy]);

    const applyLibrarySearch = useCallback((items) => {
        const q = librarySearch.trim().toLowerCase();
        if (!q) return items;
        return items.filter(i => {
            const titleMatch = (i.title || '').toLowerCase().includes(q);
            const yearMatch = String(i.year || i.release_date || i.first_air_date || '').includes(q);
            return titleMatch || yearMatch;
        });
    }, [librarySearch]);

    const categorized = useMemo(() => {
        const rawWatching = [];
        const rawPlan = [];
        const rawCompleted = [];
        const rawFavSeries = [];

        for (const s of watchlist.series) {
            if (s.favorite) rawFavSeries.push(s);
            const cat = getSeriesCategory(s);
            if (cat === 'completed') rawCompleted.push(s);
            else if (cat === 'watching') rawWatching.push(s);
            else rawPlan.push(s);
        }

        const rawUnwatched = [];
        const rawWatched = [];
        const rawFavMovies = [];

        for (const m of watchlist.movies) {
            if (m.favorite) rawFavMovies.push(m);
            if (m.watched) rawWatched.push(m);
            else rawUnwatched.push(m);
        }

        const process = (arr) => sortItems(applyLibrarySearch(arr));

        return {
            watchingSeries: process(rawWatching),
            planToWatchSeries: process(rawPlan),
            completedSeries: process(rawCompleted),
            favoriteSeries: process(rawFavSeries),
            unwatchedMovies: process(rawUnwatched),
            watchedMovies: process(rawWatched),
            favoriteMovies: process(rawFavMovies),
            counts: {
                moviesAll: watchlist.movies.length,
                moviesUnwatched: rawUnwatched.length,
                moviesWatched: rawWatched.length,
                moviesFav: rawFavMovies.length,
                seriesAll: watchlist.series.length,
                seriesWatching: rawWatching.length,
                seriesPlan: rawPlan.length,
                seriesDone: rawCompleted.length,
                seriesFav: rawFavSeries.length
            }
        };
    }, [watchlist, sortItems, applyLibrarySearch]);

    const movieFilters = useMemo(() => [
        { id: 'all', label: 'All', count: categorized.counts.moviesAll },
        { id: 'unwatched', label: 'To watch', count: categorized.counts.moviesUnwatched, Icon: Clock, variant: 'queued' },
        { id: 'watched', label: 'Watched', count: categorized.counts.moviesWatched, Icon: CheckCircle2, variant: 'done' },
        { id: 'favorites', label: 'Favorites', count: categorized.counts.moviesFav, Icon: Heart, isFav: true }
    ], [categorized.counts]);

    const seriesFilters = useMemo(() => [
        { id: 'all', label: 'All', count: categorized.counts.seriesAll },
        { id: 'watching', label: 'Watching', count: categorized.counts.seriesWatching, Icon: PlayCircle, highlight: true },
        { id: 'plan', label: 'Plan', count: categorized.counts.seriesPlan, Icon: Clock, variant: 'queued' },
        { id: 'completed', label: 'Done', count: categorized.counts.seriesDone, Icon: CheckCircle2, variant: 'done' },
        { id: 'favorites', label: 'Favorites', count: categorized.counts.seriesFav, Icon: Heart, isFav: true }
    ], [categorized.counts]);

    const isSearching = Boolean(librarySearch.trim());
    const moviesNoMatches = isSearching && (
        (moviesFilter === 'all' && categorized.unwatchedMovies.length === 0 && categorized.watchedMovies.length === 0)
        || (moviesFilter === 'unwatched' && categorized.unwatchedMovies.length === 0)
        || (moviesFilter === 'watched' && categorized.watchedMovies.length === 0)
        || (moviesFilter === 'favorites' && categorized.favoriteMovies.length === 0)
    );
    const seriesNoMatches = isSearching && (
        (seriesFilter === 'all' && categorized.watchingSeries.length === 0 && categorized.planToWatchSeries.length === 0 && categorized.completedSeries.length === 0)
        || (seriesFilter === 'watching' && categorized.watchingSeries.length === 0)
        || (seriesFilter === 'plan' && categorized.planToWatchSeries.length === 0)
        || (seriesFilter === 'completed' && categorized.completedSeries.length === 0)
        || (seriesFilter === 'favorites' && categorized.favoriteSeries.length === 0)
    );

    const renderLoadingGrid = () => (
        <div className="item-grid" aria-busy="true" aria-label="Loading library">
            {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="discover-skeleton-card" aria-hidden="true">
                    <div className="skeleton-poster" />
                    <div className="skeleton-title" />
                    <div className="skeleton-meta" />
                </div>
            ))}
        </div>
    );

    return (
        <div className="app-shell">
            <Header
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                setShowAuthModal={openAuthModal}
                isDarkMode={isDarkMode}
                setIsDarkMode={setIsDarkMode}
            />

            <main id="main-content" className="wrap main-content">
                <SearchBar onSelect={handleSelectSearchItem} onRequireAuth={openAuthModal} />

                {authLoading ? (
                    <div className="auth-loading-shell">{renderLoadingGrid()}</div>
                ) : !user ? (
                    <>
                        <section className="landing-hero" aria-labelledby="hero-heading">
                            <div className="landing-hero-copy">
                                <h1 id="hero-heading">Track movies and series in one quiet library.</h1>
                                <p className="landing-hero-lead">
                                    Save what to watch next, step through TV episodes with one tap, and check streaming platforms across your devices.
                                </p>
                                <div className="landing-hero-actions">
                                    <button type="button" className="btn btn--primary btn--lg" onClick={openAuthModal}>
                                        Sign in to start tracking
                                    </button>
                                    <a href="#trending-preview" className="btn btn--secondary btn--lg">
                                        Browse trending
                                    </a>
                                </div>
                            </div>
                            <dl className="landing-facts">
                                <div>
                                    <dt>Sync</dt>
                                    <dd>Cloud-backed watchlist across desktop and phone</dd>
                                </div>
                                <div>
                                    <dt>Episodes</dt>
                                    <dd>Per-season counters with remaining runtime</dd>
                                </div>
                                <div>
                                    <dt>Backup</dt>
                                    <dd>One-click JSON backup and standalone HTML export</dd>
                                </div>
                            </dl>
                        </section>

                        <div id="trending-preview">
                            <DiscoverRow
                                onSelect={handleSelectSearchItem}
                                onRequireAuth={openAuthModal}
                                compact
                            />
                        </div>
                    </>
                ) : (
                    <>
                        {activeTab !== 'discover' && (
                            <StatsBar movies={watchlist.movies} series={watchlist.series} />
                        )}

                        {/* MOVIES PANEL */}
                        <section
                            id="panel-movies"
                            role="tabpanel"
                            aria-labelledby="nav-tab-movies"
                            className={`bucket-list ${activeTab === 'movies' ? 'active' : ''}`}
                            hidden={activeTab !== 'movies'}
                        >
                            {watchlistLoading && watchlist.movies.length === 0 ? (
                                renderLoadingGrid()
                            ) : watchlist.movies.length === 0 ? (
                                <div className="empty-library-view">
                                    <Film size={36} className="empty-cat-icon" aria-hidden="true" />
                                    <h2>Your movie library is empty</h2>
                                    <p className="empty-msg">Search above to add movies or explore what is trending this week.</p>
                                    <button type="button" className="btn btn--primary" onClick={() => setActiveTab('discover')}>
                                        <Compass size={16} aria-hidden="true" /> Explore Discover
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <LibraryToolbar
                                        filters={movieFilters}
                                        activeFilter={moviesFilter}
                                        onFilterChange={setMoviesFilter}
                                        searchPlaceholder="Filter movies..."
                                        librarySearch={librarySearch}
                                        onSearchChange={setLibrarySearch}
                                        sortBy={sortBy}
                                        onSortChange={setSortBy}
                                        sortLabel="Sort movies"
                                        showExportMenu={showExportMenu}
                                        setShowExportMenu={setShowExportMenu}
                                        onExportHtml={exportInteractiveHtml}
                                        onExportJson={exportJsonBackup}
                                        onTriggerImport={handleTriggerImport}
                                    />

                                    {moviesNoMatches ? (
                                        <div className="empty-library-view">
                                            <p className="empty-msg">No movies matched &ldquo;{librarySearch.trim()}&rdquo;.</p>
                                            <button type="button" className="btn btn--secondary" onClick={() => setLibrarySearch('')}>
                                                Clear filter
                                            </button>
                                        </div>
                                    ) : (
                                        <>
                                            {moviesFilter === 'favorites' && (
                                                <div className="list-category">
                                                    <div className="category-header">
                                                        <h2>Favorite movies</h2>
                                                        <span className="count-label mono-num">{categorized.favoriteMovies.length}</span>
                                                    </div>
                                                    {categorized.favoriteMovies.length === 0 ? (
                                                        <p className="empty-msg">No favorite movies yet. Tap the heart icon on any card.</p>
                                                    ) : (
                                                        <div className="item-grid">
                                                            {categorized.favoriteMovies.map(movie => (
                                                                <GridItem key={movie.id} item={movie} type="movie" onClick={handleGridItemClick} />
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {(moviesFilter === 'all' || moviesFilter === 'unwatched') && (moviesFilter === 'unwatched' || categorized.unwatchedMovies.length > 0) && (
                                                <div className="list-category list-category--queued">
                                                    <div className="category-header category-header--queued">
                                                        <div className="category-heading-group">
                                                            <span className="section-state-dot section-state-dot--queued" aria-hidden="true" />
                                                            <h2>To watch</h2>
                                                            <span className="section-state-hint">Up next</span>
                                                        </div>
                                                        <span className="count-label mono-num">{categorized.unwatchedMovies.length}</span>
                                                    </div>
                                                    {categorized.unwatchedMovies.length === 0 ? (
                                                        <p className="empty-msg">No unwatched movies in your queue.</p>
                                                    ) : (
                                                        <div className="item-grid">
                                                            {categorized.unwatchedMovies.map(movie => (
                                                                <GridItem key={movie.id} item={movie} type="movie" onClick={handleGridItemClick} />
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {(moviesFilter === 'all' || moviesFilter === 'watched') && (moviesFilter === 'watched' || categorized.watchedMovies.length > 0) && (
                                                <div className="list-category list-category--done">
                                                    <div className="category-header category-header--done">
                                                        <div className="category-heading-group">
                                                            <CheckCircle2 size={16} className="section-state-icon section-state-icon--done" aria-hidden="true" />
                                                            <h2>Watched movies</h2>
                                                            <span className="section-state-hint">Finished</span>
                                                        </div>
                                                        <span className="count-label mono-num">{categorized.watchedMovies.length}</span>
                                                    </div>
                                                    {categorized.watchedMovies.length === 0 ? (
                                                        <p className="empty-msg">No watched movies yet.</p>
                                                    ) : (
                                                        <div className="item-grid">
                                                            {categorized.watchedMovies.map(movie => (
                                                                <GridItem key={movie.id} item={movie} type="movie" onClick={handleGridItemClick} />
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </>
                            )}
                        </section>

                        {/* SERIES PANEL */}
                        <section
                            id="panel-series"
                            role="tabpanel"
                            aria-labelledby="nav-tab-series"
                            className={`bucket-list ${activeTab === 'series' ? 'active' : ''}`}
                            hidden={activeTab !== 'series'}
                        >
                            {watchlistLoading && watchlist.series.length === 0 ? (
                                renderLoadingGrid()
                            ) : watchlist.series.length === 0 ? (
                                <div className="empty-library-view">
                                    <Tv size={36} className="empty-cat-icon" aria-hidden="true" />
                                    <h2>Your series tracker is empty</h2>
                                    <p className="empty-msg">Search above to add TV shows and log episode progress.</p>
                                    <button type="button" className="btn btn--primary" onClick={() => setActiveTab('discover')}>
                                        <Compass size={16} aria-hidden="true" /> Explore Discover
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <LibraryToolbar
                                        filters={seriesFilters}
                                        activeFilter={seriesFilter}
                                        onFilterChange={setSeriesFilter}
                                        searchPlaceholder="Filter series..."
                                        librarySearch={librarySearch}
                                        onSearchChange={setLibrarySearch}
                                        sortBy={sortBy}
                                        onSortChange={setSortBy}
                                        sortLabel="Sort series"
                                        showExportMenu={showExportMenu}
                                        setShowExportMenu={setShowExportMenu}
                                        onExportHtml={exportInteractiveHtml}
                                        onExportJson={exportJsonBackup}
                                        onTriggerImport={handleTriggerImport}
                                    />

                                    {seriesNoMatches ? (
                                        <div className="empty-library-view">
                                            <p className="empty-msg">No series matched &ldquo;{librarySearch.trim()}&rdquo;.</p>
                                            <button type="button" className="btn btn--secondary" onClick={() => setLibrarySearch('')}>
                                                Clear filter
                                            </button>
                                        </div>
                                    ) : (
                                        <>
                                            {seriesFilter === 'favorites' && (
                                                <div className="list-category">
                                                    <div className="category-header">
                                                        <h2>Favorite series</h2>
                                                        <span className="count-label mono-num">{categorized.favoriteSeries.length}</span>
                                                    </div>
                                                    {categorized.favoriteSeries.length === 0 ? (
                                                        <p className="empty-msg">No favorite series yet. Tap the heart icon on any card.</p>
                                                    ) : (
                                                        <div className="watching-cards-grid">
                                                            {categorized.favoriteSeries.map(series => (
                                                                <SeriesProgressCard key={series.id} item={series} onClick={handleGridItemClick} />
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {(seriesFilter === 'all' || seriesFilter === 'watching') && (
                                                <div className="list-category list-category--watching">
                                                    <div className="category-header category-header--watching">
                                                        <div className="category-heading-group">
                                                            <PlayCircle size={16} className="section-state-icon section-state-icon--watching" aria-hidden="true" />
                                                            <h2>Currently watching</h2>
                                                            <span className="section-state-hint">In progress</span>
                                                        </div>
                                                        <span className="count-label mono-num">{categorized.watchingSeries.length}</span>
                                                    </div>
                                                    {categorized.watchingSeries.length === 0 ? (
                                                        <div className="empty-inline-box">
                                                            <p>No active series right now.</p>
                                                            <span>Open any show and bump the episode counter to start tracking it here.</span>
                                                        </div>
                                                    ) : (
                                                        <div className="watching-cards-grid">
                                                            {categorized.watchingSeries.map(series => (
                                                                <SeriesProgressCard key={series.id} item={series} onClick={handleGridItemClick} />
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {(seriesFilter === 'all' || seriesFilter === 'plan') && (seriesFilter === 'plan' || categorized.planToWatchSeries.length > 0) && (
                                                <div className="list-category list-category--queued">
                                                    <div className="category-header category-header--queued">
                                                        <div className="category-heading-group">
                                                            <span className="section-state-dot section-state-dot--queued" aria-hidden="true" />
                                                            <h2>Plan to watch</h2>
                                                            <span className="section-state-hint">Up next</span>
                                                        </div>
                                                        <span className="count-label mono-num">{categorized.planToWatchSeries.length}</span>
                                                    </div>
                                                    {categorized.planToWatchSeries.length === 0 ? (
                                                        <p className="empty-msg">No series in your plan-to-watch queue.</p>
                                                    ) : (
                                                        <div className="item-grid">
                                                            {categorized.planToWatchSeries.map(series => (
                                                                <GridItem key={series.id} item={series} type="series" onClick={handleGridItemClick} />
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {(seriesFilter === 'all' || seriesFilter === 'completed') && (seriesFilter === 'completed' || categorized.completedSeries.length > 0) && (
                                                <div className="list-category list-category--done">
                                                    <div className="category-header category-header--done">
                                                        <div className="category-heading-group">
                                                            <CheckCircle2 size={16} className="section-state-icon section-state-icon--done" aria-hidden="true" />
                                                            <h2>Completed series</h2>
                                                            <span className="section-state-hint">Finished</span>
                                                        </div>
                                                        <span className="count-label mono-num">{categorized.completedSeries.length}</span>
                                                    </div>
                                                    {categorized.completedSeries.length === 0 ? (
                                                        <p className="empty-msg">No completed series yet.</p>
                                                    ) : (
                                                        <div className="item-grid">
                                                            {categorized.completedSeries.map(series => (
                                                                <GridItem key={series.id} item={series} type="series" onClick={handleGridItemClick} />
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </>
                            )}
                        </section>

                        {/* DISCOVER PANEL */}
                        <section
                            id="panel-discover"
                            role="tabpanel"
                            aria-labelledby="nav-tab-discover"
                            className={`bucket-list ${activeTab === 'discover' ? 'active' : ''}`}
                            hidden={activeTab !== 'discover'}
                        >
                            {activeTab === 'discover' && (
                                <DiscoverRow onSelect={handleSelectSearchItem} onRequireAuth={openAuthModal} />
                            )}
                        </section>
                    </>
                )}
            </main>

            <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                style={{ display: 'none' }}
                onChange={handleFileImport}
            />

            {user && <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} />}
            <Toaster />

            <DetailModal
                show={showDetailModal}
                data={detailData}
                type={detailType}
                onClose={handleCloseDetail}
                onRequireAuth={openAuthModal}
            />
            <Suspense fallback={null}>
                <AuthModal show={showAuthModal} onClose={handleCloseAuth} />
                <ConfirmModal
                    show={deleteModalState?.show}
                    item={deleteModalState?.item}
                    type={deleteModalState?.type}
                    onConfirm={confirmDelete}
                    onCancel={cancelDelete}
                />
            </Suspense>
        </div>
    );
}

export default App;

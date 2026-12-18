import React, { useEffect, useState, useRef, useCallback, memo } from 'react';
import { Star, Plus, Check, TrendingUp, Trophy, RotateCcw, Film, Tv } from 'lucide-react';
import { tmdb, getPosterUrl, handleImageError, getYear } from '../services/tmdb';
import { useWatchlist } from '../contexts/WatchlistContext';
import { useAuth } from '../contexts/AuthContext';

const CATEGORIES = [
    { id: 'all', label: 'Trending', Icon: TrendingUp },
    { id: 'movies', label: 'Movies', Icon: Film },
    { id: 'tv', label: 'Series', Icon: Tv },
    { id: 'top_rated', label: 'Top rated', Icon: Trophy }
];

const DiscoverRow = memo(({ onSelect, onRequireAuth, compact = false }) => {
    const { watchlist, addToWatchlist } = useWatchlist();
    const { user } = useAuth();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [category, setCategory] = useState('all');
    const [reloadTick, setReloadTick] = useState(0);
    const hoverTimerRef = useRef(null);

    useEffect(() => () => clearTimeout(hoverTimerRef.current), []);

    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError(false);

        (async () => {
            try {
                let data;
                const opts = { signal: controller.signal };
                if (category === 'top_rated') {
                    data = await tmdb.topRated('movie', opts);
                } else if (category === 'movies') {
                    data = await tmdb.trending('movie', 'week', opts);
                } else if (category === 'tv') {
                    data = await tmdb.trending('tv', 'week', opts);
                } else {
                    data = await tmdb.trending('all', 'week', opts);
                }

                if (controller.signal.aborted) return;

                if (!data?.results) {
                    setItems([]);
                    setError(true);
                    return;
                }

                const defaultMediaType = category === 'tv' ? 'tv' : 'movie';
                const rawList = data.results
                    .map(r => ({ ...r, media_type: r.media_type || defaultMediaType }))
                    .filter(r => (r.media_type === 'movie' || r.media_type === 'tv') && r.poster_path)
                    .slice(0, compact ? 12 : 19);

                setItems(rawList);
            } catch {
                if (!controller.signal.aborted) {
                    setItems([]);
                    setError(true);
                }
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        })();

        return () => controller.abort();
    }, [category, reloadTick, compact]);

    const getLibraryEntry = useCallback((item) => {
        if (!user || !item) return null;
        const list = item.media_type === 'tv' ? watchlist.series : watchlist.movies;
        return list.find(i => String(i.id) === String(item.id)) || null;
    }, [user, watchlist]);

    const getEntryState = (entry, mediaType) => {
        if (!entry) return null;
        if (entry.watched || (mediaType === 'tv' && entry.status === 'completed')) return 'done';
        if (mediaType === 'tv' && (entry.status === 'watching' || Number(entry.currentEpisode) > 0)) return 'watching';
        return 'queued';
    };

    const handleQuickAdd = async (e, item) => {
        e.stopPropagation();
        if (!user) {
            onRequireAuth?.();
            return;
        }
        const type = item.media_type === 'tv' ? 'series' : 'movie';
        const cached = tmdb.getCachedDetails(item.id, type);
        await addToWatchlist(cached ? { ...item, ...cached } : item, type, 'plan_to_watch');
    };

    const schedulePrefetch = (item) => {
        clearTimeout(hoverTimerRef.current);
        if (!item?.id) return;
        const type = item.media_type === 'tv' ? 'series' : 'movie';
        hoverTimerRef.current = setTimeout(() => {
            tmdb.getDetails(item.id, type);
        }, 100);
    };

    const featured = !compact && !loading && items.length > 0 ? items[0] : null;
    const gridItems = featured ? items.slice(1) : items;
    const featuredEntry = featured ? getLibraryEntry(featured) : null;
    const featuredState = featured ? getEntryState(featuredEntry, featured.media_type) : null;

    return (
        <section className="discover-section" aria-label="Discover movies and series">
            <div className="discover-header">
                <div className="discover-title-block">
                    <h2>{compact ? 'Trending this week' : 'Discover'}</h2>
                    <p className="discover-subtitle">
                        {compact ? 'Popular picks from TMDb right now.' : 'Popular and top-rated releases from TMDb.'}
                    </p>
                </div>

                <div className="sub-filters-container" role="group" aria-label="Discover categories">
                    {CATEGORIES.map(({ id, label, Icon }) => {
                        const isActive = category === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                className={`sub-filter-pill ${isActive ? 'active' : ''}`}
                                onClick={() => setCategory(id)}
                                aria-pressed={isActive}
                            >
                                <Icon size={13} aria-hidden="true" />
                                <span>{label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {error && !loading ? (
                <div className="empty-library-view">
                    <p className="empty-msg">Could not load titles from TMDb right now.</p>
                    <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={() => setReloadTick((t) => t + 1)}
                    >
                        <RotateCcw size={15} aria-hidden="true" /> Try again
                    </button>
                </div>
            ) : (
                <>
                    {featured && (
                        <article
                            className="discover-spotlight"
                            onMouseEnter={() => schedulePrefetch(featured)}
                            onMouseLeave={() => clearTimeout(hoverTimerRef.current)}
                        >
                            <div className="discover-spotlight-media" aria-hidden="true">
                                <img
                                    src={getPosterUrl(featured.backdrop_path || featured.poster_path, 'w1280')}
                                    alt=""
                                    decoding="async"
                                    onError={handleImageError}
                                />
                                <div className="discover-spotlight-fade" />
                            </div>

                            <div className="discover-spotlight-content">
                                <div className="discover-spotlight-meta mono-num">
                                    <span>{featured.media_type === 'tv' ? 'Series' : 'Movie'}</span>
                                    {getYear(featured) && <span>· {getYear(featured)}</span>}
                                    {Number(featured.vote_average) > 0 && (
                                        <span className="spotlight-rating">
                                            · <Star size={12} fill="currentColor" aria-hidden="true" /> {Number(featured.vote_average).toFixed(1)}
                                        </span>
                                    )}
                                </div>
                                <h3>{featured.title || featured.name}</h3>
                                {featured.overview && (
                                    <p className="discover-spotlight-overview">{featured.overview}</p>
                                )}
                                <div className="discover-spotlight-actions">
                                    {featuredState ? (
                                        <span className={`btn btn--secondary btn--static spotlight-state--${featuredState}`}>
                                            <Check size={15} aria-hidden="true" />
                                            {featuredState === 'done' ? 'Watched' : (featuredState === 'watching' ? `Watching · S${featuredEntry.currentSeason || 1} E${featuredEntry.currentEpisode || 0}` : 'In queue')}
                                        </span>
                                    ) : (
                                        <button
                                            type="button"
                                            className="btn btn--primary"
                                            onClick={(e) => handleQuickAdd(e, featured)}
                                        >
                                            <Plus size={15} aria-hidden="true" /> Add to library
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className="btn btn--secondary"
                                        onClick={() => onSelect(featured.id, featured.media_type === 'tv' ? 'series' : 'movie', featured)}
                                    >
                                        Open details
                                    </button>
                                </div>
                            </div>
                        </article>
                    )}

                    <div className="item-grid discover-grid">
                        {loading
                            ? Array.from({ length: compact ? 12 : 18 }).map((_, i) => (
                                <div key={i} className="discover-skeleton-card" aria-hidden="true">
                                    <div className="skeleton-poster" />
                                    <div className="skeleton-title" />
                                    <div className="skeleton-meta" />
                                </div>
                            ))
                            : gridItems.map((item) => {
                                const entry = getLibraryEntry(item);
                                const entryState = getEntryState(entry, item.media_type);
                                const inList = Boolean(entry);
                                const ratingNum = Number(item.vote_average);
                                const rating = Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum.toFixed(1) : null;
                                const year = getYear(item);
                                const title = item.title || item.name || 'Untitled';
                                const type = item.media_type === 'tv' ? 'series' : 'movie';

                                return (
                                    <article
                                        key={`${item.media_type}-${item.id}`}
                                        className={`grid-item discover-card${entryState ? ` grid-item--${entryState}` : ''}`}
                                        data-state={entryState || undefined}
                                        onClick={() => onSelect(item.id, type, item)}
                                        onMouseEnter={() => schedulePrefetch(item)}
                                        onMouseLeave={() => clearTimeout(hoverTimerRef.current)}
                                    >
                                        <button
                                            type="button"
                                            className="card-cover-btn"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onSelect(item.id, type, item);
                                            }}
                                            aria-label={`Open details for ${title}`}
                                        />
                                        <div className="poster-frame">
                                            <img
                                                src={getPosterUrl(item.poster_path, 'w500')}
                                                alt={title}
                                                loading="lazy"
                                                decoding="async"
                                                onError={handleImageError}
                                            />
                                            {rating && (
                                                <div className="grid-rating-badge mono-num" aria-label={`Rated ${rating} out of 10`}>
                                                    <Star size={10} fill="currentColor" aria-hidden="true" />
                                                    <span>{rating}</span>
                                                </div>
                                            )}
                                            <button
                                                type="button"
                                                className={`discover-quick-add${entryState ? ` added state--${entryState}` : ''}`}
                                                onClick={(e) => handleQuickAdd(e, item)}
                                                title={entryState === 'done' ? 'Already watched' : (entryState === 'watching' ? 'Currently watching' : (inList ? 'In your queue' : 'Add to library'))}
                                                aria-label={inList ? `${title} is in your library` : `Add ${title} to library`}
                                            >
                                                {inList ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                                            </button>
                                            {entryState === 'done' && (
                                                <>
                                                    <div className="grid-item-badge state-badge--done">
                                                        <Check size={11} strokeWidth={2.5} aria-hidden="true" />
                                                        <span>{type === 'series' ? 'Done' : 'Watched'}</span>
                                                    </div>
                                                    <div className="poster-state-rail poster-state-rail--done" aria-hidden="true">
                                                        <div className="poster-state-rail-fill" style={{ width: '100%' }} />
                                                    </div>
                                                </>
                                            )}
                                            {entryState === 'watching' && (
                                                <div className="grid-item-badge state-badge--watching mono-num">
                                                    <span>S{entry.currentSeason || 1}·E{entry.currentEpisode || 0}</span>
                                                </div>
                                            )}
                                            {entryState === 'queued' && (
                                                <div className="grid-item-badge state-badge--queued">
                                                    <span>To watch</span>
                                                </div>
                                            )}
                                        </div>
                                        <div className="item-content">
                                            <div className="item-details">
                                                <h3 className="item-title" title={title}>{title}</h3>
                                                <div className="item-meta mono-num">
                                                    <span>{year || 'N/A'}</span>
                                                    <span> · {item.media_type === 'tv' ? 'Series' : 'Movie'}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                    </div>
                </>
            )}
        </section>
    );
});

DiscoverRow.displayName = 'DiscoverRow';

export default DiscoverRow;

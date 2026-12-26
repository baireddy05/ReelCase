import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { tmdb, getPosterUrl, handleImageError } from '../services/tmdb';
import { omdb, isShowEnded } from '../services/omdb';
import {
    RATING_TIERS,
    computeShowRatingStats,
    isEpisodeWatched,
    formatAirDate,
    formatVoteCount
} from '../utils/episodeRatings';
import {
    Grid3X3,
    List,
    ArrowLeftRight,
    Trophy,
    Check,
    X,
    RefreshCw,
    ExternalLink,
    Calendar,
    Clock,
    Star,
    TrendingUp,
    TrendingDown
} from 'lucide-react';

const RATING_SOURCE_KEY = 'reelcase:rating-source';

const readPreferredSource = () => {
    try {
        const stored = typeof window !== 'undefined' ? window.localStorage.getItem(RATING_SOURCE_KEY) : null;
        return stored === 'tmdb' ? 'tmdb' : 'imdb';
    } catch {
        return 'imdb';
    }
};

const getOmdbNotice = (errorCode) => {
    if (errorCode === 'unconfigured') {
        return 'Add OMDB_API_KEY in Vercel or .env.local to enable IMDb ratings — showing TMDb for now.';
    }
    if (errorCode === 'auth') {
        return 'OMDb rejected the API key — showing TMDb ratings instead.';
    }
    if (errorCode === 'rate_limit') {
        return 'OMDb daily quota reached — showing TMDb ratings instead.';
    }
    return '';
};

const EpisodeRatingsGraph = ({
    tvId,
    showTitle,
    imdbId,
    showStatus,
    regularSeasons = [],
    progressState,
    onMarkWatchedThrough
}) => {
    const [tmdbSeasonsData, setTmdbSeasonsData] = useState({});
    const [omdbSeasonsData, setOmdbSeasonsData] = useState({});
    const [isTmdbLoading, setIsTmdbLoading] = useState(false);
    const [isOmdbLoading, setIsOmdbLoading] = useState(false);
    const [tmdbFailedSeasons, setTmdbFailedSeasons] = useState([]);
    const [omdbFailedSeasons, setOmdbFailedSeasons] = useState([]);
    const [omdbErrorCode, setOmdbErrorCode] = useState(() => omdb.getSessionError());
    const [preferredSource, setPreferredSource] = useState(readPreferredSource);
    const [viewMode, setViewMode] = useState('grid');
    const [inverted, setInverted] = useState(false);
    const [activeTier, setActiveTier] = useState(null);
    const [listSeasonFilter, setListSeasonFilter] = useState('all');
    const [hoveredEp, setHoveredEp] = useState(null);
    const [selectedKey, setSelectedKey] = useState(null);
    const [retryNonce, setRetryNonce] = useState(0);
    const [omdbRetryNonce, setOmdbRetryNonce] = useState(0);
    const inspectorRef = useRef(null);

    const seasonsKey = useMemo(
        () => regularSeasons.map(s => `${s.season_number}:${s.episode_count || 0}`).join(','),
        [regularSeasons]
    );

    const seasonNumbers = useMemo(() => {
        if (!seasonsKey) return [];
        return seasonsKey
            .split(',')
            .map(pair => Number(pair.split(':')[0]))
            .filter(n => Number.isFinite(n) && n > 0);
    }, [seasonsKey]);

    const ended = useMemo(() => isShowEnded(showStatus), [showStatus]);
    const validImdbId = Boolean(imdbId && /^tt\d{6,10}$/.test(imdbId));
    const effectiveSource = (preferredSource === 'imdb' && validImdbId && !omdbErrorCode) ? 'imdb' : 'tmdb';
    const isLoading = effectiveSource === 'imdb' ? isOmdbLoading : isTmdbLoading;
    const failedSeasons = effectiveSource === 'imdb' ? omdbFailedSeasons : tmdbFailedSeasons;
    const sourceLabel = effectiveSource === 'imdb' ? 'IMDb' : 'TMDb';

    const prevTvIdRef = useRef(tvId);
    const prevImdbIdRef = useRef(imdbId);

    // Reset UI selection and fetch/hydrate TMDb season details (metadata + TMDb ratings)
    useEffect(() => {
        const switchedShow = prevTvIdRef.current !== tvId;
        prevTvIdRef.current = tvId;

        if (switchedShow) {
            setActiveTier(null);
            setHoveredEp(null);
            setSelectedKey(null);
            setListSeasonFilter('all');
            setInverted(false);
            setTmdbFailedSeasons([]);
            setOmdbFailedSeasons([]);
            setOmdbSeasonsData({});
            setRetryNonce(0);
            setOmdbRetryNonce(0);
        }

        if (!tvId || seasonNumbers.length === 0) {
            setTmdbSeasonsData({});
            setIsTmdbLoading(false);
            return undefined;
        }

        let cancelled = false;
        const cachedNow = {};
        const missing = [];
        for (const sNum of seasonNumbers) {
            const cached = tmdb.getCachedSeasonDetails(tvId, sNum);
            if (cached) {
                cachedNow[sNum] = cached;
            } else {
                missing.push(sNum);
            }
        }

        if (switchedShow) {
            setTmdbSeasonsData(cachedNow);
        } else if (Object.keys(cachedNow).length > 0) {
            setTmdbSeasonsData(prev => {
                let changed = false;
                for (const key of Object.keys(cachedNow)) {
                    if (prev[key] !== cachedNow[key]) {
                        changed = true;
                        break;
                    }
                }
                return changed ? { ...prev, ...cachedNow } : prev;
            });
        }

        if (missing.length === 0) {
            setIsTmdbLoading(false);
            setTmdbFailedSeasons([]);
            return undefined;
        }

        setIsTmdbLoading(true);
        setTmdbFailedSeasons([]);

        tmdb.getSeasonsBatch(tvId, missing, {
            concurrency: 5,
            isCancelled: () => cancelled,
            onSeasonLoaded: (chunk) => {
                if (cancelled) return;
                setTmdbSeasonsData(prev => ({ ...prev, ...chunk }));
            }
        }).then(({ failed }) => {
            if (cancelled) return;
            setTmdbFailedSeasons(failed);
            setIsTmdbLoading(false);
        });

        return () => { cancelled = true; };
    }, [tvId, seasonNumbers, retryNonce]);

    // Fetch/hydrate OMDb IMDb episode ratings only when IMDb source is desired and available
    useEffect(() => {
        const switchedImdb = prevImdbIdRef.current !== imdbId;
        prevImdbIdRef.current = imdbId;

        if (!validImdbId || seasonNumbers.length === 0 || preferredSource !== 'imdb') {
            if (switchedImdb) setOmdbSeasonsData({});
            setIsOmdbLoading(false);
            return undefined;
        }

        const existingErr = omdb.getSessionError();
        if (existingErr) {
            setOmdbErrorCode(existingErr);
            setIsOmdbLoading(false);
            return undefined;
        }

        let cancelled = false;
        const cachedNow = {};
        const missing = [];
        for (const sNum of seasonNumbers) {
            const cached = omdb.getCachedSeason(imdbId, sNum);
            if (cached !== undefined) {
                cachedNow[sNum] = cached; // may be null for confirmed not-found seasons
            } else {
                missing.push(sNum);
            }
        }

        if (switchedImdb) {
            setOmdbSeasonsData(cachedNow);
        } else if (Object.keys(cachedNow).length > 0) {
            setOmdbSeasonsData(prev => {
                let changed = false;
                for (const key of Object.keys(cachedNow)) {
                    if (prev[key] !== cachedNow[key]) {
                        changed = true;
                        break;
                    }
                }
                return changed ? { ...prev, ...cachedNow } : prev;
            });
        }

        if (missing.length === 0) {
            setIsOmdbLoading(false);
            setOmdbFailedSeasons([]);
            return undefined;
        }

        setIsOmdbLoading(true);
        setOmdbFailedSeasons([]);

        omdb.getSeasonsBatch(imdbId, missing, {
            isEnded: ended,
            concurrency: 4,
            isCancelled: () => cancelled,
            onSeasonLoaded: (chunk) => {
                if (cancelled) return;
                setOmdbSeasonsData(prev => ({ ...prev, ...chunk }));
            }
        }).then(({ failed, errorCode }) => {
            if (cancelled) return;
            if (errorCode) {
                setOmdbErrorCode(errorCode);
                setOmdbFailedSeasons([]);
            } else {
                setOmdbFailedSeasons(failed);
            }
            setIsOmdbLoading(false);
        });

        return () => { cancelled = true; };
    }, [imdbId, validImdbId, seasonNumbers, preferredSource, ended, omdbRetryNonce]);

    const stats = useMemo(
        () => computeShowRatingStats(regularSeasons, tmdbSeasonsData, omdbSeasonsData, effectiveSource),
        [regularSeasons, tmdbSeasonsData, omdbSeasonsData, effectiveSource]
    );

    const loadedSeasonCount = useMemo(
        () => stats.seasons.filter(s => s.loaded).length,
        [stats.seasons]
    );

    const selectedEpisode = useMemo(() => {
        if (!selectedKey) return null;
        for (const s of stats.seasons) {
            const found = s.episodeByNumber.get(selectedKey.episode);
            if (found && s.season_number === selectedKey.season) return found;
            if (s.season_number === selectedKey.season) {
                return s.episodes.find(ep => ep.episode_number === selectedKey.episode) || null;
            }
        }
        return null;
    }, [selectedKey, stats.seasons]);

    const isSingleSeason = stats.seasons.length === 1;
    const activePreviewEp = hoveredEp || selectedEpisode;

    const handleSelectEpisode = useCallback((ep, { scrollToInspector = false } = {}) => {
        if (!ep) return;
        setSelectedKey(prev => {
            if (prev && prev.season === ep.season_number && prev.episode === ep.episode_number) {
                return null;
            }
            return { season: ep.season_number, episode: ep.episode_number };
        });
        if (scrollToInspector) {
            requestAnimationFrame(() => {
                inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
        }
    }, []);

    const handleToggleTier = useCallback((tierKey) => {
        setActiveTier(prev => (prev === tierKey ? null : tierKey));
    }, []);

    const handleRetryFailed = useCallback(() => {
        if (effectiveSource === 'imdb') {
            omdb.resetSessionError();
            setOmdbErrorCode(null);
            setOmdbRetryNonce(n => n + 1);
        } else {
            setRetryNonce(n => n + 1);
        }
    }, [effectiveSource]);

    const handleSourceChange = useCallback((nextSource) => {
        setPreferredSource(nextSource);
        setActiveTier(null);
        try {
            window.localStorage.setItem(RATING_SOURCE_KEY, nextSource);
        } catch {
            // Ignore storage errors
        }
        if (nextSource === 'imdb' && omdb.getSessionError()) {
            omdb.resetSessionError();
            setOmdbErrorCode(null);
            setOmdbRetryNonce(n => n + 1);
        }
    }, []);

    const isCurrentProgress = useCallback((seasonNum, epNum) => (
        Boolean(progressState?.isInWatchlist)
        && !progressState?.isCompleted
        && Number(progressState?.currentSeason) === Number(seasonNum)
        && Number(progressState?.currentEpisode) === Number(epNum)
    ), [progressState]);

    const isWatched = useCallback((seasonNum, epNum) => (
        isEpisodeWatched(seasonNum, epNum, progressState)
    ), [progressState]);

    const filteredListEpisodes = useMemo(() => {
        const list = [];
        for (const s of stats.seasons) {
            if (listSeasonFilter !== 'all' && s.season_number !== listSeasonFilter) continue;
            for (const ep of s.episodes) {
                if (activeTier && ep.tier.key !== activeTier) continue;
                list.push(ep);
            }
        }
        return list;
    }, [stats.seasons, listSeasonFilter, activeTier]);

    const isCellDimmed = (ep) => Boolean(activeTier && ep.tier.key !== activeTier);
    const isCellSelected = (ep) => Boolean(
        selectedKey
        && selectedKey.season === ep.season_number
        && selectedKey.episode === ep.episode_number
    );

    const renderEpisodeCell = (ep, seasonLoaded, showLabelPrefix = false) => {
        if (!seasonLoaded && ep.placeholder) {
            return (
                <div
                    key={`skel-${ep.season_number}-${ep.episode_number}`}
                    className={`sg-cell sg-cell--skeleton${showLabelPrefix ? ' sg-cell--with-label' : ''}`}
                    aria-hidden="true"
                />
            );
        }

        const watched = isWatched(ep.season_number, ep.episode_number);
        const dimmed = isCellDimmed(ep);
        const selected = isCellSelected(ep);
        const ratingText = ep.rating !== null ? ep.rating.toFixed(1) : (ep.upcoming ? '·' : '?');
        const label = ep.rating !== null
            ? `Season ${ep.season_number}, Episode ${ep.episode_number}: ${ep.name}, rated ${ep.rating.toFixed(1)} out of 10 (${ep.tier.label})`
            : `Season ${ep.season_number}, Episode ${ep.episode_number}: ${ep.name}, ${ep.upcoming ? 'upcoming' : 'no rating yet'}`;

        return (
            <button
                key={`${ep.season_number}-${ep.episode_number}`}
                type="button"
                className={`sg-cell mono-num${showLabelPrefix ? ' sg-cell--with-label' : ''}${watched ? ' is-watched' : ''}${dimmed ? ' is-dimmed' : ''}${selected ? ' is-selected' : ''}${ep.upcoming ? ' is-upcoming' : ''}`}
                data-tier={ep.tier.key}
                title={`S${ep.season_number}E${ep.episode_number} · ${ep.name}${ep.rating !== null ? ` — ${ep.rating.toFixed(1)}/10 (${ep.tier.label})` : (ep.upcoming ? ' — Upcoming' : ' — Unrated')}`}
                aria-label={label}
                aria-pressed={selected}
                onMouseEnter={() => setHoveredEp(ep)}
                onMouseLeave={() => setHoveredEp(prev => (prev?.id === ep.id ? null : prev))}
                onFocus={() => setHoveredEp(ep)}
                onBlur={() => setHoveredEp(prev => (prev?.id === ep.id ? null : prev))}
                onClick={() => handleSelectEpisode(ep)}
            >
                {showLabelPrefix && <span className="sg-cell-ep-tag">E{ep.episode_number}</span>}
                <span className="sg-cell-score">{ratingText}</span>
                {watched && <span className="sg-cell-watched-dot" aria-hidden="true" />}
            </button>
        );
    };

    const renderAvgCell = (season) => {
        if (!season.loaded && season.avg === null) {
            return <div key={`avg-skel-${season.season_number}`} className="sg-cell sg-cell--avg sg-cell--skeleton" aria-hidden="true" />;
        }
        return (
            <div
                key={`avg-${season.season_number}`}
                className="sg-cell sg-cell--avg mono-num"
                data-tier={season.avgTier.key}
                title={`${season.name} average: ${season.avg !== null ? `${season.avg.toFixed(1)}/10 (${season.ratedCount} rated)` : 'Unrated'}`}
                aria-label={`${season.name} average ${season.avg !== null ? `${season.avg.toFixed(1)} out of 10` : 'unavailable'}`}
            >
                <span className="sg-cell-score">{season.avg !== null ? season.avg.toFixed(1) : '—'}</span>
            </div>
        );
    };

    if (regularSeasons.length === 0) {
        return null;
    }

    const encodedTvId = encodeURIComponent(tvId);
    const seriesGraphUrl = `https://seriesgraph.com/show/${encodedTvId}`;

    return (
        <section className="episode-ratings-section" aria-label="Episode ratings graph">
            <div className="sg-header">
                <div className="sg-title-group">
                    <div className="sg-title-row">
                        <h2>Episode ratings</h2>
                        {validImdbId ? (
                            <div className="sg-source-switch" role="group" aria-label="Rating source">
                                <button
                                    type="button"
                                    className={`sg-source-btn${effectiveSource === 'imdb' ? ' active' : ''}`}
                                    aria-pressed={effectiveSource === 'imdb'}
                                    onClick={() => handleSourceChange('imdb')}
                                    title="IMDb episode ratings via OMDb"
                                >
                                    IMDb
                                </button>
                                <button
                                    type="button"
                                    className={`sg-source-btn${effectiveSource === 'tmdb' ? ' active' : ''}`}
                                    aria-pressed={effectiveSource === 'tmdb'}
                                    onClick={() => handleSourceChange('tmdb')}
                                    title="TMDb episode ratings"
                                >
                                    TMDb
                                </button>
                            </div>
                        ) : (
                            <span className="sg-source-badge" title="Live per-episode ratings fetched from TMDb">
                                TMDb
                            </span>
                        )}
                        {isLoading && (
                            <span className="sg-loading-pill mono-num">
                                {loadedSeasonCount}/{stats.seasons.length} seasons
                            </span>
                        )}
                    </div>

                    <div className="sg-summary-line mono-num">
                        {stats.overallAvg !== null ? (
                            <>
                                <span className="sg-overall-chip" data-tier={stats.overallTier.key}>
                                    <Star size={11} fill="currentColor" aria-hidden="true" />
                                    {stats.overallAvg.toFixed(1)} avg
                                </span>
                                <span className="sg-summary-stat">
                                    {stats.ratedCount}/{stats.totalEpisodes} rated
                                </span>
                                {stats.totalVotes > 0 && (
                                    <>
                                        <span className="sg-summary-sep" aria-hidden="true">·</span>
                                        <span className="sg-summary-stat">
                                            {formatVoteCount(stats.totalVotes)}
                                        </span>
                                    </>
                                )}
                                {stats.highestEpisode && stats.lowestEpisode && stats.ratedCount >= 2 && (
                                    <>
                                        <span className="sg-summary-sep" aria-hidden="true">·</span>
                                        <span className="sg-summary-stat sg-summary-range" title={`Highest: S${stats.highestEpisode.season_number}E${stats.highestEpisode.episode_number} · ${stats.highestEpisode.name}`}>
                                            <TrendingUp size={12} aria-hidden="true" />
                                            {stats.highestEpisode.rating.toFixed(1)}
                                        </span>
                                        <span className="sg-summary-stat sg-summary-range" title={`Lowest: S${stats.lowestEpisode.season_number}E${stats.lowestEpisode.episode_number} · ${stats.lowestEpisode.name}`}>
                                            <TrendingDown size={12} aria-hidden="true" />
                                            {stats.lowestEpisode.rating.toFixed(1)}
                                        </span>
                                    </>
                                )}
                            </>
                        ) : (
                            <span className="sg-summary-stat">
                                {isLoading
                                    ? `Loading ${sourceLabel} episode ratings…`
                                    : `${stats.totalEpisodes} episodes · No ratings recorded on ${sourceLabel} yet`}
                            </span>
                        )}
                    </div>
                </div>

                <div className="sg-controls" role="group" aria-label="Ratings display controls">
                    <div className="sg-segmented">
                        <button
                            type="button"
                            className={`sg-toggle-btn${viewMode === 'grid' ? ' active' : ''}`}
                            onClick={() => setViewMode('grid')}
                            aria-pressed={viewMode === 'grid'}
                        >
                            <Grid3X3 size={14} aria-hidden="true" />
                            <span>Grid</span>
                        </button>
                        <button
                            type="button"
                            className={`sg-toggle-btn${viewMode === 'list' ? ' active' : ''}`}
                            onClick={() => setViewMode('list')}
                            aria-pressed={viewMode === 'list'}
                        >
                            <List size={14} aria-hidden="true" />
                            <span>List</span>
                        </button>
                    </div>

                    {viewMode === 'grid' && !isSingleSeason && (
                        <button
                            type="button"
                            className={`sg-toggle-btn sg-invert-btn${inverted ? ' active' : ''}`}
                            onClick={() => setInverted(prev => !prev)}
                            aria-pressed={inverted}
                            title="Swap seasons and episodes axes"
                        >
                            <ArrowLeftRight size={14} aria-hidden="true" />
                            <span>Inverted</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Interactive SeriesGraph Tier Legend */}
            <div className="sg-legend" role="group" aria-label="Filter episodes by rating tier">
                {RATING_TIERS.map(tier => {
                    const count = stats.tierCounts[tier.key] || 0;
                    const isActive = activeTier === tier.key;
                    return (
                        <button
                            key={tier.key}
                            type="button"
                            className={`sg-legend-item${isActive ? ' is-active' : ''}${count === 0 && !isLoading ? ' is-empty' : ''}`}
                            data-tier={tier.key}
                            aria-pressed={isActive}
                            title={`${tier.label} (${tier.range})${count > 0 ? ` — ${count} episode${count === 1 ? '' : 's'}. Click to highlight.` : ''}`}
                            onClick={() => handleToggleTier(tier.key)}
                        >
                            <span className="sg-legend-swatch" data-tier={tier.key} aria-hidden="true" />
                            <span className="sg-legend-label">{tier.label}</span>
                            {count > 0 && <span className="sg-legend-count mono-num">{count}</span>}
                        </button>
                    );
                })}
                {activeTier && (
                    <button
                        type="button"
                        className="sg-legend-clear"
                        onClick={() => setActiveTier(null)}
                    >
                        Clear filter
                    </button>
                )}
            </div>

            {preferredSource === 'imdb' && validImdbId && omdbErrorCode && (
                <div className="sg-notice-banner">
                    <span>{getOmdbNotice(omdbErrorCode)}</span>
                    <button
                        type="button"
                        className="sg-retry-btn"
                        onClick={() => handleSourceChange('imdb')}
                    >
                        <RefreshCw size={13} aria-hidden="true" />
                        Retry IMDb
                    </button>
                </div>
            )}

            {failedSeasons.length > 0 && (
                <div className="sg-error-banner">
                    <span>
                        Could not load {sourceLabel} {failedSeasons.length === 1 ? `Season ${failedSeasons[0]}` : `Seasons ${failedSeasons.join(', ')}`}.
                    </span>
                    <button type="button" className="sg-retry-btn" onClick={handleRetryFailed}>
                        <RefreshCw size={13} aria-hidden="true" />
                        Retry
                    </button>
                </div>
            )}

            {/* Fixed-height hover/focus preview bar (prevents CLS) */}
            {viewMode === 'grid' && (
                <div className="sg-preview-bar" aria-live="polite">
                    {activePreviewEp ? (
                        <div className="sg-preview-content">
                            <span className="sg-preview-code mono-num">
                                S{activePreviewEp.season_number}E{activePreviewEp.episode_number}
                            </span>
                            <span className="sg-preview-name">{activePreviewEp.name}</span>
                            {activePreviewEp.rating !== null ? (
                                <>
                                    <span className="sg-preview-score mono-num" data-tier={activePreviewEp.tier.key}>
                                        {activePreviewEp.rating.toFixed(1)}
                                    </span>
                                    <span className="sg-preview-meta mono-num">
                                        {activePreviewEp.tier.label}
                                        {activePreviewEp.vote_count > 0 ? ` · ${formatVoteCount(activePreviewEp.vote_count)}` : ''}
                                    </span>
                                </>
                            ) : (
                                <span className="sg-preview-meta">
                                    {activePreviewEp.upcoming ? 'Upcoming' : 'No rating yet'}
                                    {activePreviewEp.air_date ? ` · ${formatAirDate(activePreviewEp.air_date)}` : ''}
                                </span>
                            )}
                        </div>
                    ) : (
                        <span className="sg-preview-hint">
                            Hover or tap any episode tile to inspect details, synopsis, and progress.
                            {progressState?.isInWatchlist ? ' Dot marks watched episodes.' : ''}
                        </span>
                    )}
                </div>
            )}

            {/* Heatmap Grid View */}
            {viewMode === 'grid' && (
                isSingleSeason ? (
                    <div className="sg-single-season-wrap">
                        <div className="sg-single-season-meta">
                            <span className="sg-single-season-name">{stats.seasons[0].name}</span>
                            {stats.seasons[0].avg !== null && (
                                <span className="sg-single-season-avg mono-num" data-tier={stats.seasons[0].avgTier.key}>
                                    AVG {stats.seasons[0].avg.toFixed(1)}
                                </span>
                            )}
                        </div>
                        <div className="sg-single-season-grid">
                            {stats.seasons[0].episodes.map(ep => renderEpisodeCell(ep, stats.seasons[0].loaded, true))}
                        </div>
                    </div>
                ) : (
                    <div className="sg-scroll-frame">
                        {!inverted ? (
                            <table className="sg-table" role="grid" aria-label={`${showTitle || 'Series'} episode ratings by season`}>
                                <thead>
                                    <tr>
                                        <th scope="col" className="sg-corner-cell" aria-label="Episode" />
                                        {stats.seasons.map(s => (
                                            <th
                                                key={s.season_number}
                                                scope="col"
                                                className="sg-axis-head sg-axis-head--season mono-num"
                                                title={s.name}
                                            >
                                                S{s.season_number}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {Array.from({ length: stats.maxEpisodes }, (_, rowIdx) => {
                                        const epNum = rowIdx + 1;
                                        return (
                                            <tr key={epNum}>
                                                <th scope="row" className="sg-axis-head sg-axis-head--episode mono-num">
                                                    E{epNum}
                                                </th>
                                                {stats.seasons.map(s => {
                                                    const ep = s.episodes[rowIdx];
                                                    if (!ep) {
                                                        return <td key={`${s.season_number}-${epNum}`} className="sg-td sg-td--empty" />;
                                                    }
                                                    return (
                                                        <td key={`${s.season_number}-${epNum}`} className="sg-td">
                                                            {renderEpisodeCell(ep, s.loaded)}
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        );
                                    })}
                                </tbody>
                                <tfoot>
                                    <tr className="sg-avg-row">
                                        <th scope="row" className="sg-axis-head sg-axis-head--avg mono-num">
                                            AVG
                                        </th>
                                        {stats.seasons.map(s => (
                                            <td key={`avg-${s.season_number}`} className="sg-td">
                                                {renderAvgCell(s)}
                                            </td>
                                        ))}
                                    </tr>
                                </tfoot>
                            </table>
                        ) : (
                            <table className="sg-table sg-table--inverted" role="grid" aria-label={`${showTitle || 'Series'} episode ratings (inverted)`}>
                                <thead>
                                    <tr>
                                        <th scope="col" className="sg-corner-cell" aria-label="Season" />
                                        {Array.from({ length: stats.maxEpisodes }, (_, colIdx) => (
                                            <th
                                                key={colIdx + 1}
                                                scope="col"
                                                className="sg-axis-head sg-axis-head--ep-col mono-num"
                                            >
                                                E{colIdx + 1}
                                            </th>
                                        ))}
                                        <th scope="col" className="sg-axis-head sg-axis-head--avg-col mono-num">
                                            AVG
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {stats.seasons.map(s => (
                                        <tr key={s.season_number}>
                                            <th scope="row" className="sg-axis-head sg-axis-head--episode mono-num" title={s.name}>
                                                S{s.season_number}
                                            </th>
                                            {Array.from({ length: stats.maxEpisodes }, (_, colIdx) => {
                                                const ep = s.episodes[colIdx];
                                                if (!ep) {
                                                    return <td key={`${s.season_number}-${colIdx + 1}`} className="sg-td sg-td--empty" />;
                                                }
                                                return (
                                                    <td key={`${s.season_number}-${colIdx + 1}`} className="sg-td">
                                                        {renderEpisodeCell(ep, s.loaded)}
                                                    </td>
                                                );
                                            })}
                                            <td className="sg-td sg-td--avg-sticky">
                                                {renderAvgCell(s)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                )
            )}

            {/* List View */}
            {viewMode === 'list' && (
                <div className="sg-list-view">
                    {!isSingleSeason && (
                        <div className="sg-season-tabs" role="tablist" aria-label="Filter list by season">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={listSeasonFilter === 'all'}
                                className={`sg-season-tab${listSeasonFilter === 'all' ? ' active' : ''}`}
                                onClick={() => setListSeasonFilter('all')}
                            >
                                All ({stats.totalEpisodes})
                            </button>
                            {stats.seasons.map(s => (
                                <button
                                    key={s.season_number}
                                    type="button"
                                    role="tab"
                                    aria-selected={listSeasonFilter === s.season_number}
                                    className={`sg-season-tab mono-num${listSeasonFilter === s.season_number ? ' active' : ''}`}
                                    onClick={() => setListSeasonFilter(s.season_number)}
                                >
                                    <span>S{s.season_number}</span>
                                    {s.avg !== null && (
                                        <span className="sg-tab-avg" data-tier={s.avgTier.key}>
                                            {s.avg.toFixed(1)}
                                        </span>
                                    )}
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="sg-list-rows">
                        {filteredListEpisodes.length > 0 ? (
                            filteredListEpisodes.map(ep => {
                                const watched = isWatched(ep.season_number, ep.episode_number);
                                const selected = isCellSelected(ep);
                                const pct = ep.rating !== null ? Math.min(100, Math.max(0, ep.rating * 10)) : 0;
                                return (
                                    <button
                                        key={`list-${ep.season_number}-${ep.episode_number}`}
                                        type="button"
                                        className={`sg-list-row${selected ? ' is-selected' : ''}${watched ? ' is-watched' : ''}`}
                                        onClick={() => handleSelectEpisode(ep, { scrollToInspector: true })}
                                    >
                                        <span className="sg-list-code mono-num">
                                            S{ep.season_number}E{ep.episode_number}
                                        </span>
                                        <span className="sg-list-info">
                                            <span className="sg-list-title">{ep.name}</span>
                                            {(ep.air_date || ep.runtime) && (
                                                <span className="sg-list-meta mono-num">
                                                    {ep.air_date ? formatAirDate(ep.air_date) : ''}
                                                    {ep.air_date && ep.runtime ? ' · ' : ''}
                                                    {ep.runtime ? `${ep.runtime}m` : ''}
                                                    {ep.upcoming ? ' · Upcoming' : ''}
                                                </span>
                                            )}
                                        </span>
                                        {ep.rating !== null && (
                                            <span className="sg-list-bar" aria-hidden="true">
                                                <span
                                                    className="sg-list-bar-fill"
                                                    data-tier={ep.tier.key}
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </span>
                                        )}
                                        {watched && (
                                            <span className="sg-list-watched-icon" title="Watched" aria-label="Watched">
                                                <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                                            </span>
                                        )}
                                        <span className="sg-list-rating mono-num" data-tier={ep.tier.key}>
                                            {ep.rating !== null ? ep.rating.toFixed(1) : (ep.upcoming ? '·' : '?')}
                                        </span>
                                    </button>
                                );
                            })
                        ) : (
                            <p className="sg-list-empty">No episodes match the selected filter.</p>
                        )}
                    </div>
                </div>
            )}

            {/* Pinned Episode Inspector Card */}
            {selectedEpisode && (
                <div className="sg-inspector" ref={inspectorRef} role="region" aria-label="Selected episode details">
                    <button
                        type="button"
                        className="sg-inspector-close"
                        onClick={() => setSelectedKey(null)}
                        aria-label="Close episode details"
                    >
                        <X size={15} aria-hidden="true" />
                    </button>

                    <div className="sg-inspector-layout">
                        {selectedEpisode.still_path && (
                            <div className="sg-inspector-still">
                                <img
                                    src={getPosterUrl(selectedEpisode.still_path, 'w500')}
                                    alt={`${selectedEpisode.name} still`}
                                    loading="lazy"
                                    decoding="async"
                                    onError={handleImageError}
                                />
                            </div>
                        )}

                        <div className="sg-inspector-body">
                            <div className="sg-inspector-kicker mono-num">
                                <span>Season {selectedEpisode.season_number} · Episode {selectedEpisode.episode_number}</span>
                                {selectedEpisode.upcoming && <span className="sg-upcoming-pill">Upcoming</span>}
                                {isWatched(selectedEpisode.season_number, selectedEpisode.episode_number) && (
                                    <span className="sg-watched-pill">
                                        <Check size={11} strokeWidth={2.5} aria-hidden="true" /> Watched
                                    </span>
                                )}
                            </div>

                            <h3 className="sg-inspector-title">{selectedEpisode.name}</h3>

                            <div className="sg-inspector-meta mono-num">
                                <span className="sg-inspector-rating-badge" data-tier={selectedEpisode.tier.key}>
                                    <Star size={12} fill="currentColor" aria-hidden="true" />
                                    {selectedEpisode.rating !== null ? selectedEpisode.rating.toFixed(1) : 'N/A'}
                                    <span className="sg-inspector-tier-text">· {selectedEpisode.tier.label}</span>
                                </span>
                                {effectiveSource === 'imdb' && selectedEpisode.tmdb_rating !== null && (
                                    <span className="sg-inspector-alt-chip" title="TMDb rating for this episode">
                                        TMDb {selectedEpisode.tmdb_rating.toFixed(1)}
                                    </span>
                                )}
                                {effectiveSource === 'tmdb' && selectedEpisode.imdb_rating !== null && (
                                    <span className="sg-inspector-alt-chip" title="IMDb rating for this episode">
                                        IMDb {selectedEpisode.imdb_rating.toFixed(1)}
                                    </span>
                                )}
                                {selectedEpisode.vote_count > 0 && (
                                    <span className="sg-inspector-chip">{formatVoteCount(selectedEpisode.vote_count)}</span>
                                )}
                                {selectedEpisode.air_date && (
                                    <span className="sg-inspector-chip">
                                        <Calendar size={12} aria-hidden="true" />
                                        {formatAirDate(selectedEpisode.air_date)}
                                    </span>
                                )}
                                {selectedEpisode.runtime && (
                                    <span className="sg-inspector-chip">
                                        <Clock size={12} aria-hidden="true" />
                                        {selectedEpisode.runtime} min
                                    </span>
                                )}
                            </div>

                            {selectedEpisode.overview ? (
                                <p className="sg-inspector-overview">{selectedEpisode.overview}</p>
                            ) : (
                                <p className="sg-inspector-overview sg-inspector-overview--empty">
                                    {selectedEpisode.placeholder && isLoading
                                        ? 'Loading episode details…'
                                        : 'No episode synopsis available.'}
                                </p>
                            )}

                            <div className="sg-inspector-actions">
                                {onMarkWatchedThrough && !isCurrentProgress(selectedEpisode.season_number, selectedEpisode.episode_number) && (
                                    <button
                                        type="button"
                                        className="btn btn--primary btn--sm"
                                        onClick={() => onMarkWatchedThrough(selectedEpisode.season_number, selectedEpisode.episode_number)}
                                    >
                                        <Check size={14} aria-hidden="true" />
                                        {progressState?.isCompleted
                                            ? `Set progress to S${selectedEpisode.season_number}E${selectedEpisode.episode_number}`
                                            : `Mark watched through S${selectedEpisode.season_number}E${selectedEpisode.episode_number}`}
                                    </button>
                                )}
                                {(selectedEpisode.imdb_id || imdbId) && (
                                    <a
                                        href={selectedEpisode.imdb_id
                                            ? `https://www.imdb.com/title/${encodeURIComponent(selectedEpisode.imdb_id)}/`
                                            : `https://www.imdb.com/title/${encodeURIComponent(imdbId)}/episodes/?season=${selectedEpisode.season_number}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="sg-ext-link"
                                    >
                                        {selectedEpisode.imdb_id ? 'IMDb' : `IMDb S${selectedEpisode.season_number}`} <ExternalLink size={12} aria-hidden="true" />
                                    </a>
                                )}
                                <a
                                    href={`https://www.themoviedb.org/tv/${encodedTvId}/season/${selectedEpisode.season_number}/episode/${selectedEpisode.episode_number}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="sg-ext-link"
                                >
                                    TMDb <ExternalLink size={12} aria-hidden="true" />
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Top Rated Episodes (SeriesGraph-style highlight strip) */}
            {stats.topEpisodes.length > 0 && stats.ratedCount >= 2 && (
                <div className="sg-top-rated">
                    <div className="sg-top-rated-head">
                        <div className="sg-top-rated-title">
                            <Trophy size={14} aria-hidden="true" />
                            <span>Top rated episodes</span>
                        </div>
                        <a
                            href={seriesGraphUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="sg-compare-link"
                            title="View IMDb rating graph on SeriesGraph"
                        >
                            Compare on SeriesGraph ↗
                        </a>
                    </div>

                    <div className="sg-top-rated-grid">
                        {stats.topEpisodes.map((ep, idx) => {
                            const selected = isCellSelected(ep);
                            return (
                                <button
                                    key={`top-${ep.season_number}-${ep.episode_number}`}
                                    type="button"
                                    className={`sg-top-card${selected ? ' is-selected' : ''}`}
                                    onClick={() => handleSelectEpisode(ep, { scrollToInspector: true })}
                                >
                                    <span className="sg-top-rank mono-num">{idx + 1}</span>
                                    <span className="sg-top-body">
                                        <span className="sg-top-ep-name">{ep.name}</span>
                                        <span className="sg-top-ep-code mono-num">
                                            S{ep.season_number}E{ep.episode_number}
                                            {ep.vote_count > 0 ? ` · ${formatVoteCount(ep.vote_count)}` : ''}
                                        </span>
                                    </span>
                                    <span className="sg-top-score mono-num" data-tier={ep.tier.key}>
                                        {ep.rating.toFixed(1)}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </section>
    );
};

export default EpisodeRatingsGraph;

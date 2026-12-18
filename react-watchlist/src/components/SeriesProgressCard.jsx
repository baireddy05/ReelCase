import React, { useState, useEffect, useMemo, useCallback, useRef, useId, memo } from 'react';
import { tmdb, getPosterUrl, handleImageError, getYear } from '../services/tmdb';
import { useWatchlist } from '../contexts/WatchlistContext';
import { calculateSeriesProgress } from '../utils/seriesProgress';
import { Plus, Minus, Check, Trash2, SlidersHorizontal, CheckCircle2, Heart, Clock, Play } from 'lucide-react';

// Prevent infinite refetch loops for TBA shows that genuinely have 0 episodes on TMDb
const attemptedMetadataIds = new Set();

const SeriesProgressCard = memo(({ item, onClick }) => {
    const { incrementEpisode, decrementEpisode, updateSeriesProgress, requestDelete, toggleFavorite } = useWatchlist();
    const [isEditing, setIsEditing] = useState(false);
    const [selectedSeason, setSelectedSeason] = useState(item.currentSeason || 1);
    const [selectedEpisode, setSelectedEpisode] = useState(item.currentEpisode ?? 0);
    const hoverTimerRef = useRef(null);
    const seasonSelectId = useId();
    const episodeSelectId = useId();

    useEffect(() => () => clearTimeout(hoverTimerRef.current), []);

    const handleMouseEnter = () => {
        clearTimeout(hoverTimerRef.current);
        if (item?.id) {
            hoverTimerRef.current = setTimeout(() => {
                tmdb.getDetails(item.id, 'series');
            }, 100);
        }
    };

    const handleMouseLeave = () => {
        clearTimeout(hoverTimerRef.current);
    };

    // One-time backfill for legacy series missing episode totals, runtime, or backdrop
    const itemId = item.id;
    const hasMetadata = Boolean(item.total_episodes && item.seasons_detail?.length && item.backdrop_path);

    useEffect(() => {
        if (hasMetadata || attemptedMetadataIds.has(String(itemId))) return undefined;
        attemptedMetadataIds.add(String(itemId));
        let active = true;

        tmdb.getDetails(itemId, 'series').then((data) => {
            if (!active || !data) return;
            const regularSeasons = Array.isArray(data.seasons)
                ? data.seasons
                    .filter(s => s.season_number > 0)
                    .map(s => ({
                        season_number: s.season_number,
                        episode_count: Number(s.episode_count) || 0,
                        name: s.name || `Season ${s.season_number}`
                    }))
                : [];
            const totalSeasons = Number(data.number_of_seasons) || regularSeasons.length || 1;
            const totalEpisodes = Number(data.number_of_episodes)
                || regularSeasons.reduce((acc, s) => acc + s.episode_count, 0)
                || 0;
            const epRuntime = Array.isArray(data.episode_run_time) && data.episode_run_time.length > 0
                ? data.episode_run_time.filter(n => Number(n) > 0)
                : (Number(data.last_episode_to_air?.runtime) > 0 ? [Number(data.last_episode_to_air.runtime)] : undefined);

            const updates = {
                total_seasons: totalSeasons,
                total_episodes: totalEpisodes,
                seasons_detail: regularSeasons
            };
            if (epRuntime) updates.episode_run_time = epRuntime;
            if (data.backdrop_path) updates.backdrop_path = data.backdrop_path;
            if (Number(data.vote_average) > 0) updates.vote_average = Number(data.vote_average);

            updateSeriesProgress(itemId, updates);
        });

        return () => { active = false; };
    }, [itemId, hasMetadata, updateSeriesProgress]);

    useEffect(() => {
        if (!isEditing) {
            setSelectedSeason(item.currentSeason || 1);
            setSelectedEpisode(item.currentEpisode ?? 0);
        }
    }, [item.currentSeason, item.currentEpisode, isEditing]);

    const progress = useMemo(() => calculateSeriesProgress(item), [item]);
    const seasonsDetail = Array.isArray(item.seasons_detail) ? item.seasons_detail : [];

    const currentSeasonObj = seasonsDetail.find(s => s.season_number === (item.currentSeason || 1));
    const currentSeasonEpCount = Number(currentSeasonObj?.episode_count) || progress.seasonEpisodeCount || 0;

    const selectedSeasonObj = seasonsDetail.find(s => s.season_number === Number(selectedSeason));
    const selectedSeasonMaxEpisodes = Math.max(
        Number(selectedSeasonObj?.episode_count) || 30,
        Number(selectedEpisode) || 0
    );

    const handleQuickIncrement = useCallback((e) => {
        e.stopPropagation();
        incrementEpisode(item.id);
    }, [incrementEpisode, item.id]);

    const handleQuickDecrement = useCallback((e) => {
        e.stopPropagation();
        decrementEpisode(item.id);
    }, [decrementEpisode, item.id]);

    const handleSaveManualProgress = (e) => {
        e.stopPropagation();
        const seasonNum = Number(selectedSeason);
        const epNum = Number(selectedEpisode);
        const lastSeason = seasonsDetail.length > 0 ? seasonsDetail[seasonsDetail.length - 1] : null;
        const lastSeasonNum = lastSeason ? lastSeason.season_number : progress.totalSeasons;
        const targetEpMax = Number(selectedSeasonObj?.episode_count) || 0;
        const isAllDone = seasonNum === lastSeasonNum && targetEpMax > 0 && epNum >= targetEpMax;

        updateSeriesProgress(item.id, {
            currentSeason: seasonNum,
            currentEpisode: epNum,
            status: isAllDone ? 'completed' : (epNum > 0 ? 'watching' : 'plan_to_watch'),
            watched: isAllDone
        });
        setIsEditing(false);
    };

    const handleMarkCompleted = (e) => {
        e.stopPropagation();
        const lastSeason = seasonsDetail.length > 0 ? seasonsDetail[seasonsDetail.length - 1] : null;
        const lastSeasonNum = lastSeason ? lastSeason.season_number : progress.totalSeasons;
        const lastEpCount = lastSeason ? (Number(lastSeason.episode_count) || 1) : (progress.totalCount || 1);
        updateSeriesProgress(item.id, {
            currentSeason: lastSeasonNum,
            currentEpisode: lastEpCount,
            status: 'completed',
            watched: true
        });
    };

    const handleRemove = (e) => {
        e.stopPropagation();
        requestDelete(item, 'series');
    };

    const handleToggleFav = (e) => {
        e.stopPropagation();
        toggleFavorite(item.id, 'series');
    };

    const title = item.title || 'Untitled';
    const year = getYear(item);
    const isCompleted = Boolean(item.watched || item.status === 'completed');
    const isWatching = !isCompleted && (item.status === 'watching' || Number(item.currentEpisode) > 0);
    const visualState = isCompleted ? 'done' : (isWatching ? 'watching' : 'queued');

    return (
        <article
            className={`watching-card watching-card--${visualState} ${item.favorite ? 'is-favorite' : ''}`}
            data-state={visualState}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            <div className="watching-poster-wrapper">
                <button
                    type="button"
                    className="watching-poster-btn"
                    onClick={() => onClick(item, 'series')}
                    aria-label={`Open details for ${title}`}
                >
                    <img
                        src={getPosterUrl(item, 'w500')}
                        alt={title}
                        loading="lazy"
                        decoding="async"
                        className="watching-poster"
                        onError={handleImageError}
                    />
                </button>
                <button
                    type="button"
                    className={`poster-fav-btn ${item.favorite ? 'active' : ''}`}
                    onClick={handleToggleFav}
                    title={item.favorite ? 'Remove from favorites' : 'Add to favorites'}
                    aria-label={item.favorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`}
                    aria-pressed={Boolean(item.favorite)}
                >
                    <Heart size={14} fill={item.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
            </div>

            <div className="watching-details">
                <div className="watching-header">
                    <div className="watching-title-block">
                        <div className="watching-state-line">
                            <span className={`state-chip state-chip--${visualState}`}>
                                {isCompleted ? 'Completed' : (isWatching ? 'Watching' : 'Plan to watch')}
                            </span>
                        </div>
                        <h3 className="watching-title" title={title}>
                            <button
                                type="button"
                                className="watching-title-btn"
                                onClick={() => onClick(item, 'series')}
                            >
                                {title}
                            </button>
                        </h3>
                        <div className="watching-meta mono-num">
                            <span>{year || 'Series'}</span>
                            <span> · {progress.totalSeasons} {progress.totalSeasons === 1 ? 'season' : 'seasons'}</span>
                            {progress.hasKnownTotal && (
                                <span> · {progress.totalCount} {progress.totalCount === 1 ? 'ep' : 'eps'}</span>
                            )}
                        </div>
                    </div>

                    <button
                        type="button"
                        className={`watching-edit-btn ${isEditing ? 'active' : ''}`}
                        title="Set season and episode"
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsEditing((prev) => !prev);
                        }}
                        aria-label="Edit progress manually"
                        aria-expanded={isEditing}
                    >
                        <SlidersHorizontal size={15} aria-hidden="true" />
                    </button>
                </div>

                {isEditing ? (
                    <div className="watching-edit-panel" onClick={(e) => e.stopPropagation()}>
                        <div className="edit-controls-row">
                            <div className="edit-control-group">
                                <label htmlFor={seasonSelectId}>Season</label>
                                <select
                                    id={seasonSelectId}
                                    value={selectedSeason}
                                    onChange={(e) => {
                                        setSelectedSeason(Number(e.target.value));
                                        setSelectedEpisode(1);
                                    }}
                                    className="edit-select"
                                >
                                    {seasonsDetail.length > 0 ? (
                                        seasonsDetail.map(s => (
                                            <option key={s.season_number} value={s.season_number}>
                                                Season {s.season_number} ({s.episode_count} eps)
                                            </option>
                                        ))
                                    ) : (
                                        Array.from({ length: progress.totalSeasons }, (_, i) => i + 1).map(s => (
                                            <option key={s} value={s}>Season {s}</option>
                                        ))
                                    )}
                                </select>
                            </div>

                            <div className="edit-control-group">
                                <label htmlFor={episodeSelectId}>Episode</label>
                                <select
                                    id={episodeSelectId}
                                    value={selectedEpisode}
                                    onChange={(e) => setSelectedEpisode(Number(e.target.value))}
                                    className="edit-select"
                                >
                                    <option value={0}>0 (Not started)</option>
                                    {Array.from({ length: selectedSeasonMaxEpisodes }, (_, i) => i + 1).map(ep => (
                                        <option key={ep} value={ep}>Ep {ep}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="edit-actions-row">
                            <button type="button" className="btn btn--secondary btn--sm" onClick={() => setIsEditing(false)}>
                                Cancel
                            </button>
                            <button type="button" className="btn btn--primary btn--sm" onClick={handleSaveManualProgress}>
                                <Check size={14} aria-hidden="true" /> Update
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="watching-progress-badge-row">
                            <div className="watching-current-badge mono-num">
                                <span className="badge-highlight">S{item.currentSeason || 1} · E{item.currentEpisode || 0}</span>
                                {currentSeasonEpCount > 0 && (
                                    <span className="badge-subtle">of {currentSeasonEpCount}</span>
                                )}
                            </div>
                            {progress.hasKnownTotal && (
                                <div className="watching-stats mono-num">
                                    <strong>{progress.watchedCount}</strong>/{progress.totalCount}
                                    <span className="watching-percent"> · {progress.percentage}%</span>
                                </div>
                            )}
                        </div>

                        <div className="progress-track" title={progress.hasKnownTotal ? `${progress.percentage}% completed` : 'Episode count loading'}>
                            <div
                                className="progress-fill"
                                style={{ width: `${progress.percentage}%` }}
                            />
                        </div>

                        <div className="watching-next-up-strip">
                            <span className="next-up-indicator mono-num">
                                <Play size={11} aria-hidden="true" />
                                {progress.nextEpisode}
                            </span>
                            {progress.remainingCount > 0 && (
                                <span className="remaining-indicator mono-num">
                                    <Clock size={11} aria-hidden="true" />
                                    {progress.remainingCount} left (~{progress.remainingHours}h)
                                </span>
                            )}
                        </div>

                        <div className="watching-actions-toolbar">
                            <div className="episode-stepper">
                                <button
                                    type="button"
                                    className="stepper-btn minus"
                                    onClick={handleQuickDecrement}
                                    disabled={!item.currentEpisode && (item.currentSeason || 1) <= 1}
                                    title="Previous episode"
                                    aria-label={`Decrement episode for ${title}`}
                                >
                                    <Minus size={14} aria-hidden="true" />
                                </button>
                                <span className="stepper-label mono-num">
                                    Ep {item.currentEpisode || 0}
                                </span>
                                <button
                                    type="button"
                                    className="stepper-btn plus"
                                    onClick={handleQuickIncrement}
                                    title="Mark next episode watched"
                                    aria-label={`Mark next episode watched for ${title}`}
                                >
                                    <Plus size={14} aria-hidden="true" />
                                </button>
                            </div>

                            <div className="watching-secondary-actions">
                                <button
                                    type="button"
                                    className="action-icon-btn completed-btn"
                                    onClick={handleMarkCompleted}
                                    title="Mark series completed"
                                    aria-label={`Mark ${title} completed`}
                                >
                                    <CheckCircle2 size={17} aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    className="action-icon-btn delete-btn"
                                    onClick={handleRemove}
                                    title="Remove from library"
                                    aria-label={`Remove ${title} from library`}
                                >
                                    <Trash2 size={16} aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                    </>
                )}
            </div>
        </article>
    );
});

SeriesProgressCard.displayName = 'SeriesProgressCard';

export default SeriesProgressCard;

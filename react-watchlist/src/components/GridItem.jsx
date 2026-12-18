import React, { memo, useRef, useEffect } from 'react';
import { tmdb, getPosterUrl, handleImageError, getYear } from '../services/tmdb';
import { useWatchlist } from '../contexts/WatchlistContext';
import { calculateSeriesProgress } from '../utils/seriesProgress';
import { Eye, Trash2, Heart, Star, Check, CheckCircle2, Film, Tv } from 'lucide-react';

const GridItem = memo(({ item, type, onClick }) => {
    const { requestDelete, toggleWatched, toggleFavorite } = useWatchlist();
    const hoverTimerRef = useRef(null);

    useEffect(() => () => clearTimeout(hoverTimerRef.current), []);

    const handleCardClick = () => {
        onClick(item, type);
    };

    const handleMouseEnter = () => {
        clearTimeout(hoverTimerRef.current);
        if (item?.id) {
            hoverTimerRef.current = setTimeout(() => {
                tmdb.getDetails(item.id, type);
            }, 100);
        }
    };

    const handleMouseLeave = () => {
        clearTimeout(hoverTimerRef.current);
    };

    const handleRemove = (e) => {
        e.stopPropagation();
        requestDelete(item, type);
    };

    const handleToggleWatched = (e) => {
        e.stopPropagation();
        toggleWatched(item.id, type);
    };

    const handleToggleFav = (e) => {
        e.stopPropagation();
        toggleFavorite(item.id, type);
    };

    const isSeries = type === 'series';
    const progress = isSeries ? calculateSeriesProgress(item) : null;
    const isWatched = Boolean(item.watched || (isSeries && item.status === 'completed'));
    const isWatching = Boolean(isSeries && !isWatched && (item.status === 'watching' || Number(item.currentEpisode) > 0));
    const visualState = isWatched ? 'done' : (isWatching ? 'watching' : 'queued');

    const yearDisplay = getYear(item);
    const ratingNum = Number(item.vote_average);
    const rating = Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum.toFixed(1) : null;
    const runtimeNum = Number(item.runtime);
    const seasonsNum = Number(item.total_seasons);
    const title = item.title || 'Untitled';
    const barPercent = isWatched ? 100 : (isWatching ? Math.max(8, progress?.percentage || 0) : 0);

    return (
        <article
            className={`grid-item grid-item--${visualState} ${isSeries ? 'is-series' : 'is-movie'} ${item.favorite ? 'is-fav' : ''}`}
            data-state={visualState}
            onClick={handleCardClick}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            {/* Full-card accessible trigger sits underneath action buttons so there are zero nested interactive controls */}
            <button
                type="button"
                className="card-cover-btn"
                onClick={(e) => {
                    e.stopPropagation();
                    handleCardClick();
                }}
                aria-label={`Open details for ${title} (${isWatched ? 'watched' : isWatching ? 'watching' : 'to watch'})`}
            />

            <div className="poster-frame">
                <img
                    src={getPosterUrl(item, 'w500')}
                    alt={title}
                    loading="lazy"
                    decoding="async"
                    onError={handleImageError}
                />

                <button
                    type="button"
                    className={`grid-fav-btn ${item.favorite ? 'active' : ''}`}
                    onClick={handleToggleFav}
                    title={item.favorite ? 'Remove from favorites' : 'Add to favorites'}
                    aria-label={item.favorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`}
                    aria-pressed={Boolean(item.favorite)}
                >
                    <Heart size={14} fill={item.favorite ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>

                {rating && (
                    <div className="grid-rating-badge mono-num" aria-label={`Rated ${rating} out of 10`}>
                        <Star size={10} fill="currentColor" aria-hidden="true" />
                        <span>{rating}</span>
                    </div>
                )}

                {isWatched && (
                    <div className="grid-item-badge state-badge--done">
                        <Check size={11} strokeWidth={2.5} aria-hidden="true" />
                        <span>{isSeries ? 'Done' : 'Watched'}</span>
                    </div>
                )}
                {isWatching && (
                    <div className="grid-item-badge state-badge--watching mono-num">
                        <span>S{item.currentSeason || 1}·E{item.currentEpisode}</span>
                        {progress?.hasKnownTotal && <span>{progress.percentage}%</span>}
                    </div>
                )}

                {barPercent > 0 && (
                    <div className={`poster-state-rail poster-state-rail--${visualState}`} aria-hidden="true">
                        <div className="poster-state-rail-fill" style={{ width: `${barPercent}%` }} />
                    </div>
                )}
            </div>

            <div className="item-content">
                <div className="item-details">
                    <h3 className="item-title" title={title}>{title}</h3>
                    <div className="item-meta mono-num">
                        {isSeries ? (
                            <Tv size={11} className="item-type-icon" aria-hidden="true" />
                        ) : (
                            <Film size={11} className="item-type-icon" aria-hidden="true" />
                        )}
                        <span>{yearDisplay || 'N/A'}</span>
                        {isSeries && seasonsNum > 0 && (
                            <span>· {seasonsNum}S</span>
                        )}
                        {!isSeries && runtimeNum > 0 && (
                            <span>· {runtimeNum}m</span>
                        )}
                    </div>
                </div>

                <div className="item-actions">
                    <button
                        type="button"
                        className={`action-btn toggle-watched ${isWatched ? 'watched' : ''}`}
                        title={isWatched ? 'Mark as unwatched' : 'Mark as watched'}
                        onClick={handleToggleWatched}
                        aria-label={isWatched ? `Mark ${title} as unwatched` : `Mark ${title} as watched`}
                        aria-pressed={isWatched}
                    >
                        {isWatched ? (
                            <>
                                <CheckCircle2 size={14} aria-hidden="true" />
                                <span className="action-btn-label">{isSeries ? 'Done' : 'Watched'}</span>
                            </>
                        ) : (
                            <>
                                <Eye size={14} aria-hidden="true" />
                                <span className="action-btn-label">Watch</span>
                            </>
                        )}
                    </button>
                    <button
                        type="button"
                        className="action-btn remove"
                        title="Remove from library"
                        onClick={handleRemove}
                        aria-label={`Remove ${title} from library`}
                    >
                        <Trash2 size={14} aria-hidden="true" />
                    </button>
                </div>
            </div>
        </article>
    );
});

GridItem.displayName = 'GridItem';

export default GridItem;

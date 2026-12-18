import React, { memo, useRef, useEffect } from 'react';
import { tmdb, getPosterUrl, handleImageError, getYear } from '../services/tmdb';
import { useWatchlist } from '../contexts/WatchlistContext';
import { calculateSeriesProgress } from '../utils/seriesProgress';
import { Eye, Trash2, Heart, Star, Check, CheckCircle2 } from 'lucide-react';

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
    const yearDisplay = getYear(item);
    const ratingNum = Number(item.vote_average);
    const rating = Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum.toFixed(1) : null;
    const runtimeNum = Number(item.runtime);
    const seasonsNum = Number(item.total_seasons);
    const title = item.title || 'Untitled';

    return (
        <article
            className={`grid-item ${item.watched ? 'item-watched' : ''} ${item.favorite ? 'is-fav' : ''}`}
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
                aria-label={`Open details for ${title}`}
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

                {isSeries && item.watched && (
                    <div className="grid-item-badge completed-badge">
                        <CheckCircle2 size={11} aria-hidden="true" />
                        <span>Done</span>
                    </div>
                )}
                {isSeries && !item.watched && Number(item.currentEpisode) > 0 && (
                    <div className="grid-item-badge progress-badge mono-num">
                        <span>S{item.currentSeason || 1}·E{item.currentEpisode}</span>
                        {progress?.hasKnownTotal && <span>({progress.percentage}%)</span>}
                    </div>
                )}
                {!isSeries && item.watched && (
                    <div className="grid-item-badge watched-badge">
                        <Check size={11} aria-hidden="true" />
                        <span>Watched</span>
                    </div>
                )}
            </div>

            <div className="item-content">
                <div className="item-details">
                    <h3 className="item-title" title={title}>{title}</h3>
                    <div className="item-meta mono-num">
                        <span>{yearDisplay || 'N/A'}</span>
                        {isSeries && seasonsNum > 0 && (
                            <span> · {seasonsNum} {seasonsNum === 1 ? 'season' : 'seasons'}</span>
                        )}
                        {!isSeries && runtimeNum > 0 && (
                            <span> · {runtimeNum}m</span>
                        )}
                    </div>
                </div>

                <div className="item-actions">
                    <button
                        type="button"
                        className={`action-btn toggle-watched ${item.watched ? 'watched' : ''}`}
                        title={item.watched ? 'Mark as unwatched' : 'Mark as watched'}
                        onClick={handleToggleWatched}
                        aria-label={item.watched ? `Mark ${title} as unwatched` : `Mark ${title} as watched`}
                        aria-pressed={Boolean(item.watched)}
                    >
                        <Eye size={15} aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        className="action-btn remove"
                        title="Remove from library"
                        onClick={handleRemove}
                        aria-label={`Remove ${title} from library`}
                    >
                        <Trash2 size={15} aria-hidden="true" />
                    </button>
                </div>
            </div>
        </article>
    );
});

GridItem.displayName = 'GridItem';

export default GridItem;

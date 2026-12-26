import React, { useState, useEffect, useRef, useCallback, useMemo, useId } from 'react';
import { tmdb, getPosterUrl, handleImageError, getYear } from '../../services/tmdb';
import { useWatchlist } from '../../contexts/WatchlistContext';
import { calculateSeriesProgress } from '../../utils/seriesProgress';
import { useAuth } from '../../contexts/AuthContext';
import { useModalLock } from '../../utils/modalLock';
import { notify } from '../../utils/notifications';
import EpisodeRatingsGraph from '../EpisodeRatingsGraph';
import {
    Check,
    Plus,
    Minus,
    CheckCircle2,
    Tv,
    Trash2,
    Play,
    ChevronLeft,
    ChevronRight,
    Heart,
    Share2,
    X,
    Star,
    Eye
} from 'lucide-react';

const getInitials = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const findTrailer = (videoList) => {
    if (!Array.isArray(videoList)) return null;
    const vid = videoList.find(v => v.site === 'YouTube' && v.type === 'Trailer')
        || videoList.find(v => v.site === 'YouTube' && v.type === 'Teaser')
        || videoList.find(v => v.site === 'YouTube');
    return vid ? vid.key : null;
};

const DetailModal = ({ show, data, type: propType, onClose, onRequireAuth }) => {
    const {
        watchlist,
        addToWatchlist,
        updateSeriesProgress,
        requestDelete,
        toggleFavorite,
        toggleWatched
    } = useWatchlist();
    const { user } = useAuth();

    const [selectedSeason, setSelectedSeason] = useState(1);
    const [selectedEpisode, setSelectedEpisode] = useState(0);
    const [cast, setCast] = useState([]);
    const [trailerKey, setTrailerKey] = useState(null);
    const [isPlayingTrailer, setIsPlayingTrailer] = useState(false);
    const castRef = useRef(null);
    const castDrag = useRef({ down: false, startX: 0, startScroll: 0, moved: false });
    const [castCanLeft, setCastCanLeft] = useState(false);
    const [castCanRight, setCastCanRight] = useState(false);
    const titleId = useId();
    const seasonSelectId = useId();
    const episodeSelectId = useId();

    useModalLock(Boolean(show && data));

    const isMovie = useMemo(() => {
        if (propType) return propType === 'movie';
        if (!data) return true;
        if (data.media_type === 'tv' || data.media_type === 'series') return false;
        if (data.media_type === 'movie') return true;
        if (
            data.total_seasons !== undefined
            || data.number_of_seasons !== undefined
            || data.seasons !== undefined
            || data.first_air_date !== undefined
        ) {
            return false;
        }
        if (data.name && !data.title) return false;
        return true;
    }, [propType, data]);

    const type = isMovie ? 'movie' : 'series';
    const listType = isMovie ? 'movies' : 'series';

    const watchlistItem = useMemo(() => {
        if (!user || !data) return null;
        return watchlist[listType]?.find(item => String(item.id) === String(data.id)) || null;
    }, [user, data, watchlist, listType]);

    const isInWatchlist = Boolean(watchlistItem);
    const isFavorite = Boolean(watchlistItem?.favorite);

    const regularSeasons = useMemo(() => {
        if (isMovie) return [];
        if (Array.isArray(data?.seasons) && data.seasons.length > 0) {
            return data.seasons
                .filter(s => s.season_number > 0)
                .map(s => ({
                    season_number: s.season_number,
                    episode_count: Number(s.episode_count) || 0,
                    name: s.name || `Season ${s.season_number}`
                }));
        }
        if (Array.isArray(data?.seasons_detail)) {
            return data.seasons_detail;
        }
        return [];
    }, [data?.seasons, data?.seasons_detail, isMovie]);

    const totalSeasons = Math.max(
        1,
        Number(data?.number_of_seasons) || Number(data?.total_seasons) || regularSeasons.length || 1
    );
    const totalEpisodes = Number(data?.number_of_episodes)
        || Number(data?.total_episodes)
        || regularSeasons.reduce((acc, s) => acc + (Number(s.episode_count) || 0), 0)
        || 0;

    const dataId = data?.id;
    const itemSeason = watchlistItem?.currentSeason;
    const itemEpisode = watchlistItem?.currentEpisode;

    // Reset trailer & scroll only when switching to a different title or closing
    useEffect(() => {
        setIsPlayingTrailer(false);
        if (castRef.current) castRef.current.scrollLeft = 0;
    }, [show, dataId]);

    // Sync season & episode state
    useEffect(() => {
        if (!dataId || isMovie) return;
        if (isInWatchlist) {
            setSelectedSeason(Number(itemSeason) || 1);
            setSelectedEpisode(itemEpisode !== undefined ? Number(itemEpisode) : 0);
        } else {
            setSelectedSeason(1);
            setSelectedEpisode(0);
        }
    }, [dataId, itemSeason, itemEpisode, isMovie, isInWatchlist]);

    // Extract or fetch credits + trailer without killing active trailer playback
    const creditsCast = data?.credits?.cast;
    const videoResults = data?.videos?.results;

    useEffect(() => {
        if (!show || !dataId) return undefined;
        let cancelled = false;

        if (Array.isArray(creditsCast)) {
            setCast(creditsCast.slice(0, 12));
        } else {
            setCast([]);
            tmdb.getCredits(dataId, type).then(res => {
                if (!cancelled && Array.isArray(res?.cast)) {
                    setCast(res.cast.slice(0, 12));
                }
            });
        }

        if (Array.isArray(videoResults)) {
            setTrailerKey(findTrailer(videoResults));
        } else {
            setTrailerKey(null);
            tmdb.getVideos(dataId, type).then(res => {
                if (!cancelled && Array.isArray(res?.results)) {
                    setTrailerKey(findTrailer(res.results));
                }
            });
        }

        return () => { cancelled = true; };
    }, [show, dataId, type, creditsCast, videoResults]);

    // Esc closes trailer first, then modal
    useEffect(() => {
        if (!show) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape') {
                if (isPlayingTrailer) setIsPlayingTrailer(false);
                else onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [show, isPlayingTrailer, onClose]);

    // Cast carousel scroll & resize tracking
    const updateCastArrows = useCallback(() => {
        const el = castRef.current;
        if (!el) return;
        setCastCanLeft(el.scrollLeft > 4);
        setCastCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    }, []);

    useEffect(() => {
        updateCastArrows();
        window.addEventListener('resize', updateCastArrows);
        return () => window.removeEventListener('resize', updateCastArrows);
    }, [cast, show, updateCastArrows]);

    const onCastWheel = useCallback((e) => {
        const el = castRef.current;
        if (!el) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
            const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
            const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1 && e.deltaY > 0;
            if (!atStart && !atEnd) {
                e.preventDefault();
                el.scrollBy({ left: e.deltaY, behavior: 'auto' });
            }
        }
    }, []);

    const onCastPointerDown = (e) => {
        const el = castRef.current;
        if (!el) return;
        castDrag.current = { down: true, startX: e.clientX, startScroll: el.scrollLeft, moved: false };
    };

    const onCastPointerMove = (e) => {
        const d = castDrag.current;
        const el = castRef.current;
        if (!d.down || !el) return;
        const dx = e.clientX - d.startX;
        if (Math.abs(dx) > 6) d.moved = true;
        if (d.moved) el.scrollLeft = d.startScroll - dx;
    };

    const endCastDrag = () => { castDrag.current.down = false; };

    const onCastClick = (e) => {
        if (castDrag.current.moved) {
            e.preventDefault();
            castDrag.current.moved = false;
        }
    };

    const scrollCastBy = useCallback((dir) => {
        const el = castRef.current;
        if (!el) return;
        el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.75, 220), behavior: 'smooth' });
    }, []);

    if (!show || !data) return null;

    const directors = isMovie
        ? data.credits?.crew?.filter(c => c.job === 'Director').map(c => c.name).slice(0, 2).join(', ')
        : data.created_by?.map(c => c.name).slice(0, 2).join(', ')
            || data.credits?.crew?.filter(c => c.job === 'Executive Producer' || c.job === 'Creator').map(c => c.name).slice(0, 2).join(', ');

    const watchResults = data['watch/providers']?.results || {};
    const regionCode = watchResults.IN ? 'IN' : (watchResults.US ? 'US' : Object.keys(watchResults)[0]);
    const regionLabel = regionCode === 'IN' ? 'India' : (regionCode === 'US' ? 'United States' : (regionCode || 'Global'));
    const providersRaw = regionCode ? watchResults[regionCode] : null;

    const dedupe = (list) => (list
        ? [...new Map(list.map(p => [p.provider_name.replace(/\s+(Standard|Basic|Premium).*/i, '').trim(), p])).values()]
        : []);

    const flatrate = dedupe(providersRaw?.flatrate);
    const rent = dedupe(providersRaw?.rent);
    const buy = dedupe(providersRaw?.buy);
    const providerGroups = [
        flatrate.length > 0 ? { label: 'Stream', items: flatrate } : null,
        rent.length > 0 ? { label: 'Rent', items: rent } : null,
        buy.length > 0 ? { label: 'Buy', items: buy } : null
    ].filter(Boolean);
    const rawWatchLink = providersRaw?.link || '';
    const watchLink = rawWatchLink.startsWith('https://') ? rawWatchLink : '';
    const imdbId = data.external_ids?.imdb_id;

    const liveSeriesItem = {
        total_seasons: totalSeasons,
        total_episodes: totalEpisodes,
        seasons_detail: regularSeasons,
        currentSeason: selectedSeason,
        currentEpisode: selectedEpisode,
        episode_run_time: data.episode_run_time,
        last_episode_to_air: data.last_episode_to_air
    };
    const progress = !isMovie ? calculateSeriesProgress(liveSeriesItem) : null;
    const curSeasonObj = regularSeasons.find(s => s.season_number === selectedSeason);
    const curSeasonMaxEp = Number(curSeasonObj?.episode_count)
        || (regularSeasons.length === 0 && totalEpisodes > 0 ? Math.ceil(totalEpisodes / totalSeasons) : 0);

    const handleBackdropClick = (e) => {
        if (e.target === e.currentTarget) onClose();
    };

    const requireSignIn = () => {
        if (user) return false;
        notify('Sign in to save titles to your Reelcase', 'info');
        onRequireAuth?.();
        return true;
    };

    const handleSeasonChange = (newSeason) => {
        const sNum = Number(newSeason);
        setSelectedSeason(sNum);
        const targetSeasonObj = regularSeasons.find(s => s.season_number === sNum);
        const maxEpInSeason = Number(targetSeasonObj?.episode_count) || 30;
        const newEp = selectedEpisode > maxEpInSeason ? maxEpInSeason : selectedEpisode;
        setSelectedEpisode(newEp);

        if (isInWatchlist) {
            updateSeriesProgress(data.id, {
                currentSeason: sNum,
                currentEpisode: newEp,
                status: newEp > 0 ? 'watching' : 'plan_to_watch',
                watched: false
            });
        }
    };

    const handleEpisodeChange = (newEp) => {
        const epNum = Number(newEp);
        setSelectedEpisode(epNum);

        if (isInWatchlist) {
            const lastSeason = regularSeasons.length > 0 ? regularSeasons[regularSeasons.length - 1] : null;
            const lastSeasonNum = lastSeason ? lastSeason.season_number : totalSeasons;
            const isAllDone = selectedSeason === lastSeasonNum && curSeasonMaxEp > 0 && epNum >= curSeasonMaxEp;

            updateSeriesProgress(data.id, {
                currentSeason: selectedSeason,
                currentEpisode: epNum,
                status: isAllDone ? 'completed' : (epNum > 0 ? 'watching' : 'plan_to_watch'),
                watched: isAllDone
            });
        }
    };

    const handleMarkWatchedThrough = (seasonNumber, episodeNumber) => {
        const sNum = Number(seasonNumber);
        const epNum = Number(episodeNumber);
        setSelectedSeason(sNum);
        setSelectedEpisode(epNum);

        if (isInWatchlist) {
            const lastSeason = regularSeasons.length > 0 ? regularSeasons[regularSeasons.length - 1] : null;
            const lastSeasonNum = lastSeason ? lastSeason.season_number : totalSeasons;
            const targetSeasonObj = regularSeasons.find(s => s.season_number === sNum);
            const targetMaxEp = Number(targetSeasonObj?.episode_count) || 0;
            const isAllDone = sNum === lastSeasonNum && targetMaxEp > 0 && epNum >= targetMaxEp;

            updateSeriesProgress(data.id, {
                currentSeason: sNum,
                currentEpisode: epNum,
                status: isAllDone ? 'completed' : (epNum > 0 ? 'watching' : 'plan_to_watch'),
                watched: isAllDone
            });
            notify(`Progress updated to S${sNum} · E${epNum}`, 'success');
        } else {
            notify(`Selected S${sNum} · E${epNum} — add to library to save`, 'info');
        }
    };

    const handleStepMinus = () => {
        if (selectedEpisode > 0) handleEpisodeChange(selectedEpisode - 1);
    };

    const handleStepPlus = () => {
        const effectiveMax = curSeasonMaxEp > 0 ? curSeasonMaxEp : 30;
        if (selectedEpisode < effectiveMax) {
            handleEpisodeChange(selectedEpisode + 1);
            return;
        }
        const curIdx = regularSeasons.findIndex(s => s.season_number === selectedSeason);
        if (curIdx >= 0 && curIdx < regularSeasons.length - 1) {
            const nextSeason = regularSeasons[curIdx + 1];
            setSelectedSeason(nextSeason.season_number);
            setSelectedEpisode(1);
            if (isInWatchlist) {
                updateSeriesProgress(data.id, {
                    currentSeason: nextSeason.season_number,
                    currentEpisode: 1,
                    status: 'watching',
                    watched: false
                });
            }
        } else {
            const lastSeason = regularSeasons.length > 0 ? regularSeasons[regularSeasons.length - 1] : null;
            const lastSeasonNum = lastSeason ? lastSeason.season_number : totalSeasons;
            const lastMax = lastSeason ? (Number(lastSeason.episode_count) || 1) : effectiveMax;
            setSelectedSeason(lastSeasonNum);
            setSelectedEpisode(lastMax);
            if (isInWatchlist) {
                updateSeriesProgress(data.id, {
                    currentSeason: lastSeasonNum,
                    currentEpisode: lastMax,
                    status: 'completed',
                    watched: true
                });
            }
        }
    };

    const handleStatusPillClick = (newStatus) => {
        const lastSeason = regularSeasons.length > 0 ? regularSeasons[regularSeasons.length - 1] : null;
        const lastSeasonNum = lastSeason ? lastSeason.season_number : totalSeasons;
        const lastSeasonEpCount = lastSeason ? (Number(lastSeason.episode_count) || 1) : (totalEpisodes || 1);

        if (newStatus === 'completed') {
            setSelectedSeason(lastSeasonNum);
            setSelectedEpisode(lastSeasonEpCount);
            if (isInWatchlist) {
                updateSeriesProgress(data.id, {
                    currentSeason: lastSeasonNum,
                    currentEpisode: lastSeasonEpCount,
                    status: 'completed',
                    watched: true
                });
            }
        } else if (newStatus === 'watching') {
            const ep = selectedEpisode > 0 ? selectedEpisode : 1;
            setSelectedEpisode(ep);
            if (isInWatchlist) {
                updateSeriesProgress(data.id, {
                    currentSeason: selectedSeason,
                    currentEpisode: ep,
                    status: 'watching',
                    watched: false
                });
            }
        } else {
            setSelectedEpisode(0);
            if (isInWatchlist) {
                updateSeriesProgress(data.id, {
                    currentSeason: selectedSeason,
                    currentEpisode: 0,
                    status: 'plan_to_watch',
                    watched: false
                });
            }
        }
    };

    const handleAddWithProgress = () => {
        if (requireSignIn()) return;
        const lastSeason = regularSeasons.length > 0 ? regularSeasons[regularSeasons.length - 1] : null;
        const lastSeasonNum = lastSeason ? lastSeason.season_number : totalSeasons;
        const isDone = selectedSeason === lastSeasonNum && curSeasonMaxEp > 0 && selectedEpisode >= curSeasonMaxEp;
        const status = isDone ? 'completed' : (selectedEpisode > 0 ? 'watching' : 'plan_to_watch');
        addToWatchlist(data, type, status, {
            currentSeason: selectedSeason,
            currentEpisode: selectedEpisode
        });
    };

    const handleAlreadyWatched = () => {
        if (requireSignIn()) return;
        addToWatchlist(data, type, 'completed');
    };

    const handleToggleWatchedStatus = () => {
        if (requireSignIn()) return;
        if (isInWatchlist) toggleWatched(data.id, type);
    };

    const handleRemoveFromWatchlist = () => {
        if (watchlistItem) {
            onClose();
            requestDelete(watchlistItem, type);
        }
    };

    const handleToggleFavorite = () => {
        if (requireSignIn()) return;
        if (isInWatchlist) {
            toggleFavorite(data.id, type);
        } else {
            addToWatchlist(data, type, 'plan_to_watch', { favorite: true });
        }
    };

    const handleShare = async () => {
        const title = data.title || data.name || 'Untitled';
        const year = getYear(data);
        const ratingNum = Number(data.vote_average);
        const rating = Number.isFinite(ratingNum) && ratingNum > 0 ? ` · ${ratingNum.toFixed(1)}/10` : '';
        const tmdbUrl = `https://www.themoviedb.org/${type === 'series' ? 'tv' : 'movie'}/${data.id}`;
        const shareText = `${title}${year ? ` (${year})` : ''}${rating}`;

        try {
            if (navigator.share) {
                await navigator.share({ title: `${title} — Reelcase`, text: shareText, url: tmdbUrl });
            } else if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(`${shareText}\n${tmdbUrl}`);
                notify('Title and TMDb link copied to clipboard', 'info');
            }
        } catch {
            // Cancelled share or denied clipboard
        }
    };

    let currentActiveStatus = 'plan_to_watch';
    if (watchlistItem?.watched || (progress?.hasKnownTotal && progress.percentage === 100)) {
        currentActiveStatus = 'completed';
    } else if (selectedEpisode > 0 || watchlistItem?.status === 'watching') {
        currentActiveStatus = 'watching';
    }

    const backdropPath = data.backdrop_path || data.backdrop || null;
    const backdropUrl = backdropPath ? getPosterUrl(backdropPath, 'w1280') : null;
    const title = data.title || data.name || 'Untitled';
    const ratingNum = Number(data.vote_average);
    const hasRating = Number.isFinite(ratingNum) && ratingNum > 0;
    const tmdbLinkType = type === 'series' ? 'tv' : 'movie';
    const episodeSelectMax = Math.max(curSeasonMaxEp || 30, selectedEpisode);

    return (
        <div
            id="detailModalOverlay"
            className="modal-overlay show"
            onClick={handleBackdropClick}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
        >
            <div className="detail-modal-container">
                <div className={`detail-hero${backdropUrl ? '' : ' detail-hero--ambient'}`} aria-hidden="true">
                    {backdropUrl && (
                        <img src={backdropUrl} alt="" decoding="async" onError={handleImageError} />
                    )}
                    <div className="detail-hero-fade" />
                </div>

                <button
                    type="button"
                    className="detail-close-btn"
                    onClick={onClose}
                    aria-label="Close details"
                    title="Close (Esc)"
                >
                    <X size={19} aria-hidden="true" />
                </button>

                <div className="detail-content-wrapper">
                    <div className="detail-poster-col">
                        <div className="detail-poster">
                            <img
                                src={getPosterUrl(data, 'w500')}
                                alt={title}
                                decoding="async"
                                onError={handleImageError}
                            />
                        </div>
                    </div>

                    <div className="detail-info">
                        <div className="detail-header-block">
                            <h1 id={titleId}>{title}</h1>
                            {data.tagline && <p className="detail-tagline">&ldquo;{data.tagline}&rdquo;</p>}
                        </div>

                        <div className="detail-meta-row mono-num">
                            {isInWatchlist && (
                                <span className={`meta-pill meta-pill--state-${currentActiveStatus === 'completed' ? 'done' : (currentActiveStatus === 'watching' ? 'watching' : 'queued')}`}>
                                    {currentActiveStatus === 'completed' ? (
                                        <>
                                            <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                                            {isMovie ? 'Watched' : 'Completed'}
                                        </>
                                    ) : currentActiveStatus === 'watching' ? (
                                        `Watching · S${selectedSeason} E${selectedEpisode}`
                                    ) : (
                                        isMovie ? 'To watch' : 'Plan to watch'
                                    )}
                                </span>
                            )}
                            <span className="meta-pill">{getYear(data) || 'N/A'}</span>
                            {isMovie && Number(data.runtime) > 0 && (
                                <span className="meta-pill">{data.runtime} min</span>
                            )}
                            {!isMovie && (
                                <span className="meta-pill">
                                    {totalSeasons} {totalSeasons === 1 ? 'season' : 'seasons'}
                                    {totalEpisodes > 0 ? ` · ${totalEpisodes} eps` : ''}
                                </span>
                            )}
                            {hasRating && (
                                <span className="meta-pill meta-pill--rating">
                                    <Star size={12} fill="currentColor" aria-hidden="true" />
                                    {ratingNum.toFixed(1)}
                                </span>
                            )}
                            {data.status && <span className="meta-pill">{data.status}</span>}
                        </div>

                        {Array.isArray(data.genres) && data.genres.length > 0 && (
                            <div className="detail-genres-row">
                                {data.genres.map(g => (
                                    <span key={g.id || g.name} className="genre-pill">{g.name}</span>
                                ))}
                            </div>
                        )}

                        {directors && (
                            <p className="detail-creators">
                                <span className="creators-label">{isMovie ? 'Directed by' : 'Created by'}</span>{' '}
                                <span className="creators-name">{directors}</span>
                            </p>
                        )}

                        <div className="detail-actions-bar">
                            {!isInWatchlist ? (
                                <>
                                    <button
                                        type="button"
                                        className="btn btn--primary"
                                        onClick={handleAddWithProgress}
                                    >
                                        <Plus size={16} aria-hidden="true" /> Add to library
                                    </button>
                                    <button
                                        type="button"
                                        className="btn btn--secondary"
                                        onClick={handleAlreadyWatched}
                                    >
                                        <CheckCircle2 size={16} aria-hidden="true" /> Mark watched
                                    </button>
                                </>
                            ) : (
                                <>
                                    <button
                                        type="button"
                                        className={`btn ${watchlistItem.watched ? 'btn--secondary' : 'btn--primary'}`}
                                        onClick={handleToggleWatchedStatus}
                                    >
                                        {watchlistItem.watched ? (
                                            <>
                                                <Eye size={16} aria-hidden="true" /> Mark unwatched
                                            </>
                                        ) : (
                                            <>
                                                <Check size={16} aria-hidden="true" /> Mark watched
                                            </>
                                        )}
                                    </button>
                                </>
                            )}

                            {trailerKey && (
                                <button
                                    type="button"
                                    className={`btn btn--secondary ${isPlayingTrailer ? 'is-active' : ''}`}
                                    onClick={() => setIsPlayingTrailer(prev => !prev)}
                                >
                                    <Play size={14} fill="currentColor" aria-hidden="true" />
                                    {isPlayingTrailer ? 'Hide trailer' : 'Watch trailer'}
                                </button>
                            )}

                            <div className="detail-icon-actions">
                                <button
                                    type="button"
                                    className={`icon-control-btn ${isFavorite ? 'is-fav' : ''}`}
                                    onClick={handleToggleFavorite}
                                    title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                                    aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                                    aria-pressed={isFavorite}
                                >
                                    <Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
                                </button>

                                <button
                                    type="button"
                                    className="icon-control-btn"
                                    onClick={handleShare}
                                    title="Share title"
                                    aria-label="Share title"
                                >
                                    <Share2 size={17} aria-hidden="true" />
                                </button>

                                {isInWatchlist && (
                                    <button
                                        type="button"
                                        className="icon-control-btn is-danger"
                                        onClick={handleRemoveFromWatchlist}
                                        title="Remove from library"
                                        aria-label="Remove from library"
                                    >
                                        <Trash2 size={16} aria-hidden="true" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {trailerKey && isPlayingTrailer && (
                            <div className="inline-trailer-player">
                                <div className="trailer-player-header">
                                    <span>Official trailer</span>
                                    <button
                                        type="button"
                                        className="close-trailer-btn"
                                        onClick={() => setIsPlayingTrailer(false)}
                                    >
                                        <X size={14} aria-hidden="true" /> Close
                                    </button>
                                </div>
                                <div className="trailer-iframe-wrap">
                                    <iframe
                                        src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&rel=0`}
                                        title={`${title} official trailer`}
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                        allowFullScreen
                                    />
                                </div>
                            </div>
                        )}

                        {!isMovie && (
                            <section className="modal-progress-section" aria-label="Episode progress">
                                <div className="modal-progress-header">
                                    <div className="modal-progress-title">
                                        <Tv size={16} aria-hidden="true" />
                                        <span>Episode progress</span>
                                    </div>
                                    <div className="modal-status-pills" role="group" aria-label="Series status">
                                        <button
                                            type="button"
                                            className={`status-pill ${currentActiveStatus === 'plan_to_watch' ? 'active' : ''}`}
                                            onClick={() => handleStatusPillClick('plan_to_watch')}
                                            aria-pressed={currentActiveStatus === 'plan_to_watch'}
                                        >
                                            Plan
                                        </button>
                                        <button
                                            type="button"
                                            className={`status-pill ${currentActiveStatus === 'watching' ? 'active' : ''}`}
                                            onClick={() => handleStatusPillClick('watching')}
                                            aria-pressed={currentActiveStatus === 'watching'}
                                        >
                                            Watching
                                        </button>
                                        <button
                                            type="button"
                                            className={`status-pill ${currentActiveStatus === 'completed' ? 'active' : ''}`}
                                            onClick={() => handleStatusPillClick('completed')}
                                            aria-pressed={currentActiveStatus === 'completed'}
                                        >
                                            Done
                                        </button>
                                    </div>
                                </div>

                                <div className="modal-selectors-grid">
                                    <div className="modal-selector-box">
                                        <label htmlFor={seasonSelectId}>Season</label>
                                        <select
                                            id={seasonSelectId}
                                            value={selectedSeason}
                                            onChange={(e) => handleSeasonChange(e.target.value)}
                                            className="modal-select"
                                        >
                                            {regularSeasons.length > 0 ? (
                                                regularSeasons.map(s => (
                                                    <option key={s.season_number} value={s.season_number}>
                                                        {s.name || `Season ${s.season_number}`} ({s.episode_count} eps)
                                                    </option>
                                                ))
                                            ) : (
                                                Array.from({ length: totalSeasons }, (_, i) => i + 1).map(s => (
                                                    <option key={s} value={s}>Season {s}</option>
                                                ))
                                            )}
                                        </select>
                                    </div>

                                    <div className="modal-selector-box">
                                        <label htmlFor={episodeSelectId}>Episode</label>
                                        <div className="modal-ep-stepper">
                                            <button
                                                type="button"
                                                className="modal-stepper-btn"
                                                onClick={handleStepMinus}
                                                disabled={selectedEpisode <= 0}
                                                aria-label="Previous episode"
                                            >
                                                <Minus size={14} aria-hidden="true" />
                                            </button>
                                            <select
                                                id={episodeSelectId}
                                                value={selectedEpisode}
                                                onChange={(e) => handleEpisodeChange(e.target.value)}
                                                className="modal-select inline-select"
                                            >
                                                <option value={0}>0 (Not started)</option>
                                                {Array.from({ length: episodeSelectMax }, (_, i) => i + 1).map(ep => (
                                                    <option key={ep} value={ep}>Ep {ep}</option>
                                                ))}
                                            </select>
                                            <button
                                                type="button"
                                                className="modal-stepper-btn modal-stepper-btn--plus"
                                                onClick={handleStepPlus}
                                                aria-label="Next episode"
                                            >
                                                <Plus size={14} aria-hidden="true" />
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {progress && progress.hasKnownTotal && (
                                    <div className="modal-bar-container">
                                        <div className="modal-bar-labels mono-num">
                                            <span><strong>{progress.watchedCount}</strong> / {progress.totalCount} episodes</span>
                                            <span className="modal-bar-percent">{progress.percentage}%</span>
                                        </div>
                                        <div className="progress-track">
                                            <div className="progress-fill" style={{ width: `${progress.percentage}%` }} />
                                        </div>
                                    </div>
                                )}
                            </section>
                        )}

                        <div className="detail-section">
                            <h2>Synopsis</h2>
                            <p className="detail-plot">{data.overview || 'No synopsis provided for this title.'}</p>
                        </div>
                    </div>

                    {!isMovie && (
                        <EpisodeRatingsGraph
                            tvId={data.id}
                            showTitle={title}
                            imdbId={imdbId}
                            showStatus={data.status}
                            regularSeasons={regularSeasons}
                            progressState={{
                                isInWatchlist,
                                isCompleted: Boolean(watchlistItem?.watched || watchlistItem?.status === 'completed'),
                                currentSeason: isInWatchlist ? (Number(watchlistItem?.currentSeason) || 1) : selectedSeason,
                                currentEpisode: isInWatchlist ? (Number(watchlistItem?.currentEpisode) || 0) : selectedEpisode
                            }}
                            onMarkWatchedThrough={handleMarkWatchedThrough}
                        />
                    )}

                    <div className="detail-below-fold">
                        <div className="detail-section">
                            <h2>Where to watch · {regionLabel}</h2>
                            {providerGroups.length > 0 ? (
                                <div className="providers-list">
                                    {providerGroups.map(group => (
                                        <div key={group.label} className="provider-group">
                                            <span className="provider-group-label">{group.label}</span>
                                            <div className="provider-logos">
                                                {group.items.map(p => (
                                                    watchLink ? (
                                                        <a
                                                            key={p.provider_id}
                                                            href={watchLink}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            title={`${p.provider_name} — view options on TMDb`}
                                                            className="provider-logo-link"
                                                        >
                                                            <img
                                                                src={getPosterUrl(p.logo_path, 'w200')}
                                                                alt={p.provider_name}
                                                                loading="lazy"
                                                                decoding="async"
                                                                onError={handleImageError}
                                                            />
                                                        </a>
                                                    ) : (
                                                        <img
                                                            key={p.provider_id}
                                                            src={getPosterUrl(p.logo_path, 'w200')}
                                                            alt={p.provider_name}
                                                            title={p.provider_name}
                                                            loading="lazy"
                                                            decoding="async"
                                                            onError={handleImageError}
                                                        />
                                                    )
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="detail-subtle">Not currently listed on major streaming services in this region.</p>
                            )}
                        </div>

                        {cast.length > 0 && (
                            <div className="detail-section">
                                <div className="cast-header">
                                    <h2>Top cast</h2>
                                    <div className="cast-controls">
                                        <button
                                            type="button"
                                            className="cast-arrow"
                                            onClick={() => scrollCastBy(-1)}
                                            disabled={!castCanLeft}
                                            aria-label="Scroll cast left"
                                        >
                                            <ChevronLeft size={16} aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            className="cast-arrow"
                                            onClick={() => scrollCastBy(1)}
                                            disabled={!castCanRight}
                                            aria-label="Scroll cast right"
                                        >
                                            <ChevronRight size={16} aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                                <div
                                    className="cast-row"
                                    ref={castRef}
                                    onScroll={updateCastArrows}
                                    onWheel={onCastWheel}
                                    onPointerDown={onCastPointerDown}
                                    onPointerMove={onCastPointerMove}
                                    onPointerUp={endCastDrag}
                                    onPointerLeave={endCastDrag}
                                >
                                    {cast.map(person => (
                                        <a
                                            key={person.cast_id || person.credit_id || person.id}
                                            className="cast-card"
                                            title={`${person.name} — search actor`}
                                            href={`https://www.google.com/search?q=${encodeURIComponent(`${person.name} actor`)}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={onCastClick}
                                        >
                                            {person.profile_path ? (
                                                <img
                                                    src={getPosterUrl(person.profile_path, 'w200')}
                                                    alt={person.name}
                                                    loading="lazy"
                                                    decoding="async"
                                                    onError={handleImageError}
                                                />
                                            ) : (
                                                <div className="cast-avatar-fallback" aria-hidden="true">
                                                    {getInitials(person.name)}
                                                </div>
                                            )}
                                            <span className="cast-name">{person.name}</span>
                                            {person.character && <span className="cast-char">{person.character}</span>}
                                        </a>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="detail-section">
                            <h2>Links</h2>
                            <div className="detail-external-links">
                                <span className="external-pill mono-num">
                                    TMDb <strong>{hasRating ? ratingNum.toFixed(1) : 'N/A'}</strong>/10
                                </span>
                                {imdbId && (
                                    <a
                                        href={`https://www.imdb.com/title/${encodeURIComponent(imdbId)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="external-link-btn"
                                    >
                                        IMDb ↗
                                    </a>
                                )}
                                {!isMovie && (
                                    <a
                                        href={`https://seriesgraph.com/show/${encodeURIComponent(data.id)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="external-link-btn"
                                    >
                                        SeriesGraph ↗
                                    </a>
                                )}
                                <a
                                    href={`https://www.themoviedb.org/${tmdbLinkType}/${data.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="external-link-btn"
                                >
                                    TMDb page ↗
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default DetailModal;

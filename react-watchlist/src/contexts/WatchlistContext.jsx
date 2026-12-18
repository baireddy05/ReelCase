import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { db, doc, onSnapshot, setDoc } from '../services/firebase';
import { notify } from '../utils/notifications';

const WatchlistContext = createContext();

export const useWatchlist = () => useContext(WatchlistContext);

const OFFLINE_KEY = 'offline_watchlist';

// Firestore rejects objects containing `undefined` field values
const stripUndefined = (obj) => {
    if (Array.isArray(obj)) return obj.map(stripUndefined);
    if (obj && typeof obj === 'object') {
        const clean = {};
        for (const [key, val] of Object.entries(obj)) {
            if (val !== undefined) clean[key] = stripUndefined(val);
        }
        return clean;
    }
    return obj;
};

const normalizeItem = (item) => {
    if (!item || typeof item !== 'object') return item;
    const posterVal = item.poster_path || item.poster || null;
    const backdropVal = item.backdrop_path || item.backdrop || null;
    const yearVal = item.release_date || item.first_air_date || item.year || item.releaseDate || null;
    return stripUndefined({
        ...item,
        poster_path: posterVal,
        poster: posterVal,
        backdrop_path: backdropVal,
        release_date: yearVal,
        first_air_date: yearVal,
        year: yearVal,
        favorite: Boolean(item.favorite)
    });
};

const readOffline = () => {
    try {
        const raw = localStorage.getItem(OFFLINE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const movies = Array.isArray(parsed?.movies) ? parsed.movies.map(normalizeItem) : [];
        const series = Array.isArray(parsed?.series) ? parsed.series.map(normalizeItem) : [];
        if (movies.length === 0 && series.length === 0) return null;
        return { movies, series };
    } catch {
        return null;
    }
};

const writeOffline = (list) => {
    try {
        localStorage.setItem(OFFLINE_KEY, JSON.stringify(list));
    } catch { /* private mode or quota exceeded */ }
};

const clearOffline = () => {
    try {
        localStorage.removeItem(OFFLINE_KEY);
    } catch { /* ignore */ }
};

const idsMatch = (a, b) => String(a) === String(b);

export const WatchlistProvider = ({ children }) => {
    const { user } = useAuth();
    const [watchlist, setWatchlist] = useState({ movies: [], series: [] });
    const [watchlistLoading, setWatchlistLoading] = useState(false);
    const [deleteModalState, setDeleteModalState] = useState({ show: false, item: null, type: null });
    const watchlistRef = useRef({ movies: [], series: [] });
    const userRef = useRef(user);

    useEffect(() => {
        userRef.current = user;
    }, [user]);

    const commitLocal = useCallback((nextList) => {
        watchlistRef.current = nextList;
        setWatchlist(nextList);
    }, []);

    const persistWatchlist = useCallback(async (uid, nextList) => {
        const clean = stripUndefined(nextList);
        try {
            await setDoc(doc(db, 'watchlists', uid), clean);
            clearOffline();
        } catch (error) {
            console.error('Error saving watchlist:', error);
            writeOffline(clean);
            notify('Saved locally. Will sync when reconnected.', 'info');
        }
    }, []);

    // Atomic state update from latest ref to avoid stale-closure data loss
    const mutateWatchlist = useCallback(async (updater) => {
        const currentUser = userRef.current;
        if (!currentUser) return null;

        const prev = watchlistRef.current;
        const next = updater(prev);
        if (!next || next === prev) return null;

        commitLocal(next);
        await persistWatchlist(currentUser.uid, next);
        return next;
    }, [commitLocal, persistWatchlist]);

    useEffect(() => {
        if (!user) {
            commitLocal({ movies: [], series: [] });
            setWatchlistLoading(false);
            return undefined;
        }

        let cancelled = false;
        let unsubscribe = () => {};
        setWatchlistLoading(true);

        const attach = async () => {
            const docRef = doc(db, 'watchlists', user.uid);

            // Sync pending offline edits before subscribing so initial snapshot doesn't overwrite them
            const offline = readOffline();
            if (offline) {
                commitLocal(offline);
                try {
                    await setDoc(docRef, stripUndefined(offline));
                    clearOffline();
                } catch (err) {
                    console.error('Offline sync deferred:', err);
                }
            }

            if (cancelled) return;

            unsubscribe = onSnapshot(
                docRef,
                (docSnap) => {
                    if (cancelled) return;
                    if (docSnap.exists()) {
                        const data = docSnap.data() || {};
                        const next = {
                            movies: (Array.isArray(data.movies) ? data.movies : []).map(normalizeItem),
                            series: (Array.isArray(data.series) ? data.series : []).map(normalizeItem)
                        };
                        commitLocal(next);
                    } else {
                        const empty = { movies: [], series: [] };
                        commitLocal(empty);
                        setDoc(docRef, empty).catch((err) => {
                            console.error('Error initializing watchlist doc:', err);
                        });
                    }
                    setWatchlistLoading(false);
                },
                (err) => {
                    if (cancelled) return;
                    console.error('Firestore snapshot error:', err);
                    const cached = readOffline();
                    if (cached) commitLocal(cached);
                    setWatchlistLoading(false);
                    notify('Unable to reach cloud sync right now.', 'error');
                }
            );
        };

        attach();

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, [user, commitLocal]);

    const requestDelete = useCallback((item, type) => {
        if (!item) return;
        setDeleteModalState({
            show: true,
            item,
            type: type || (item.total_seasons !== undefined ? 'series' : 'movie')
        });
    }, []);

    const cancelDelete = useCallback(() => {
        setDeleteModalState({ show: false, item: null, type: null });
    }, []);

    const removeFromWatchlist = useCallback(async (id, type) => {
        if (!userRef.current) return;
        const listType = type === 'movie' ? 'movies' : 'series';
        const removed = watchlistRef.current[listType].find(i => idsMatch(i.id, id));

        await mutateWatchlist((prev) => ({
            ...prev,
            [listType]: prev[listType].filter(i => !idsMatch(i.id, id))
        }));
        notify(`Removed “${removed?.title || 'title'}” from library`, 'info');
    }, [mutateWatchlist]);

    const confirmDelete = useCallback(async () => {
        const toDelete = { ...deleteModalState };
        setDeleteModalState({ show: false, item: null, type: null });
        if (toDelete.item && toDelete.type) {
            await removeFromWatchlist(toDelete.item.id, toDelete.type);
        }
    }, [deleteModalState, removeFromWatchlist]);

    const addToWatchlist = useCallback(async (item, type, initialStatus = 'plan_to_watch', customData = {}) => {
        if (!userRef.current || !item) return false;

        const listType = type === 'movie' ? 'movies' : 'series';
        if (watchlistRef.current[listType].some(i => idsMatch(i.id, item.id))) {
            notify(`“${item.title || item.name}” is already in your library`, 'info');
            return true;
        }

        let newItem;
        const isCompleted = initialStatus === 'completed' || initialStatus === 'watched';
        const posterVal = item.poster_path || item.poster || null;
        const backdropVal = item.backdrop_path || item.backdrop || null;
        const dateVal = item.release_date || item.first_air_date || item.year || null;

        if (type === 'movie') {
            newItem = normalizeItem({
                id: item.id,
                title: item.title || item.name || 'Untitled',
                poster_path: posterVal,
                backdrop_path: backdropVal,
                release_date: dateVal,
                vote_average: Number(item.vote_average) || null,
                runtime: Number(item.runtime) || null,
                overview: item.overview || '',
                favorite: Boolean(customData.favorite),
                watched: isCompleted
            });
        } else {
            const regularSeasons = Array.isArray(item.seasons)
                ? item.seasons
                    .filter(s => s.season_number > 0)
                    .map(s => ({
                        season_number: s.season_number,
                        episode_count: Number(s.episode_count) || 0,
                        name: s.name || `Season ${s.season_number}`
                    }))
                : (Array.isArray(item.seasons_detail) ? item.seasons_detail : []);

            const totalSeasons = Number(item.number_of_seasons) || Number(item.total_seasons) || regularSeasons.length || 1;
            const totalEpisodes = Number(item.number_of_episodes)
                || Number(item.total_episodes)
                || regularSeasons.reduce((acc, s) => acc + (Number(s.episode_count) || 0), 0)
                || 0;

            const lastSeason = regularSeasons.length > 0 ? regularSeasons[regularSeasons.length - 1] : null;
            const lastSeasonNum = lastSeason ? lastSeason.season_number : totalSeasons;
            const lastSeasonEpCount = lastSeason ? (Number(lastSeason.episode_count) || 1) : (totalEpisodes > 0 ? Math.ceil(totalEpisodes / totalSeasons) : 0);

            const seasonToUse = isCompleted
                ? lastSeasonNum
                : (customData.currentSeason !== undefined ? Number(customData.currentSeason) || 1 : 1);

            const episodeToUse = isCompleted
                ? lastSeasonEpCount
                : (customData.currentEpisode !== undefined ? Number(customData.currentEpisode) || 0 : (initialStatus === 'watching' ? 1 : 0));

            let statusToUse = initialStatus;
            if (isCompleted) statusToUse = 'completed';
            else if (episodeToUse > 0) statusToUse = 'watching';
            else statusToUse = 'plan_to_watch';

            const epRuntime = Array.isArray(item.episode_run_time) && item.episode_run_time.length > 0
                ? item.episode_run_time.filter(n => Number(n) > 0)
                : (Number(item.last_episode_to_air?.runtime) > 0 ? [Number(item.last_episode_to_air.runtime)] : null);

            newItem = normalizeItem({
                id: item.id,
                title: item.title || item.name || 'Untitled',
                poster_path: posterVal,
                backdrop_path: backdropVal,
                release_date: dateVal,
                vote_average: Number(item.vote_average) || null,
                overview: item.overview || '',
                total_seasons: totalSeasons,
                total_episodes: totalEpisodes,
                seasons_detail: regularSeasons,
                episode_run_time: epRuntime,
                currentSeason: seasonToUse,
                currentEpisode: episodeToUse,
                status: statusToUse,
                favorite: Boolean(customData.favorite),
                watched: isCompleted
            });
        }

        await mutateWatchlist((prev) => {
            if (prev[listType].some(i => idsMatch(i.id, newItem.id))) return prev;
            return {
                ...prev,
                [listType]: [newItem, ...prev[listType]]
            };
        });

        notify(`Added “${newItem.title}” to Reelcase`, 'success');
        return true;
    }, [mutateWatchlist]);

    const toggleWatched = useCallback(async (id, type) => {
        if (!userRef.current) return;
        const listType = type === 'movie' ? 'movies' : 'series';
        const target = watchlistRef.current[listType].find(i => idsMatch(i.id, id));
        if (!target) return;

        const nextWatched = !target.watched;

        await mutateWatchlist((prev) => ({
            ...prev,
            [listType]: prev[listType].map(i => {
                if (!idsMatch(i.id, id)) return i;
                if (type === 'movie') {
                    return { ...i, watched: nextWatched };
                }
                if (!nextWatched) {
                    return {
                        ...i,
                        watched: false,
                        status: 'plan_to_watch',
                        currentSeason: 1,
                        currentEpisode: 0
                    };
                }
                const seasons = Array.isArray(i.seasons_detail) ? i.seasons_detail : [];
                const lastSeason = seasons.length > 0 ? seasons[seasons.length - 1] : null;
                const lastSeasonNum = lastSeason ? lastSeason.season_number : (i.total_seasons || 1);
                const lastEpCount = lastSeason ? (Number(lastSeason.episode_count) || 1) : (Number(i.total_episodes) || 1);
                return {
                    ...i,
                    watched: true,
                    status: 'completed',
                    currentSeason: lastSeasonNum,
                    currentEpisode: lastEpCount
                };
            })
        }));

        if (type === 'movie') {
            notify(nextWatched ? `Marked “${target.title}” as watched` : `Marked “${target.title}” as unwatched`, 'info');
        } else {
            notify(nextWatched ? `Completed “${target.title}”` : `Moved “${target.title}” back to Plan to watch`, nextWatched ? 'success' : 'info');
        }
    }, [mutateWatchlist]);

    const toggleFavorite = useCallback(async (id, type) => {
        if (!userRef.current) return;
        const listType = type === 'movie' ? 'movies' : 'series';
        const target = watchlistRef.current[listType].find(i => idsMatch(i.id, id));
        if (!target) return;

        const nextFav = !target.favorite;
        await mutateWatchlist((prev) => ({
            ...prev,
            [listType]: prev[listType].map(i => (idsMatch(i.id, id) ? { ...i, favorite: nextFav } : i))
        }));
        notify(nextFav ? 'Added to favorites' : 'Removed from favorites', 'info');
    }, [mutateWatchlist]);

    const updateSeriesProgress = useCallback(async (id, updates) => {
        if (!userRef.current) return;

        await mutateWatchlist((prev) => ({
            ...prev,
            series: prev.series.map(s => {
                if (!idsMatch(s.id, id)) return s;
                const merged = stripUndefined({ ...s, ...updates });

                if (updates.status) {
                    merged.status = updates.status;
                    merged.watched = updates.status === 'completed';
                } else if (updates.watched !== undefined) {
                    merged.watched = Boolean(updates.watched);
                    merged.status = merged.watched
                        ? 'completed'
                        : (merged.currentEpisode > 0 ? 'watching' : 'plan_to_watch');
                } else if (updates.currentEpisode !== undefined) {
                    if (merged.currentEpisode > 0 && merged.status !== 'completed') {
                        merged.status = 'watching';
                        merged.watched = false;
                    } else if (merged.currentEpisode === 0 && merged.status === 'watching') {
                        merged.status = 'plan_to_watch';
                        merged.watched = false;
                    }
                }
                return merged;
            })
        }));
    }, [mutateWatchlist]);

    const enrichMovieMetadata = useCallback(async (id, updates) => {
        if (!userRef.current) return;
        await mutateWatchlist((prev) => ({
            ...prev,
            movies: prev.movies.map(m => (idsMatch(m.id, id) ? stripUndefined({ ...m, ...updates }) : m))
        }));
    }, [mutateWatchlist]);

    const incrementEpisode = useCallback(async (id) => {
        if (!userRef.current) return;
        const seriesItem = watchlistRef.current.series.find(s => idsMatch(s.id, id));
        if (!seriesItem) return;

        const curSeason = Number(seriesItem.currentSeason) || 1;
        const curEp = Number(seriesItem.currentEpisode) || 0;
        const seasons = Array.isArray(seriesItem.seasons_detail) ? seriesItem.seasons_detail : [];
        const curSeasonObj = seasons.find(s => s.season_number === curSeason);
        const curSeasonMaxEp = Number(curSeasonObj?.episode_count)
            || (Number(seriesItem.total_episodes) > 0 ? Math.ceil(Number(seriesItem.total_episodes) / (Number(seriesItem.total_seasons) || 1)) : 0);

        if (curSeasonMaxEp === 0 || curEp < curSeasonMaxEp) {
            await updateSeriesProgress(id, {
                currentSeason: curSeason,
                currentEpisode: curEp + 1,
                status: 'watching',
                watched: false
            });
            notify(`Watched S${curSeason} · E${curEp + 1}`, 'info');
            return;
        }

        const nextSeasonNumber = curSeason + 1;
        const hasMoreSeasons = seasons.some(s => s.season_number === nextSeasonNumber)
            || (Number(seriesItem.total_seasons) > 0 && nextSeasonNumber <= Number(seriesItem.total_seasons));

        if (hasMoreSeasons) {
            await updateSeriesProgress(id, {
                currentSeason: nextSeasonNumber,
                currentEpisode: 1,
                status: 'watching',
                watched: false
            });
            notify(`Started Season ${nextSeasonNumber}`, 'info');
        } else {
            await updateSeriesProgress(id, {
                currentSeason: curSeason,
                currentEpisode: curSeasonMaxEp,
                status: 'completed',
                watched: true
            });
            notify(`Completed “${seriesItem.title}”`, 'success');
        }
    }, [updateSeriesProgress]);

    const decrementEpisode = useCallback(async (id) => {
        if (!userRef.current) return;
        const seriesItem = watchlistRef.current.series.find(s => idsMatch(s.id, id));
        if (!seriesItem) return;

        const curSeason = Number(seriesItem.currentSeason) || 1;
        const curEp = Number(seriesItem.currentEpisode) || 0;
        const seasons = Array.isArray(seriesItem.seasons_detail) ? seriesItem.seasons_detail : [];

        if (curEp > 1) {
            await updateSeriesProgress(id, {
                currentSeason: curSeason,
                currentEpisode: curEp - 1,
                status: 'watching',
                watched: false
            });
        } else if (curSeason > 1) {
            const prevSeasonNumber = curSeason - 1;
            const prevSeasonObj = seasons.find(s => s.season_number === prevSeasonNumber);
            const prevSeasonMaxEp = Number(prevSeasonObj?.episode_count)
                || (Number(seriesItem.total_episodes) > 0 ? Math.ceil(Number(seriesItem.total_episodes) / (Number(seriesItem.total_seasons) || 1)) : 1);
            await updateSeriesProgress(id, {
                currentSeason: prevSeasonNumber,
                currentEpisode: prevSeasonMaxEp,
                status: 'watching',
                watched: false
            });
        } else if (curEp === 1) {
            await updateSeriesProgress(id, {
                currentSeason: 1,
                currentEpisode: 0,
                status: 'plan_to_watch',
                watched: false
            });
        }
    }, [updateSeriesProgress]);

    const importWatchlist = useCallback(async (importedData) => {
        if (!userRef.current) return false;
        try {
            if (!importedData || (!Array.isArray(importedData.movies) && !Array.isArray(importedData.series))) {
                throw new Error('Invalid library backup file format.');
            }

            const next = await mutateWatchlist((prev) => {
                const mergedMoviesMap = new Map();
                prev.movies.forEach(m => mergedMoviesMap.set(String(m.id), m));
                (importedData.movies || []).forEach(m => {
                    if (m && m.id !== undefined && m.id !== null) {
                        mergedMoviesMap.set(String(m.id), normalizeItem(m));
                    }
                });

                const mergedSeriesMap = new Map();
                prev.series.forEach(s => mergedSeriesMap.set(String(s.id), s));
                (importedData.series || []).forEach(s => {
                    if (s && s.id !== undefined && s.id !== null) {
                        mergedSeriesMap.set(String(s.id), normalizeItem(s));
                    }
                });

                return {
                    movies: Array.from(mergedMoviesMap.values()),
                    series: Array.from(mergedSeriesMap.values())
                };
            });

            if (next) {
                notify(`Restored ${next.movies.length} movies and ${next.series.length} series`, 'success');
            }
            return true;
        } catch (err) {
            console.error('Import error:', err);
            notify(err.message || 'Failed to import library', 'error');
            return false;
        }
    }, [mutateWatchlist]);

    const value = useMemo(() => ({
        watchlist,
        watchlistLoading,
        addToWatchlist,
        removeFromWatchlist,
        toggleWatched,
        toggleFavorite,
        updateSeriesProgress,
        enrichMovieMetadata,
        incrementEpisode,
        decrementEpisode,
        deleteModalState,
        requestDelete,
        cancelDelete,
        confirmDelete,
        importWatchlist
    }), [
        watchlist,
        watchlistLoading,
        addToWatchlist,
        removeFromWatchlist,
        toggleWatched,
        toggleFavorite,
        updateSeriesProgress,
        enrichMovieMetadata,
        incrementEpisode,
        decrementEpisode,
        deleteModalState,
        requestDelete,
        cancelDelete,
        confirmDelete,
        importWatchlist
    ]);

    return (
        <WatchlistContext.Provider value={value}>
            {children}
        </WatchlistContext.Provider>
    );
};

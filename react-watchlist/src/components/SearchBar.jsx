import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, Loader2, Film, Tv, Star, Plus, Check } from 'lucide-react';
import { tmdb, getPosterUrl, handleImageError, getYear } from '../services/tmdb';
import { useWatchlist } from '../contexts/WatchlistContext';
import { useAuth } from '../contexts/AuthContext';

const SearchBar = ({ onSelect, onRequireAuth }) => {
    const { watchlist, addToWatchlist } = useWatchlist();
    const { user } = useAuth();
    const [query, setQuery] = useState('');
    const [results, setResults] = useState([]);
    const [isActive, setIsActive] = useState(false);
    const [loading, setLoading] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(-1);
    const searchRef = useRef(null);
    const inputRef = useRef(null);
    const hoverTimerRef = useRef(null);

    // Dismiss dropdown on outside press
    useEffect(() => {
        const handleOutside = (event) => {
            if (searchRef.current && !searchRef.current.contains(event.target)) {
                setIsActive(false);
            }
        };
        document.addEventListener('pointerdown', handleOutside);
        return () => {
            document.removeEventListener('pointerdown', handleOutside);
            clearTimeout(hoverTimerRef.current);
        };
    }, []);

    // Debounced search query
    useEffect(() => {
        const trimmed = query.trim();
        if (trimmed.length < 2) {
            setResults([]);
            setIsActive(false);
            setLoading(false);
            setHasError(false);
            setHighlightedIndex(-1);
            return undefined;
        }

        setLoading(true);
        setHasError(false);
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const data = await tmdb.search(trimmed, { signal: controller.signal });
                if (controller.signal.aborted) return;
                if (data && Array.isArray(data.results)) {
                    const valid = data.results
                        .filter(item => item.media_type === 'movie' || item.media_type === 'tv')
                        .slice(0, 8);
                    setResults(valid);
                    setHasError(false);
                } else {
                    setResults([]);
                    setHasError(data === null);
                }
                setIsActive(true);
                setLoading(false);
                setHighlightedIndex(-1);
            } catch (err) {
                if (err?.name !== 'AbortError') {
                    setLoading(false);
                    setHasError(true);
                    setIsActive(true);
                }
            }
        }, 280);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [query]);

    const handleSelect = useCallback((item) => {
        setIsActive(false);
        setQuery('');
        setHighlightedIndex(-1);
        inputRef.current?.blur();
        onSelect(item.id, item.media_type === 'tv' ? 'series' : 'movie', item);
    }, [onSelect]);

    const handleClear = useCallback(() => {
        setQuery('');
        setResults([]);
        setIsActive(false);
        setHasError(false);
        setHighlightedIndex(-1);
        inputRef.current?.focus();
    }, []);

    const schedulePrefetch = (item) => {
        clearTimeout(hoverTimerRef.current);
        if (!item?.id) return;
        const type = item.media_type === 'tv' ? 'series' : 'movie';
        hoverTimerRef.current = setTimeout(() => {
            tmdb.getDetails(item.id, type);
        }, 90);
    };

    const handleKeyDown = (e) => {
        if (!isActive || results.length === 0) {
            if (e.key === 'Escape') {
                setIsActive(false);
                inputRef.current?.blur();
            }
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlightedIndex(prev => (prev < results.length - 1 ? prev + 1 : 0));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlightedIndex(prev => (prev > 0 ? prev - 1 : results.length - 1));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const target = highlightedIndex >= 0 && highlightedIndex < results.length
                ? results[highlightedIndex]
                : results[0];
            if (target) handleSelect(target);
        } else if (e.key === 'Escape') {
            setIsActive(false);
            inputRef.current?.blur();
        }
    };

    const getWatchlistEntry = (item) => {
        if (!user) return null;
        const list = item.media_type === 'tv' ? watchlist.series : watchlist.movies;
        return list.find(i => String(i.id) === String(item.id)) || null;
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

    const activeOptionId = highlightedIndex >= 0 && results[highlightedIndex]
        ? `search-option-${results[highlightedIndex].media_type}-${results[highlightedIndex].id}`
        : undefined;

    return (
        <div className="search-section" ref={searchRef}>
            <div className="search-input-wrapper">
                <Search size={17} className="search-icon-left" aria-hidden="true" />
                <input
                    ref={inputRef}
                    type="text"
                    id="searchInput"
                    role="combobox"
                    aria-expanded={isActive}
                    aria-controls="search-results-listbox"
                    aria-activedescendant={activeOptionId}
                    aria-autocomplete="list"
                    placeholder="Search movies & series..."
                    autoComplete="off"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onFocus={() => {
                        if (results.length > 0 || query.trim().length >= 2) setIsActive(true);
                    }}
                    onKeyDown={handleKeyDown}
                    aria-label="Search movies and TV series"
                />

                <div className="search-input-actions">
                    {loading && <Loader2 size={16} className="search-spinner" aria-label="Searching" />}
                    {query && !loading && (
                        <button
                            type="button"
                            className="search-clear-btn"
                            onClick={handleClear}
                            title="Clear search"
                            aria-label="Clear search query"
                        >
                            <X size={15} aria-hidden="true" />
                        </button>
                    )}
                    <kbd className="search-kbd-shortcut" title="Press / to focus search">/</kbd>
                </div>
            </div>

            {isActive && (
                <div className="search-results active">
                    {results.length > 0 ? (
                        <ul id="search-results-listbox" role="listbox" aria-label="Search results">
                            {results.map((item, idx) => {
                                const isSeries = item.media_type === 'tv';
                                const entry = getWatchlistEntry(item);
                                const entryState = !entry
                                    ? null
                                    : (entry.watched || (isSeries && entry.status === 'completed')
                                        ? 'done'
                                        : (isSeries && (entry.status === 'watching' || Number(entry.currentEpisode) > 0) ? 'watching' : 'queued'));
                                const isHighlighted = idx === highlightedIndex;
                                const rating = Number(item.vote_average) > 0 ? Number(item.vote_average).toFixed(1) : null;
                                const title = item.title || item.name || 'Untitled';
                                const optionId = `search-option-${item.media_type}-${item.id}`;

                                return (
                                    <li
                                        key={optionId}
                                        id={optionId}
                                        className={`search-result-item ${isHighlighted ? 'highlighted' : ''}`}
                                        onClick={() => handleSelect(item)}
                                        onMouseEnter={() => {
                                            setHighlightedIndex(idx);
                                            schedulePrefetch(item);
                                        }}
                                        onMouseLeave={() => clearTimeout(hoverTimerRef.current)}
                                        role="option"
                                        aria-selected={isHighlighted}
                                    >
                                        <img
                                            src={getPosterUrl(item, 'w200')}
                                            alt=""
                                            loading="lazy"
                                            decoding="async"
                                            onError={handleImageError}
                                        />
                                        <div className="item-info">
                                            <div className="title-row">
                                                <span className="title">{title}</span>
                                                <span className={`media-badge ${isSeries ? 'series' : 'movie'}`}>
                                                    {isSeries ? <Tv size={11} aria-hidden="true" /> : <Film size={11} aria-hidden="true" />}
                                                    {isSeries ? 'Series' : 'Movie'}
                                                </span>
                                            </div>
                                            <div className="meta-row">
                                                <span className="mono-num">{getYear(item) || 'N/A'}</span>
                                                {rating && (
                                                    <span className="rating-pill mono-num">
                                                        <Star size={11} fill="currentColor" aria-hidden="true" /> {rating}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="search-item-action">
                                            {entryState ? (
                                                <span className={`in-list-badge in-list-badge--${entryState}`} title="Saved in your library">
                                                    {entryState === 'done' && <Check size={13} aria-hidden="true" />}
                                                    {entryState === 'done'
                                                        ? (isSeries ? 'Done' : 'Watched')
                                                        : (entryState === 'watching'
                                                            ? `S${entry.currentSeason || 1}·E${entry.currentEpisode || 0}`
                                                            : 'To watch')}
                                                </span>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className="quick-add-btn"
                                                    onClick={(e) => handleQuickAdd(e, item)}
                                                    title={`Add ${title} to library`}
                                                    aria-label={`Add ${title} to library`}
                                                >
                                                    <Plus size={14} aria-hidden="true" /> Add
                                                </button>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        query.trim().length >= 2 && !loading && (
                            <div className="search-empty-state">
                                <p>
                                    {hasError
                                        ? 'Unable to reach TMDb right now. Check your connection and try again.'
                                        : <>No movies or TV shows matched <strong>&ldquo;{query.trim()}&rdquo;</strong>.</>}
                                </p>
                            </div>
                        )
                    )}
                </div>
            )}
        </div>
    );
};

export default SearchBar;

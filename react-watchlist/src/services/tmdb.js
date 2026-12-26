export const SVG_PLACEHOLDER = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750" viewBox="0 0 500 750"><rect width="500" height="750" fill="%2314161c"/><rect x="30" y="40" width="440" height="670" rx="14" fill="%23191c24" stroke="%23282c36" stroke-width="2"/><circle cx="250" cy="318" r="42" fill="%2320242e"/><polygon points="240,298 272,318 240,338" fill="%23d9a441"/><text x="250" y="408" dominant-baseline="middle" text-anchor="middle" fill="%23eceef2" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="600">No poster</text><text x="250" y="442" dominant-baseline="middle" text-anchor="middle" fill="%239197a6" font-family="system-ui,-apple-system,sans-serif" font-size="15">Artwork unavailable</text></svg>`;

const DEFAULT_TMDB_BASES = [
    '/api/tmdb',
    'https://api.tmdb.org/3',
    'https://api.themoviedb.org/3'
];

const configuredBase = import.meta.env.VITE_TMDB_BASE_URL?.trim().replace(/\/+$/, '');
const TMDB_API_BASES = configuredBase
    ? [configuredBase, ...DEFAULT_TMDB_BASES.filter(base => base !== configuredBase)]
    : DEFAULT_TMDB_BASES;

let activeTmdbBase = TMDB_API_BASES[0];

const fetchWithTimeout = async (url, externalSignal, timeoutMs = 8000) => {
    const controller = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
        if (externalSignal.aborted) {
            const abortError = new Error('Aborted');
            abortError.name = 'AbortError';
            throw abortError;
        }
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, timeoutMs);

    try {
        return await fetch(url, { signal: controller.signal });
    } catch (error) {
        if (timedOut) {
            const timeoutError = new Error(`Request timed out after ${timeoutMs}ms`);
            timeoutError.name = 'TimeoutError';
            throw timeoutError;
        }
        throw error;
    } finally {
        clearTimeout(timeoutId);
        if (externalSignal) {
            externalSignal.removeEventListener('abort', onExternalAbort);
        }
    }
};

export const config = {
    tmdbApiKey: import.meta.env.VITE_TMDB_API_KEY || 'a6eb2bf522ddc0f66b5a3433b55d22a5',
    tmdbBaseUrl: TMDB_API_BASES[0],
    tmdbImageBaseUrl: 'https://image.tmdb.org/t/p/w500',
    placeholder: SVG_PLACEHOLDER,
    region: 'IN'
};

export const getPosterUrl = (posterOrItem, size = 'w500') => {
    if (!posterOrItem) return SVG_PLACEHOLDER;

    let path = typeof posterOrItem === 'object'
        ? (posterOrItem.poster_path || posterOrItem.poster)
        : posterOrItem;

    if (!path) return SVG_PLACEHOLDER;
    path = String(path).trim();
    if (!path || path === 'null' || path === 'undefined') return SVG_PLACEHOLDER;

    if (path.startsWith('data:') || path.startsWith('blob:')) return path;
    if (path.startsWith('http://') || path.startsWith('https://')) {
        // Strip accidental duplicated TMDB image prefixes of any size
        const cleaned = path.replace(/^https?:\/\/image\.tmdb\.org\/t\/p\/[^/]+(https?:\/\/)/i, '$1');
        return cleaned;
    }

    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `https://image.tmdb.org/t/p/${size}${cleanPath}`;
};

const extractTargetWidth = (url) => {
    const match = url.match(/\/t\/p\/w(\d+)\//i);
    return match ? Number(match[1]) : 500;
};

export const handleImageError = (e) => {
    const img = e.currentTarget;
    if (!img) return;

    const currentSrc = img.currentSrc || img.src || '';
    const stage = img.dataset.fallbackStage || '0';

    if (stage === '0' && currentSrc.includes('image.tmdb.org') && !currentSrc.includes('wsrv.nl')) {
        img.dataset.fallbackStage = '1';
        const width = Math.min(Math.max(extractTargetWidth(currentSrc), 200), 1280);
        img.src = `https://wsrv.nl/?url=${encodeURIComponent(currentSrc)}&w=${width}&output=webp`;
        return;
    }

    img.dataset.fallbackStage = '2';
    img.onerror = null;
    img.src = SVG_PLACEHOLDER;
};

export const getYear = (dateOrItem) => {
    if (!dateOrItem) return '';

    if (typeof dateOrItem === 'object') {
        const raw = dateOrItem.release_date || dateOrItem.first_air_date || dateOrItem.year || dateOrItem.releaseDate;
        return getYear(raw);
    }

    const str = String(dateOrItem).trim();
    if (!str || str === 'null' || str === 'undefined' || str === 'N/A' || str === 'NaN') return '';

    if (/^\d{4}$/.test(str)) return str;

    const match = str.match(/^(\d{4})/);
    if (match) return match[1];

    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
        return String(parsed.getFullYear());
    }

    return '';
};

const cache = new Map();
const inFlight = new Map();
const MAX_CACHE_ENTRIES = 360;

const setCache = (key, value) => {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, value);
    if (cache.size > MAX_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey);
    }
};

const resolveEndpointType = (type) => (type === 'series' || type === 'tv' ? 'tv' : 'movie');

export const tmdb = {
    async fetch(endpoint, params = '', options = {}) {
        const bases = [activeTmdbBase, ...TMDB_API_BASES.filter(base => base !== activeTmdbBase)];
        const querySuffix = `api_key=${config.tmdbApiKey}${params ? '&' + params : ''}`;
        let lastError = null;

        for (const base of bases) {
            if (options.signal?.aborted) return null;
            const url = `${base}${endpoint}?${querySuffix}`;

            try {
                const response = await fetchWithTimeout(url, options.signal, options.timeoutMs);
                const contentType = response.headers.get('content-type') || '';
                const isJson = contentType.includes('application/json');

                if (!response.ok) {
                    if (isJson && response.status < 500 && response.status !== 405 && response.status !== 429) {
                        console.error(`TMDB API HTTP Error: ${response.status} (${base}${endpoint})`);
                        return null;
                    }
                    lastError = new Error(`HTTP Error: ${response.status} from ${base}`);
                    continue;
                }

                if (!isJson) {
                    // Skip non-JSON responses (e.g. SPA index.html fallback when /api/tmdb isn't proxied)
                    lastError = new Error(`Unexpected content-type "${contentType}" from ${base}`);
                    continue;
                }

                const data = await response.json();
                activeTmdbBase = base;
                return data;
            } catch (error) {
                if (error?.name === 'AbortError' || options.signal?.aborted) return null;
                lastError = error;
                if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
            }
        }

        if (lastError) {
            console.error('TMDB API Fetch Error:', lastError);
        }
        return null;
    },

    search(query, options = {}) {
        return this.fetch('/search/multi', `query=${encodeURIComponent(query)}&include_adult=false`, options);
    },

    async trending(mediaType = 'all', window = 'week', options = {}) {
        const cacheKey = `trending-${mediaType}-${window}`;
        if (cache.has(cacheKey)) return cache.get(cacheKey);
        const data = await this.fetch(`/trending/${mediaType}/${window}`, '', options);
        if (data?.results) setCache(cacheKey, data);
        return data;
    },

    async topRated(mediaType = 'movie', options = {}) {
        const endpointType = resolveEndpointType(mediaType);
        const cacheKey = `top-rated-${endpointType}`;
        if (cache.has(cacheKey)) return cache.get(cacheKey);
        const data = await this.fetch(`/${endpointType}/top_rated`, '', options);
        if (data?.results) setCache(cacheKey, data);
        return data;
    },

    getCachedDetails(id, type) {
        if (!id) return null;
        const endpointType = resolveEndpointType(type);
        return cache.get(`${endpointType}-${id}`) || null;
    },

    async getDetails(id, type) {
        if (!id) return null;
        const endpointType = resolveEndpointType(type);
        const cacheKey = `${endpointType}-${id}`;

        if (cache.has(cacheKey)) {
            return cache.get(cacheKey);
        }
        if (inFlight.has(cacheKey)) {
            return inFlight.get(cacheKey);
        }

        const promise = this.fetch(
            `/${endpointType}/${id}`,
            'append_to_response=watch/providers,external_ids,videos,credits'
        )
            .then((data) => {
                inFlight.delete(cacheKey);
                if (data) {
                    setCache(cacheKey, data);
                    if (data.credits) setCache(`credits-${endpointType}-${id}`, data.credits);
                    if (data.videos) setCache(`videos-${endpointType}-${id}`, data.videos);
                }
                return data;
            })
            .catch(() => {
                inFlight.delete(cacheKey);
                return null;
            });

        inFlight.set(cacheKey, promise);
        return promise;
    },

    getCachedSeasonDetails(tvId, seasonNumber) {
        if (!tvId) return null;
        return cache.get(`tv-${tvId}-season-${seasonNumber}`) || null;
    },

    async getSeasonDetails(tvId, seasonNumber) {
        if (!tvId) return null;
        const cacheKey = `tv-${tvId}-season-${seasonNumber}`;
        if (cache.has(cacheKey)) return cache.get(cacheKey);
        if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);

        const promise = this.fetch(`/tv/${tvId}/season/${seasonNumber}`)
            .then((data) => {
                inFlight.delete(cacheKey);
                if (data) setCache(cacheKey, data);
                return data;
            })
            .catch(() => {
                inFlight.delete(cacheKey);
                return null;
            });

        inFlight.set(cacheKey, promise);
        return promise;
    },

    async getSeasonsBatch(tvId, seasonNumbers = [], { concurrency = 5, onSeasonLoaded, isCancelled } = {}) {
        const loaded = {};
        const failed = [];
        const uniqueSeasons = [...new Set(seasonNumbers.map(Number).filter(n => Number.isFinite(n) && n > 0))];
        const toFetch = [];

        for (const sNum of uniqueSeasons) {
            const cached = this.getCachedSeasonDetails(tvId, sNum);
            if (cached) {
                loaded[sNum] = cached;
            } else {
                toFetch.push(sNum);
            }
        }

        if (Object.keys(loaded).length > 0 && onSeasonLoaded && !isCancelled?.()) {
            onSeasonLoaded({ ...loaded });
        }

        let nextIdx = 0;
        const workerCount = Math.min(Math.max(1, concurrency), toFetch.length);

        const worker = async () => {
            while (nextIdx < toFetch.length) {
                if (isCancelled?.()) return;
                const currentIdx = nextIdx++;
                const sNum = toFetch[currentIdx];
                const data = await this.getSeasonDetails(tvId, sNum);
                if (isCancelled?.()) return;
                if (data) {
                    loaded[sNum] = data;
                    if (onSeasonLoaded) onSeasonLoaded({ [sNum]: data });
                } else {
                    failed.push(sNum);
                }
            }
        };

        await Promise.all(Array.from({ length: workerCount }, worker));
        return { loaded, failed };
    },

    async getCredits(id, type) {
        if (!id) return null;
        const endpointType = resolveEndpointType(type);
        const cacheKey = `credits-${endpointType}-${id}`;
        if (cache.has(cacheKey)) return cache.get(cacheKey);
        if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);

        const promise = this.fetch(`/${endpointType}/${id}/credits`)
            .then((data) => {
                inFlight.delete(cacheKey);
                if (data) setCache(cacheKey, data);
                return data;
            })
            .catch(() => {
                inFlight.delete(cacheKey);
                return null;
            });

        inFlight.set(cacheKey, promise);
        return promise;
    },

    async getVideos(id, type) {
        if (!id) return null;
        const endpointType = resolveEndpointType(type);
        const cacheKey = `videos-${endpointType}-${id}`;
        if (cache.has(cacheKey)) return cache.get(cacheKey);
        if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);

        const promise = this.fetch(`/${endpointType}/${id}/videos`)
            .then((data) => {
                inFlight.delete(cacheKey);
                if (data) setCache(cacheKey, data);
                return data;
            })
            .catch(() => {
                inFlight.delete(cacheKey);
                return null;
            });

        inFlight.set(cacheKey, promise);
        return promise;
    }
};

// Client service for IMDb episode ratings via our server-side /api/omdb proxy
// Caches responses in memory and localStorage so single-user quota usage stays near zero.

const CACHE_PREFIX = 'reelcase:omdb:v1:';
const ENDED_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for ended/canceled shows
const ACTIVE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours for returning/airing shows
const NEGATIVE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours when season isn't found on OMDb
const MAX_MEM_ENTRIES = 360;

const memCache = new Map();
const inFlight = new Map();

// Session-scoped status when proxy is missing/unconfigured/rate-limited/bad key
let sessionErrorCode = null; // 'unconfigured' | 'auth' | 'rate_limit' | null

const makeKey = (imdbId, seasonNumber) => `${imdbId}:s${seasonNumber}`;

const canUseStorage = () => {
    try {
        return typeof window !== 'undefined' && Boolean(window.localStorage);
    } catch {
        return false;
    }
};

const pruneOldStorageEntries = () => {
    if (!canUseStorage()) return;
    try {
        const now = Date.now();
        const entries = [];
        for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i);
            if (!k || !k.startsWith(CACHE_PREFIX)) continue;
            try {
                const raw = window.localStorage.getItem(k);
                const parsed = raw ? JSON.parse(raw) : null;
                if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= now) {
                    window.localStorage.removeItem(k);
                } else {
                    entries.push({ k, savedAt: Number(parsed.savedAt) || 0 });
                }
            } catch {
                window.localStorage.removeItem(k);
            }
        }
        // If still crowded, drop oldest 25 entries
        if (entries.length > 250) {
            entries.sort((a, b) => a.savedAt - b.savedAt);
            for (const entry of entries.slice(0, 25)) {
                window.localStorage.removeItem(entry.k);
            }
        }
    } catch {
        // Ignore storage errors
    }
};

const setMemCache = (key, entry) => {
    if (memCache.has(key)) memCache.delete(key);
    memCache.set(key, entry);
    if (memCache.size > MAX_MEM_ENTRIES) {
        const oldest = memCache.keys().next().value;
        memCache.delete(oldest);
    }
};

const readCache = (imdbId, seasonNumber) => {
    const key = makeKey(imdbId, seasonNumber);
    const now = Date.now();

    if (memCache.has(key)) {
        const entry = memCache.get(key);
        if (entry && entry.expiresAt > now) return entry.data;
        memCache.delete(key);
    }

    if (!canUseStorage()) return undefined;
    try {
        const raw = window.localStorage.getItem(`${CACHE_PREFIX}${key}`);
        if (!raw) return undefined;
        const entry = JSON.parse(raw);
        if (!entry || typeof entry.expiresAt !== 'number' || entry.expiresAt <= now) {
            window.localStorage.removeItem(`${CACHE_PREFIX}${key}`);
            return undefined;
        }
        setMemCache(key, entry);
        return entry.data;
    } catch {
        return undefined;
    }
};

const writeCache = (imdbId, seasonNumber, data, ttlMs) => {
    const key = makeKey(imdbId, seasonNumber);
    const now = Date.now();
    const entry = { data, savedAt: now, expiresAt: now + ttlMs };
    setMemCache(key, entry);

    if (!canUseStorage()) return;
    const serialized = JSON.stringify(entry);
    try {
        window.localStorage.setItem(`${CACHE_PREFIX}${key}`, serialized);
    } catch {
        // Try pruning expired/old cache entries once before giving up
        pruneOldStorageEntries();
        try {
            window.localStorage.setItem(`${CACHE_PREFIX}${key}`, serialized);
        } catch {
            // Storage full or blocked
        }
    }
};

const parseOmdbRating = (val) => {
    if (!val || val === 'N/A') return null;
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0 || num > 10) return null;
    return num;
};

const normalizeOmdbSeason = (payload) => {
    if (!payload || payload.Response !== 'True' || !Array.isArray(payload.Episodes)) {
        return null;
    }
    const episodes = {};
    for (const ep of payload.Episodes) {
        const epNum = Number(ep?.Episode);
        if (!Number.isFinite(epNum) || epNum <= 0) continue;
        const rating = parseOmdbRating(ep.imdbRating);
        const imdbId = typeof ep.imdbID === 'string' && /^tt\d{6,10}$/.test(ep.imdbID) ? ep.imdbID : null;
        episodes[epNum] = {
            episode_number: epNum,
            name: ep.Title && ep.Title !== 'N/A' ? ep.Title : null,
            air_date: ep.Released && ep.Released !== 'N/A' ? ep.Released : null,
            raw_rating: rating,
            imdb_id: imdbId
        };
    }
    return {
        notFound: false,
        episodes
    };
};

const classifyErrorCode = (status, errorText) => {
    const lower = String(errorText || '').toLowerCase();
    if (status === 503 || lower.includes('not configured')) return 'unconfigured';
    if (status === 401 || lower.includes('invalid api key') || lower.includes('no api key')) return 'auth';
    if (status === 429 || lower.includes('request limit reached')) return 'rate_limit';
    return null;
};

const fetchWithTimeout = async (url, timeoutMs = 8000) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { signal: controller.signal });
    } finally {
        clearTimeout(timeoutId);
    }
};

export const isShowEnded = (status) => {
    const s = String(status || '').toLowerCase();
    return s === 'ended' || s === 'canceled' || s === 'cancelled';
};

export const omdb = {
    resetSessionError() {
        sessionErrorCode = null;
    },

    getSessionError() {
        return sessionErrorCode;
    },

    getCachedSeason(imdbId, seasonNumber) {
        if (!imdbId || !/^tt\d{6,10}$/.test(imdbId)) return undefined;
        const cached = readCache(imdbId, seasonNumber);
        if (cached === undefined) return undefined;
        return cached?.notFound ? null : cached;
    },

    async getSeason(imdbId, seasonNumber, { isEnded = false } = {}) {
        if (!imdbId || !/^tt\d{6,10}$/.test(imdbId)) {
            return { data: null, errorCode: 'invalid_id' };
        }

        const cached = readCache(imdbId, seasonNumber);
        if (cached !== undefined) {
            return { data: cached?.notFound ? null : cached, errorCode: null };
        }

        if (sessionErrorCode) {
            return { data: null, errorCode: sessionErrorCode };
        }

        const key = makeKey(imdbId, seasonNumber);
        if (inFlight.has(key)) {
            return inFlight.get(key);
        }

        const ttlMs = isEnded ? ENDED_TTL_MS : ACTIVE_TTL_MS;

        const promise = (async () => {
            try {
                const res = await fetchWithTimeout(
                    `/api/omdb?i=${encodeURIComponent(imdbId)}&season=${encodeURIComponent(seasonNumber)}`
                );
                const contentType = res.headers.get('content-type') || '';

                if (!contentType.includes('application/json')) {
                    // e.g. SPA HTML fallback when hosted without /api/omdb
                    sessionErrorCode = 'unconfigured';
                    return { data: null, errorCode: 'unconfigured' };
                }

                const payload = await res.json();
                const errorCode = classifyErrorCode(res.status, payload?.Error);

                if (errorCode) {
                    sessionErrorCode = errorCode;
                    return { data: null, errorCode };
                }

                if (!res.ok) {
                    return { data: null, errorCode: 'network' };
                }

                if (payload?.Response === 'False') {
                    const lowerErr = String(payload?.Error || '').toLowerCase();
                    if (lowerErr.includes('not found') || lowerErr.includes('incorrect imdb')) {
                        writeCache(imdbId, seasonNumber, { notFound: true }, NEGATIVE_TTL_MS);
                        return { data: null, errorCode: null };
                    }
                    return { data: null, errorCode: 'network' };
                }

                const normalized = normalizeOmdbSeason(payload);
                if (normalized) {
                    writeCache(imdbId, seasonNumber, normalized, ttlMs);
                    return { data: normalized, errorCode: null };
                }

                return { data: null, errorCode: 'network' };
            } catch {
                return { data: null, errorCode: 'network' };
            } finally {
                inFlight.delete(key);
            }
        })();

        inFlight.set(key, promise);
        return promise;
    },

    async getSeasonsBatch(imdbId, seasonNumbers = [], { isEnded = false, concurrency = 4, onSeasonLoaded, isCancelled } = {}) {
        const loaded = {};
        const failed = [];
        let fatalErrorCode = null;

        if (!imdbId || !/^tt\d{6,10}$/.test(imdbId)) {
            return { loaded, failed, errorCode: 'invalid_id' };
        }

        const uniqueSeasons = [...new Set(seasonNumbers.map(Number).filter(n => Number.isFinite(n) && n > 0))];
        const toFetch = [];

        for (const sNum of uniqueSeasons) {
            const cached = readCache(imdbId, sNum);
            if (cached !== undefined) {
                if (!cached?.notFound) {
                    loaded[sNum] = cached;
                }
            } else {
                toFetch.push(sNum);
            }
        }

        if (Object.keys(loaded).length > 0 && onSeasonLoaded && !isCancelled?.()) {
            onSeasonLoaded({ ...loaded });
        }

        if (toFetch.length === 0) {
            return { loaded, failed, errorCode: null };
        }

        if (sessionErrorCode) {
            return { loaded, failed: toFetch, errorCode: sessionErrorCode };
        }

        let nextIdx = 0;
        const workerCount = Math.min(Math.max(1, concurrency), toFetch.length);

        const worker = async () => {
            while (nextIdx < toFetch.length) {
                if (isCancelled?.() || fatalErrorCode) return;
                const sNum = toFetch[nextIdx++];
                const result = await this.getSeason(imdbId, sNum, { isEnded });
                if (isCancelled?.()) return;

                if (result.errorCode && result.errorCode !== 'network') {
                    fatalErrorCode = result.errorCode;
                    return;
                }

                if (result.data) {
                    loaded[sNum] = result.data;
                    if (onSeasonLoaded) onSeasonLoaded({ [sNum]: result.data });
                } else if (result.errorCode === 'network') {
                    failed.push(sNum);
                }
            }
        };

        await Promise.all(Array.from({ length: workerCount }, worker));
        return { loaded, failed, errorCode: fatalErrorCode };
    }
};

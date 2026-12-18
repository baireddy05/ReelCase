import { config } from './config.js';

const cache = new Map();
const inFlight = new Map();
const MAX_CACHE_ENTRIES = 100;

const setCache = (key, value) => {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, value);
    if (cache.size > MAX_CACHE_ENTRIES) {
        cache.delete(cache.keys().next().value);
    }
};

export const api = {
    async fetch(endpoint, params = '', options = {}) {
        try {
            const url = `${config.tmdbBaseUrl}${endpoint}?api_key=${config.tmdbApiKey}${params ? '&' + params : ''}`;
            const response = await fetch(url, { signal: options.signal });
            if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
            return await response.json();
        } catch (error) {
            if (error?.name === 'AbortError') return null;
            console.error("API Fetch Error:", error);
            return null;
        }
    },

    search(query, options = {}) {
        return this.fetch(`/search/multi`, `query=${encodeURIComponent(query)}`, options);
    },

    async getDetails(id, type) {
        if (!id) return null;
        const endpointType = type === 'series' || type === 'tv' ? 'tv' : 'movie';
        const cacheKey = `${endpointType}-${id}`;

        if (cache.has(cacheKey)) {
            return cache.get(cacheKey);
        }
        if (inFlight.has(cacheKey)) {
            return inFlight.get(cacheKey);
        }

        const promise = this.fetch(`/${endpointType}/${id}`, `append_to_response=watch/providers,external_ids`)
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

    async getSeasonDetails(seriesId, seasonNumber) {
        if (!seriesId) return null;
        const cacheKey = `tv-${seriesId}-season-${seasonNumber}`;
        if (cache.has(cacheKey)) {
            return cache.get(cacheKey);
        }

        const data = await this.fetch(`/tv/${seriesId}/season/${seasonNumber}`);
        if (data) {
            setCache(cacheKey, data);
        }
        return data;
    }
};

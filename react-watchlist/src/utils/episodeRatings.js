// Utilities for SeriesGraph-style episode rating tiers, stats, and formatting

export const RATING_TIERS = [
    { key: 'cinema', label: 'Absolute Cinema', shortLabel: 'Cinema', range: '9.5–10', min: 9.5 },
    { key: 'awesome', label: 'Awesome', shortLabel: 'Awesome', range: '9.0–9.4', min: 9.0 },
    { key: 'great', label: 'Great', shortLabel: 'Great', range: '8.0–8.9', min: 8.0 },
    { key: 'good', label: 'Good', shortLabel: 'Good', range: '7.0–7.9', min: 7.0 },
    { key: 'average', label: 'Average', shortLabel: 'Average', range: '6.0–6.9', min: 6.0 },
    { key: 'bad', label: 'Bad', shortLabel: 'Bad', range: '5.0–5.9', min: 5.0 },
    { key: 'garbage', label: 'Garbage', shortLabel: 'Garbage', range: '< 5.0', min: 0.1 }
];

export const UNRATED_TIER = {
    key: 'unrated',
    label: 'Unrated',
    shortLabel: 'Unrated',
    range: 'N/A',
    min: 0
};

export const roundRating = (raw) => {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return null;
    return Math.round(num * 10) / 10;
};

export const formatRating = (raw) => {
    const rounded = roundRating(raw);
    return rounded === null ? '?' : rounded.toFixed(1);
};

// Classify using the 1-decimal displayed score so "9.0" always matches Awesome, "9.5" matches Absolute Cinema, etc.
export const getRatingTier = (raw) => {
    const rounded = roundRating(raw);
    if (rounded === null) return UNRATED_TIER;
    for (const tier of RATING_TIERS) {
        if (rounded >= tier.min) return tier;
    }
    return RATING_TIERS[RATING_TIERS.length - 1];
};

export const isEpisodeWatched = (seasonNumber, episodeNumber, progressState) => {
    if (!progressState?.isInWatchlist) return false;
    if (progressState.isCompleted) return true;
    const s = Number(seasonNumber);
    const e = Number(episodeNumber);
    const curS = Number(progressState.currentSeason) || 1;
    const curE = Number(progressState.currentEpisode) || 0;
    if (curE <= 0 && curS <= 1) return false;
    if (s < curS) return true;
    if (s === curS) return e <= curE;
    return false;
};

export const formatAirDate = (dateStr) => {
    if (!dateStr) return '';
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return String(dateStr);
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (Number.isNaN(date.getTime())) return String(dateStr);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export const isUpcomingAirDate = (dateStr) => {
    if (!dateStr) return false;
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return false;
    const airTime = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return airTime > today;
};

export const formatVoteCount = (count) => {
    const num = Number(count);
    if (!Number.isFinite(num) || num <= 0) return '0 votes';
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M votes`;
    if (num >= 10000) return `${Math.round(num / 1000)}k votes`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}k votes`;
    return `${num.toLocaleString('en-US')} ${num === 1 ? 'vote' : 'votes'}`;
};

export const buildSeasonModel = (seasonMeta, seasonData) => {
    const seasonNumber = seasonMeta.season_number;
    const rawEpisodes = Array.isArray(seasonData?.episodes) ? seasonData.episodes : [];
    const expectedCount = Math.max(Number(seasonMeta.episode_count) || 0, rawEpisodes.length);

    const byEpNum = new Map();
    for (const ep of rawEpisodes) {
        const epNum = Number(ep?.episode_number);
        if (Number.isFinite(epNum) && epNum > 0) {
            const rawVote = Number(ep.vote_average);
            const voteCount = Number(ep.vote_count) || 0;
            const hasRating = Number.isFinite(rawVote) && rawVote > 0 && voteCount > 0;
            const rounded = hasRating ? roundRating(rawVote) : null;
            byEpNum.set(epNum, {
                id: ep.id || `${seasonNumber}-${epNum}`,
                season_number: seasonNumber,
                episode_number: epNum,
                name: ep.name || `Episode ${epNum}`,
                overview: ep.overview || '',
                air_date: ep.air_date || '',
                runtime: Number(ep.runtime) > 0 ? Number(ep.runtime) : null,
                still_path: ep.still_path || null,
                raw_rating: hasRating ? rawVote : null,
                rating: rounded,
                vote_count: voteCount,
                tier: getRatingTier(rounded),
                upcoming: isUpcomingAirDate(ep.air_date),
                placeholder: false
            });
        }
    }

    const episodes = [];
    for (let epNum = 1; epNum <= expectedCount; epNum++) {
        if (byEpNum.has(epNum)) {
            episodes.push(byEpNum.get(epNum));
        } else {
            episodes.push({
                id: `placeholder-${seasonNumber}-${epNum}`,
                season_number: seasonNumber,
                episode_number: epNum,
                name: `Episode ${epNum}`,
                overview: '',
                air_date: '',
                runtime: null,
                still_path: null,
                raw_rating: null,
                rating: null,
                vote_count: 0,
                tier: UNRATED_TIER,
                upcoming: false,
                placeholder: true
            });
        }
    }

    let sum = 0;
    let ratedCount = 0;
    let totalVotes = 0;
    for (const ep of episodes) {
        if (ep.raw_rating !== null) {
            sum += ep.raw_rating;
            ratedCount++;
            totalVotes += ep.vote_count;
        }
    }

    const rawAvg = ratedCount > 0 ? sum / ratedCount : null;
    const avg = rawAvg !== null ? roundRating(rawAvg) : null;

    return {
        season_number: seasonNumber,
        name: seasonMeta.name || seasonData?.name || `Season ${seasonNumber}`,
        episodes,
        episodeByNumber: byEpNum,
        episodeCount: episodes.length,
        ratedCount,
        totalVotes,
        avg,
        avgTier: getRatingTier(avg),
        loaded: Boolean(seasonData)
    };
};

export const computeShowRatingStats = (regularSeasons, seasonsDataByNumber) => {
    const seasons = regularSeasons.map((meta) => buildSeasonModel(meta, seasonsDataByNumber[meta.season_number] || null));
    const tierCounts = Object.fromEntries(RATING_TIERS.map((t) => [t.key, 0]));

    const ratedEpisodes = [];
    let totalSum = 0;
    let totalVotes = 0;
    let totalEpisodes = 0;
    let maxEpisodes = 0;

    for (const s of seasons) {
        totalEpisodes += s.episodeCount;
        if (s.episodeCount > maxEpisodes) maxEpisodes = s.episodeCount;
        for (const ep of s.episodes) {
            if (ep.raw_rating !== null && ep.rating !== null) {
                totalSum += ep.raw_rating;
                totalVotes += ep.vote_count;
                ratedEpisodes.push(ep);
                if (tierCounts[ep.tier.key] !== undefined) {
                    tierCounts[ep.tier.key]++;
                }
            }
        }
    }

    const overallAvg = ratedEpisodes.length > 0 ? roundRating(totalSum / ratedEpisodes.length) : null;

    const sortedByBest = [...ratedEpisodes].sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating;
        if (b.raw_rating !== a.raw_rating) return b.raw_rating - a.raw_rating;
        return b.vote_count - a.vote_count;
    });

    const sortedByWorst = [...ratedEpisodes].sort((a, b) => {
        if (a.rating !== b.rating) return a.rating - b.rating;
        if (a.raw_rating !== b.raw_rating) return a.raw_rating - b.raw_rating;
        return b.vote_count - a.vote_count;
    });

    return {
        seasons,
        tierCounts,
        overallAvg,
        overallTier: getRatingTier(overallAvg),
        ratedCount: ratedEpisodes.length,
        totalEpisodes,
        totalVotes,
        maxEpisodes,
        topEpisodes: sortedByBest.slice(0, 6),
        highestEpisode: sortedByBest[0] || null,
        lowestEpisode: sortedByWorst[0] || null
    };
};

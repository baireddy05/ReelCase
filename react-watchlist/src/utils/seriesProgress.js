// Utility to calculate series progress metrics, categories, and watch time statistics

export const getSeriesCategory = (series) => {
    if (!series) return 'plan';
    if (series.watched === true || series.status === 'completed') return 'completed';
    if (series.status === 'watching' || Number(series.currentEpisode) > 0) return 'watching';
    return 'plan';
};

export const getEpisodeRuntime = (item) => {
    const first = Array.isArray(item?.episode_run_time) ? Number(item.episode_run_time[0]) : 0;
    if (Number.isFinite(first) && first > 0) return first;
    const last = Number(item?.last_episode_to_air?.runtime);
    if (Number.isFinite(last) && last > 0) return last;
    const avg = Number(item?.avg_runtime);
    if (Number.isFinite(avg) && avg > 0) return avg;
    return 45;
};

export const calculateSeriesProgress = (item) => {
    if (!item) {
        return {
            watchedCount: 0,
            totalCount: 0,
            hasKnownTotal: false,
            percentage: 0,
            currentSeason: 1,
            currentEpisode: 0,
            totalSeasons: 1,
            seasonEpisodeCount: 0,
            nextEpisode: null,
            remainingCount: 0,
            remainingHours: 0
        };
    }

    const seasonsDetail = Array.isArray(item.seasons_detail) ? item.seasons_detail : [];
    const totalSeasons = Math.max(
        1,
        Number(item.total_seasons) || Number(item.number_of_seasons) || (seasonsDetail.length > 0 ? seasonsDetail.length : 1)
    );

    // Total episodes in regular seasons
    let totalCount = Number(item.total_episodes) || Number(item.number_of_episodes) || 0;
    if (totalCount === 0 && seasonsDetail.length > 0) {
        totalCount = seasonsDetail.reduce((acc, s) => acc + (Number(s.episode_count) || 0), 0);
    }
    const hasKnownTotal = totalCount > 0;

    const currentSeason = Math.max(1, Number(item.currentSeason) || 1);
    const currentEpisode = Math.max(0, Number(item.currentEpisode) || 0);

    // Current season's episode count
    const curSeasonObj = seasonsDetail.find(s => s.season_number === currentSeason);
    const seasonEpisodeCount = Number(curSeasonObj?.episode_count)
        || (hasKnownTotal && seasonsDetail.length === 0 ? Math.ceil(totalCount / totalSeasons) : 0);

    // Calculate total episodes watched across all seasons
    let watchedCount = 0;
    const isCompleted = item.watched === true || item.status === 'completed';

    if (isCompleted) {
        watchedCount = hasKnownTotal ? totalCount : currentEpisode;
    } else if (seasonsDetail.length > 0) {
        for (const s of seasonsDetail) {
            const epCount = Number(s.episode_count) || 0;
            if (s.season_number < currentSeason) {
                watchedCount += epCount;
            } else if (s.season_number === currentSeason) {
                watchedCount += epCount > 0 ? Math.min(currentEpisode, epCount) : currentEpisode;
            }
        }
    } else if (hasKnownTotal) {
        const avgPerSeason = totalCount / totalSeasons;
        watchedCount = Math.min(totalCount, Math.round(((currentSeason - 1) * avgPerSeason) + currentEpisode));
    } else {
        watchedCount = currentEpisode;
    }

    if (hasKnownTotal) {
        watchedCount = Math.min(totalCount, Math.max(0, watchedCount));
    }

    const percentage = isCompleted
        ? 100
        : (hasKnownTotal ? Math.min(100, Math.max(0, Math.round((watchedCount / totalCount) * 100))) : 0);

    const remainingCount = hasKnownTotal ? Math.max(0, totalCount - watchedCount) : 0;
    const avgEpisodeDuration = getEpisodeRuntime(item);
    const remainingHours = Math.round(((remainingCount * avgEpisodeDuration) / 60) * 10) / 10;

    // Next up episode indicator
    let nextEpisode;
    if (isCompleted || (hasKnownTotal && percentage === 100)) {
        nextEpisode = 'Completed';
    } else if (currentEpisode === 0) {
        nextEpisode = `Start S${currentSeason} · E1`;
    } else if (seasonEpisodeCount > 0 && currentEpisode < seasonEpisodeCount) {
        nextEpisode = `Next: S${currentSeason} · E${currentEpisode + 1}`;
    } else if (seasonEpisodeCount === 0) {
        nextEpisode = `Next: S${currentSeason} · E${currentEpisode + 1}`;
    } else {
        const nextSeasonNum = currentSeason + 1;
        const nextSeasonExists = seasonsDetail.some(s => s.season_number === nextSeasonNum) || nextSeasonNum <= totalSeasons;
        nextEpisode = nextSeasonExists ? `Next: S${nextSeasonNum} · E1` : 'Final episode watched';
    }

    return {
        watchedCount,
        totalCount,
        hasKnownTotal,
        percentage,
        currentSeason,
        currentEpisode,
        totalSeasons,
        seasonEpisodeCount,
        nextEpisode,
        remainingCount,
        remainingHours
    };
};

export const calculateWatchTimeStats = (movies = [], series = []) => {
    let movieMinutes = 0;
    let watchedMoviesCount = 0;
    for (const m of movies) {
        if (m.watched) {
            watchedMoviesCount++;
            const rt = Number(m.runtime);
            movieMinutes += (Number.isFinite(rt) && rt > 0 ? rt : 115);
        }
    }

    let seriesMinutes = 0;
    let watchedEpisodesCount = 0;
    let completedSeriesCount = 0;
    let watchingSeriesCount = 0;

    for (const s of series) {
        const cat = getSeriesCategory(s);
        if (cat === 'completed') completedSeriesCount++;
        else if (cat === 'watching') watchingSeriesCount++;

        const prog = calculateSeriesProgress(s);
        watchedEpisodesCount += prog.watchedCount;
        seriesMinutes += prog.watchedCount * getEpisodeRuntime(s);
    }

    const totalMinutes = Math.round(movieMinutes + seriesMinutes);
    const totalHours = Math.floor(totalMinutes / 60);
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;

    let formattedWatchTime = '0h';
    if (days > 0) {
        formattedWatchTime = `${days}d ${remHours}h`;
    } else if (totalHours > 0) {
        formattedWatchTime = `${totalHours}h`;
    } else if (totalMinutes > 0) {
        formattedWatchTime = `${totalMinutes}m`;
    }

    return {
        totalMinutes,
        totalHours,
        days,
        remHours,
        formattedWatchTime,
        watchedMoviesCount,
        watchedEpisodesCount,
        completedSeriesCount,
        watchingSeriesCount
    };
};

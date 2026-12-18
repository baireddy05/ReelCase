import React, { useMemo, memo } from 'react';
import { calculateWatchTimeStats } from '../utils/seriesProgress';

const StatsBar = memo(({ movies = [], series = [] }) => {
    const stats = useMemo(() => calculateWatchTimeStats(movies, series), [movies, series]);
    const totalTitles = movies.length + series.length;

    if (totalTitles === 0) return null;

    const totalWatchedTitles = stats.watchedMoviesCount + stats.completedSeriesCount;
    const completionPct = Math.round((totalWatchedTitles / totalTitles) * 100);

    return (
        <section className="stats-strip" aria-label="Library summary">
            <div className="stats-cell" title={`${stats.watchedMoviesCount} of ${movies.length} movies watched`}>
                <span className="stats-label">Movies</span>
                <div className="stats-value-row">
                    <span className="stats-value">{movies.length}</span>
                    <span className="stats-meta">{stats.watchedMoviesCount} watched</span>
                </div>
            </div>

            <div className="stats-cell" title={`${stats.watchingSeriesCount} active, ${stats.completedSeriesCount} completed`}>
                <span className="stats-label">Series</span>
                <div className="stats-value-row">
                    <span className="stats-value">{series.length}</span>
                    <span className="stats-meta">{stats.watchingSeriesCount} watching</span>
                </div>
            </div>

            <div className="stats-cell" title={`${stats.watchedEpisodesCount} episodes watched`}>
                <span className="stats-label">Episodes</span>
                <div className="stats-value-row">
                    <span className="stats-value">{stats.watchedEpisodesCount}</span>
                    <span className="stats-meta">logged</span>
                </div>
            </div>

            <div className="stats-cell" title="Estimated cumulative watch time">
                <span className="stats-label">Watch time</span>
                <div className="stats-value-row">
                    <span className="stats-value">{stats.formattedWatchTime}</span>
                    <span className="stats-meta">estimated</span>
                </div>
            </div>

            <div className="stats-cell stats-cell--completion" title={`${totalWatchedTitles} of ${totalTitles} titles finished`}>
                <div className="stats-completion-head">
                    <span className="stats-label">Completed</span>
                    <span className="stats-value stats-value--accent">{completionPct}%</span>
                </div>
                <div className="progress-track" aria-hidden="true">
                    <div className="progress-fill" style={{ width: `${completionPct}%` }} />
                </div>
            </div>
        </section>
    );
});

StatsBar.displayName = 'StatsBar';

export default StatsBar;

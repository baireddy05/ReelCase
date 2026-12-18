import React from 'react';
import { Film, Tv, Compass } from 'lucide-react';
import { useWatchlist } from '../contexts/WatchlistContext';

const formatBadge = (count) => (count > 99 ? '99+' : String(count));

const BottomNav = ({ activeTab, setActiveTab }) => {
    const { watchlist } = useWatchlist();

    const items = [
        { id: 'movies', label: 'Movies', Icon: Film, count: watchlist.movies.length },
        { id: 'series', label: 'Series', Icon: Tv, count: watchlist.series.length },
        { id: 'discover', label: 'Discover', Icon: Compass, count: 0 }
    ];

    return (
        <nav className="bottom-nav mobile-only" aria-label="Library navigation">
            {items.map(({ id, label, Icon, count }) => {
                const isActive = activeTab === id;
                return (
                    <button
                        key={id}
                        type="button"
                        className={`nav-item ${isActive ? 'active' : ''}`}
                        onClick={() => {
                            setActiveTab(id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        aria-current={isActive ? 'page' : undefined}
                    >
                        <div className="nav-icon-wrap">
                            <Icon size={19} aria-hidden="true" />
                            {count > 0 && (
                                <span className="nav-badge" aria-label={`${count} saved`}>
                                    {formatBadge(count)}
                                </span>
                            )}
                        </div>
                        <span>{label}</span>
                    </button>
                );
            })}
        </nav>
    );
};

export default BottomNav;

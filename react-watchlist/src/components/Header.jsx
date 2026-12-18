import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useWatchlist } from '../contexts/WatchlistContext';
import { Moon, Sun, LogIn, LogOut, Film, Tv, Compass } from 'lucide-react';

const TABS = [
    { id: 'movies', label: 'Movies', Icon: Film },
    { id: 'series', label: 'Series', Icon: Tv },
    { id: 'discover', label: 'Discover', Icon: Compass }
];

const Header = ({ activeTab, setActiveTab, setShowAuthModal, isDarkMode, setIsDarkMode }) => {
    const { user, authLoading, logout } = useAuth();
    const { watchlist } = useWatchlist();
    const [avatarFailed, setAvatarFailed] = useState(false);

    useEffect(() => {
        setAvatarFailed(false);
    }, [user?.photoURL]);

    useEffect(() => {
        const theme = isDarkMode ? 'dark' : 'light';
        document.body.classList.toggle('dark-mode', isDarkMode);
        document.documentElement.setAttribute('data-theme', theme);
        const meta = document.getElementById('themeColorMeta');
        if (meta) {
            meta.setAttribute('content', isDarkMode ? '#0b0d12' : '#f4f4f1');
        }
    }, [isDarkMode]);

    const displayName = user?.displayName || user?.email?.split('@')[0] || '';
    const initial = displayName ? displayName.charAt(0).toUpperCase() : 'U';

    const handleBrandClick = () => {
        if (user) {
            setActiveTab('movies');
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleTabKeyDown = useCallback((e, idx) => {
        let nextIdx = null;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = TABS.length - 1;
        if (nextIdx === null) return;
        e.preventDefault();
        const nextTab = TABS[nextIdx];
        setActiveTab(nextTab.id);
        document.getElementById(`nav-tab-${nextTab.id}`)?.focus();
    }, [setActiveTab]);

    const getCount = (tabId) => {
        if (!user) return null;
        if (tabId === 'movies') return watchlist.movies.length;
        if (tabId === 'series') return watchlist.series.length;
        return null;
    };

    return (
        <header className="site-header">
            <div className="wrap header-inner">
                <a className="skip-link" href="#main-content">Skip to content</a>

                <button
                    type="button"
                    className="brand-logo"
                    onClick={handleBrandClick}
                    aria-label="Reelcase home"
                >
                    <img
                        src="/logo.svg"
                        alt=""
                        className="app-logo-img"
                        width={32}
                        height={32}
                        onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = '/logo.png';
                        }}
                    />
                    <span className="brand-wordmark">Reelcase</span>
                </button>

                {user && (
                    <nav className="header-nav desktop-only" aria-label="Primary navigation">
                        <div className="header-tablist" role="tablist" aria-label="Library sections">
                            {TABS.map(({ id, label, Icon }, idx) => {
                                const isActive = activeTab === id;
                                const count = getCount(id);
                                return (
                                    <button
                                        key={id}
                                        id={`nav-tab-${id}`}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        aria-controls={`panel-${id}`}
                                        tabIndex={isActive ? 0 : -1}
                                        className={`header-tab ${isActive ? 'active' : ''}`}
                                        onClick={() => setActiveTab(id)}
                                        onKeyDown={(e) => handleTabKeyDown(e, idx)}
                                    >
                                        <Icon size={15} aria-hidden="true" />
                                        <span>{label}</span>
                                        {count !== null && (
                                            <span className="header-tab-count">{count}</span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </nav>
                )}

                <div className="header-actions">
                    <button
                        type="button"
                        className="icon-control-btn"
                        onClick={() => setIsDarkMode((prev) => !prev)}
                        title={isDarkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                        aria-label={isDarkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                    >
                        {isDarkMode ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
                    </button>

                    {!authLoading && (
                        user ? (
                            <div className="user-profile-header">
                                <div className="user-avatar" title={user.email || displayName}>
                                    {user.photoURL && !avatarFailed ? (
                                        <img
                                            src={user.photoURL}
                                            alt={displayName || 'Account avatar'}
                                            className="user-avatar-img"
                                            referrerPolicy="no-referrer"
                                            onError={() => setAvatarFailed(true)}
                                        />
                                    ) : (
                                        <span aria-hidden="true">{initial}</span>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    className="btn btn--secondary header-auth-btn"
                                    onClick={logout}
                                    aria-label="Sign out"
                                    title="Sign out of Reelcase"
                                >
                                    <LogOut size={15} aria-hidden="true" />
                                    <span className="btn-label">Sign out</span>
                                </button>
                            </div>
                        ) : (
                            <button
                                type="button"
                                className="btn btn--primary header-auth-btn"
                                onClick={() => setShowAuthModal(true)}
                            >
                                <LogIn size={15} aria-hidden="true" />
                                <span>Sign in</span>
                            </button>
                        )
                    )}
                </div>
            </div>
        </header>
    );
};

export default Header;

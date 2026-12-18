import React, { useEffect, useRef } from 'react';
import { Search, X, SlidersHorizontal, FileCode, FileJson, Upload } from 'lucide-react';

const LibraryToolbar = ({
    filters,
    activeFilter,
    onFilterChange,
    searchPlaceholder,
    librarySearch,
    onSearchChange,
    sortBy,
    onSortChange,
    sortLabel,
    showExportMenu,
    setShowExportMenu,
    onExportHtml,
    onExportJson,
    onTriggerImport
}) => {
    const menuRef = useRef(null);

    useEffect(() => {
        if (!showExportMenu) return undefined;

        const handleOutside = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                setShowExportMenu(false);
            }
        };
        const handleEsc = (e) => {
            if (e.key === 'Escape') setShowExportMenu(false);
        };

        document.addEventListener('pointerdown', handleOutside);
        document.addEventListener('keydown', handleEsc);
        return () => {
            document.removeEventListener('pointerdown', handleOutside);
            document.removeEventListener('keydown', handleEsc);
        };
    }, [showExportMenu, setShowExportMenu]);

    return (
        <div className="toolbar-row">
            <div className="sub-filters-container" role="group" aria-label="Filter titles">
                {filters.map(({ id, label, count, Icon, highlight, isFav, variant }) => {
                    const isActive = activeFilter === id;
                    const variantClass = variant ? ` pill--${variant}` : '';
                    return (
                        <button
                            key={id}
                            type="button"
                            className={`sub-filter-pill ${isActive ? 'active' : ''} ${highlight ? 'highlight' : ''} ${isFav ? 'fav-pill' : ''}${variantClass}`}
                            onClick={() => onFilterChange(id)}
                            aria-pressed={isActive}
                        >
                            {Icon && (
                                <Icon
                                    size={13}
                                    fill={isFav && isActive ? 'currentColor' : 'none'}
                                    aria-hidden="true"
                                />
                            )}
                            <span>{label}</span>
                            <span className="pill-count mono-num">{count}</span>
                        </button>
                    );
                })}
            </div>

            <div className="toolbar-actions">
                <div className="library-search-wrap">
                    <Search size={14} className="lib-search-icon" aria-hidden="true" />
                    <input
                        type="text"
                        placeholder={searchPlaceholder}
                        value={librarySearch}
                        onChange={(e) => onSearchChange(e.target.value)}
                        className="library-search-input"
                        aria-label={searchPlaceholder}
                    />
                    {librarySearch && (
                        <button
                            type="button"
                            className="clear-lib-search"
                            onClick={() => onSearchChange('')}
                            aria-label="Clear filter text"
                        >
                            <X size={13} aria-hidden="true" />
                        </button>
                    )}
                </div>

                <select
                    className="sort-select"
                    value={sortBy}
                    onChange={(e) => onSortChange(e.target.value)}
                    aria-label={sortLabel}
                >
                    <option value="added">Recently added</option>
                    <option value="title_asc">Title A → Z</option>
                    <option value="title_desc">Title Z → A</option>
                    <option value="newest">Release: Newest</option>
                    <option value="oldest">Release: Oldest</option>
                    <option value="rating">TMDb rating</option>
                </select>

                <div className="export-menu-container" ref={menuRef}>
                    <button
                        type="button"
                        className="toolbar-btn"
                        onClick={() => setShowExportMenu((prev) => !prev)}
                        aria-expanded={showExportMenu}
                        aria-haspopup="menu"
                        title="Backup, export, or restore library"
                    >
                        <SlidersHorizontal size={14} aria-hidden="true" />
                        <span>Backup</span>
                    </button>

                    {showExportMenu && (
                        <div className="export-dropdown-menu" role="menu">
                            <button type="button" role="menuitem" onClick={onExportHtml}>
                                <FileCode size={15} aria-hidden="true" />
                                <span>Export HTML page</span>
                            </button>
                            <button type="button" role="menuitem" onClick={onExportJson}>
                                <FileJson size={15} aria-hidden="true" />
                                <span>Export JSON backup</span>
                            </button>
                            <button type="button" role="menuitem" onClick={onTriggerImport}>
                                <Upload size={15} aria-hidden="true" />
                                <span>Restore JSON backup</span>
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default LibraryToolbar;

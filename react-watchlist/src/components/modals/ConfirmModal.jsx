import React, { useEffect, useId, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import { getPosterUrl, handleImageError, getYear } from '../../services/tmdb';
import { useModalLock } from '../../utils/modalLock';

const ConfirmModal = ({ show, item, type, onConfirm, onCancel }) => {
    const titleId = useId();
    const descId = useId();
    const cancelBtnRef = useRef(null);

    useModalLock(Boolean(show && item));

    useEffect(() => {
        if (!show) return undefined;
        cancelBtnRef.current?.focus();
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onCancel();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [show, onCancel]);

    if (!show || !item) return null;

    const itemTitle = item.title || item.name || 'this title';
    const typeLabel = type === 'movie' ? 'Movie' : 'Series';
    const year = getYear(item);

    const handleBackdropClick = (e) => {
        if (e.target === e.currentTarget) onCancel();
    };

    return (
        <div
            id="confirmModalOverlay"
            className="modal-overlay show"
            onClick={handleBackdropClick}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
        >
            <div className="confirm-modal-box">
                <button
                    type="button"
                    className="confirm-close-btn"
                    onClick={onCancel}
                    aria-label="Close confirmation dialog"
                >
                    <X size={17} aria-hidden="true" />
                </button>

                <h2 id={titleId}>Remove from Reelcase?</h2>

                <div className="confirm-preview-card">
                    <img
                        src={getPosterUrl(item, 'w200')}
                        alt=""
                        onError={handleImageError}
                        className="confirm-preview-poster"
                    />
                    <div className="confirm-preview-meta">
                        <span className="confirm-preview-title">{itemTitle}</span>
                        <span className="confirm-preview-sub mono-num">
                            {year ? `${year} · ` : ''}{typeLabel}
                        </span>
                    </div>
                </div>

                <p id={descId} className="confirm-message">
                    Removing <strong>&ldquo;{itemTitle}&rdquo;</strong> deletes its saved status and episode progress from your library.
                </p>

                <div className="confirm-actions">
                    <button
                        ref={cancelBtnRef}
                        className="btn btn--secondary"
                        onClick={onCancel}
                        type="button"
                    >
                        Keep title
                    </button>
                    <button
                        className="btn btn--danger"
                        onClick={onConfirm}
                        type="button"
                    >
                        <Trash2 size={15} aria-hidden="true" />
                        <span>Remove</span>
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConfirmModal;

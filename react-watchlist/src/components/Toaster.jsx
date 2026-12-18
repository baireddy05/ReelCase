import React, { useEffect, useState, useCallback, useRef } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

let fallbackToastId = 0;

const Toaster = () => {
    const [toasts, setToasts] = useState([]);
    const timersRef = useRef(new Map());

    const removeToast = useCallback((id) => {
        const timer = timersRef.current.get(id);
        if (timer) {
            clearTimeout(timer);
            timersRef.current.delete(id);
        }
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    const push = useCallback((detail) => {
        const isString = typeof detail === 'string';
        const id = isString ? `fallback-${++fallbackToastId}` : (detail.id || `fallback-${++fallbackToastId}`);
        const message = isString ? detail : detail.message;
        const type = isString ? 'success' : (detail.type || 'success');

        setToasts(prev => [...prev.slice(-2), { id, message, type }]);

        const timer = setTimeout(() => {
            removeToast(id);
        }, 3200);
        timersRef.current.set(id, timer);
    }, [removeToast]);

    useEffect(() => {
        const timers = timersRef.current;
        const handler = (e) => {
            if (e?.detail) push(e.detail);
        };
        window.addEventListener('reelcase:toast', handler);
        return () => {
            window.removeEventListener('reelcase:toast', handler);
            timers.forEach((timer) => clearTimeout(timer));
            timers.clear();
        };
    }, [push]);

    if (toasts.length === 0) return null;

    return (
        <div className="toaster" aria-live="polite">
            {toasts.map(t => (
                <div
                    key={t.id}
                    className={`toast toast-${t.type}`}
                    role={t.type === 'error' ? 'alert' : 'status'}
                >
                    {t.type === 'error' ? (
                        <AlertCircle size={16} className="toast-icon" aria-hidden="true" />
                    ) : t.type === 'info' ? (
                        <Info size={16} className="toast-icon" aria-hidden="true" />
                    ) : (
                        <CheckCircle2 size={16} className="toast-icon" aria-hidden="true" />
                    )}
                    <span className="toast-message">{t.message}</span>
                    <button
                        type="button"
                        className="toast-close-btn"
                        onClick={() => removeToast(t.id)}
                        aria-label="Dismiss notification"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>
            ))}
        </div>
    );
};

export default Toaster;

import React, { useState, useEffect, useId } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useModalLock } from '../../utils/modalLock';
import { notify } from '../../utils/notifications';
import { Eye, EyeOff, X } from 'lucide-react';

const formatAuthError = (err) => {
    const code = err?.code || '';
    if (code.includes('user-not-found') || code.includes('wrong-password') || code.includes('invalid-credential')) {
        return 'Invalid email or password. Please check your credentials.';
    }
    if (code.includes('email-already-in-use')) {
        return 'An account with this email already exists. Try signing in.';
    }
    if (code.includes('weak-password')) {
        return 'Password should be at least 6 characters.';
    }
    if (code.includes('invalid-email')) {
        return 'Please enter a valid email address.';
    }
    if (code.includes('too-many-requests')) {
        return 'Too many attempts. Wait a moment and try again.';
    }
    if (code.includes('popup-closed-by-user')) {
        return 'Sign-in cancelled.';
    }
    return err?.message || 'Authentication failed. Please try again.';
};

const AuthModal = ({ show, onClose }) => {
    const { loginWithGoogle, loginWithEmail, signupWithEmail, resetPassword } = useAuth();
    const [isLogin, setIsLogin] = useState(true);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [isResetMode, setIsResetMode] = useState(false);
    const titleId = useId();
    const emailId = useId();
    const passwordId = useId();

    useModalLock(show);

    useEffect(() => {
        if (show) setError('');
    }, [show]);

    useEffect(() => {
        if (!show) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [show, onClose]);

    if (!show) return null;

    const handleBackdropClick = (e) => {
        if (e.target === e.currentTarget) onClose();
    };

    const handleGoogle = async () => {
        if (busy) return;
        setError('');
        setBusy(true);
        try {
            await loginWithGoogle();
            notify('Signed in with Google', 'success');
            onClose();
        } catch (err) {
            setError(formatAuthError(err));
        } finally {
            setBusy(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        const trimmedEmail = email.trim();
        if (!trimmedEmail || !trimmedEmail.includes('@')) {
            setError('Enter a valid email address.');
            return;
        }
        if (!isResetMode && password.length < 6) {
            setError('Password must be at least 6 characters.');
            return;
        }

        setError('');
        setBusy(true);

        try {
            if (isResetMode) {
                await resetPassword(trimmedEmail);
                notify('Password reset email sent. Check your inbox.', 'success');
                setIsResetMode(false);
                return;
            }

            if (isLogin) {
                await loginWithEmail(trimmedEmail, password);
                notify('Welcome back to Reelcase', 'success');
            } else {
                await signupWithEmail(trimmedEmail, password);
                notify('Account created', 'success');
            }
            setEmail('');
            setPassword('');
            onClose();
        } catch (err) {
            setError(formatAuthError(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div
            className="modal-overlay show"
            onClick={handleBackdropClick}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
        >
            <div className="auth-container">
                <button
                    type="button"
                    className="auth-close-btn"
                    onClick={onClose}
                    aria-label="Close sign in dialog"
                >
                    <X size={18} aria-hidden="true" />
                </button>

                <div className="auth-brand-header">
                    <img
                        src="/logo.svg"
                        alt=""
                        className="auth-modal-logo"
                        width={44}
                        height={44}
                        onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = '/logo.png';
                        }}
                    />
                    <h2 id={titleId}>
                        {isResetMode ? 'Reset password' : (isLogin ? 'Sign in to Reelcase' : 'Create your account')}
                    </h2>
                    <p className="auth-subtitle">
                        {isResetMode
                            ? 'Enter your email and we will send a reset link.'
                            : 'Keep movies and series synced across devices.'}
                    </p>
                </div>

                {!isResetMode && (
                    <div className="auth-mode-tabs" role="tablist" aria-label="Account mode">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={isLogin}
                            className={`auth-mode-tab ${isLogin ? 'active' : ''}`}
                            onClick={() => { setIsLogin(true); setError(''); }}
                        >
                            Sign in
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={!isLogin}
                            className={`auth-mode-tab ${!isLogin ? 'active' : ''}`}
                            onClick={() => { setIsLogin(false); setError(''); }}
                        >
                            Sign up
                        </button>
                    </div>
                )}

                {!isResetMode && (
                    <>
                        <button
                            className="google-btn"
                            onClick={handleGoogle}
                            type="button"
                            disabled={busy}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                                <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.2H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l-.1.1 3.5 2.7.2.1c2.2-2 3.8-5 3.8-8.8z" />
                                <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.8-2.9c-1 .7-2.4 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5l-.1.1-3.6 2.8v.1C3.5 21.3 7.5 24 12 24z" />
                                <path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4l-.1-.1-3.6-2.8-.1.1C.5 8.7 0 10.2 0 12s.5 3.3 1.4 4.7l3.8-2.3z" />
                                <path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.9 1.1 15.2 0 12 0 7.5 0 3.5 2.7 1.4 6.8l3.8 2.9c1-2.9 3.7-5 6.8-5z" />
                            </svg>
                            <span>Continue with Google</span>
                        </button>

                        <div className="auth-divider"><span>or with email</span></div>
                    </>
                )}

                <form id="emailLoginForm" onSubmit={handleSubmit} noValidate>
                    {error && <div className="auth-error-box" role="alert">{error}</div>}

                    <div className="form-field">
                        <label htmlFor={emailId}>Email</label>
                        <input
                            id={emailId}
                            type="email"
                            placeholder="you@domain.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                            disabled={busy}
                        />
                    </div>

                    {!isResetMode && (
                        <div className="form-field">
                            <label htmlFor={passwordId}>Password</label>
                            <div className="password-input-wrap">
                                <input
                                    id={passwordId}
                                    type={showPassword ? 'text' : 'password'}
                                    placeholder="At least 6 characters"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    autoComplete={isLogin ? 'current-password' : 'new-password'}
                                    disabled={busy}
                                />
                                <button
                                    type="button"
                                    className="toggle-password-btn"
                                    onClick={() => setShowPassword(prev => !prev)}
                                    title={showPassword ? 'Hide password' : 'Show password'}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                >
                                    {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                                </button>
                            </div>
                        </div>
                    )}

                    {isLogin && !isResetMode && (
                        <div className="forgot-password-row">
                            <button
                                type="button"
                                className="forgot-password-link"
                                disabled={busy}
                                onClick={() => { setIsResetMode(true); setError(''); }}
                            >
                                Forgot password?
                            </button>
                        </div>
                    )}

                    <button type="submit" className="btn btn--primary auth-submit-btn" disabled={busy}>
                        {busy
                            ? 'Please wait…'
                            : (isResetMode ? 'Send reset link' : (isLogin ? 'Sign in' : 'Create account'))}
                    </button>
                </form>

                {isResetMode ? (
                    <button
                        type="button"
                        className="toggle-auth"
                        onClick={() => { setIsResetMode(false); setError(''); }}
                    >
                        Back to sign in
                    </button>
                ) : (
                    <button
                        type="button"
                        className="toggle-auth"
                        onClick={() => { setError(''); setIsLogin(prev => !prev); }}
                    >
                        {isLogin ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
                    </button>
                )}
            </div>
        </div>
    );
};

export default AuthModal;

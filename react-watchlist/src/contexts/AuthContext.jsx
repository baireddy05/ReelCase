import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import {
    auth,
    onAuthStateChanged,
    signInWithPopup,
    googleProvider,
    signOut,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    sendPasswordResetEmail
} from '../services/firebase';

const AuthContext = createContext();

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [authLoading, setAuthLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(
            auth,
            (currentUser) => {
                setUser(currentUser);
                setAuthLoading(false);
            },
            (err) => {
                console.error('Auth listener error:', err);
                setAuthLoading(false);
            }
        );
        return unsubscribe;
    }, []);

    const loginWithGoogle = useCallback(() => signInWithPopup(auth, googleProvider), []);
    const loginWithEmail = useCallback((email, password) => signInWithEmailAndPassword(auth, email, password), []);
    const signupWithEmail = useCallback((email, password) => createUserWithEmailAndPassword(auth, email, password), []);
    const resetPassword = useCallback((email) => sendPasswordResetEmail(auth, email), []);
    const logout = useCallback(() => signOut(auth), []);

    const value = useMemo(() => ({
        user,
        authLoading,
        loginWithGoogle,
        loginWithEmail,
        signupWithEmail,
        resetPassword,
        logout
    }), [user, authLoading, loginWithGoogle, loginWithEmail, signupWithEmail, resetPassword, logout]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

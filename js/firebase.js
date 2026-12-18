import { config } from './config.js';
import { state } from './state.js';

// Firebase imports
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import {
    getAuth,
    onAuthStateChanged,
    GoogleAuthProvider,
    signInWithPopup,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import {
    getFirestore,
    doc,
    setDoc,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

// Initialize Firebase
let app, auth, db, provider;

try {
    app = initializeApp(config.firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
    provider = new GoogleAuthProvider();
} catch (error) {
    console.error("Firebase Initialization Error (check your config):", error);
}

const safeRemoveOffline = () => {
    try { localStorage.removeItem('offline_watchlist'); } catch { /* ignore */ }
};

export const fb = {
    auth,
    db,
    unsubscribeSnapshot: null,

    initAuthListener(onLogin, onLogout) {
        if (!auth) return;
        onAuthStateChanged(auth, async (user) => {
            if (user) {
                state.user = user;

                // Sync any offline changes before attaching snapshot listener
                try {
                    const offlineWatchlist = localStorage.getItem('offline_watchlist');
                    if (offlineWatchlist) {
                        const parsed = JSON.parse(offlineWatchlist);
                        const movies = Array.isArray(parsed?.movies) ? parsed.movies : [];
                        const series = Array.isArray(parsed?.series) ? parsed.series : [];
                        if (movies.length > 0 || series.length > 0) {
                            state.watchlist = { movies, series };
                            const saved = await this.saveWatchlist();
                            if (saved) safeRemoveOffline();
                        } else {
                            safeRemoveOffline();
                        }
                    }
                } catch (e) {
                    console.error("Error syncing offline data", e);
                    safeRemoveOffline();
                }

                this.listenToUserWatchlist(user.uid);
                if (onLogin) onLogin(user);
            } else {
                state.user = null;
                state.watchlist = { movies: [], series: [] };
                if (this.unsubscribeSnapshot) {
                    this.unsubscribeSnapshot();
                    this.unsubscribeSnapshot = null;
                }
                if (onLogout) onLogout();
            }
        });
    },

    async signInWithGoogle() {
        if (!auth) return;
        try {
            await signInWithPopup(auth, provider);
        } catch (error) {
            console.error("Google Sign-In Error", error);
            if (error?.code !== 'auth/popup-closed-by-user') {
                alert(error.message);
            }
        }
    },

    async signInWithEmail(email, password) {
        if (!auth) return;
        try {
            await signInWithEmailAndPassword(auth, email, password);
        } catch (error) {
            console.error("Email Login Error", error);
            alert(error.message);
        }
    },

    async signUpWithEmail(email, password) {
        if (!auth) return;
        try {
            await createUserWithEmailAndPassword(auth, email, password);
        } catch (error) {
            console.error("Email Sign-Up Error", error);
            alert(error.message);
        }
    },

    async logout() {
        if (!auth) return;
        try {
            await signOut(auth);
        } catch (error) {
            console.error("Sign-Out Error", error);
        }
    },

    listenToUserWatchlist(uid) {
        if (!db) return;
        if (this.unsubscribeSnapshot) {
            this.unsubscribeSnapshot();
            this.unsubscribeSnapshot = null;
        }
        const docRef = doc(db, "watchlists", uid);
        this.unsubscribeSnapshot = onSnapshot(docRef, (docSnap) => {
            if (docSnap.exists()) {
                const data = docSnap.data() || {};
                state.watchlist = {
                    movies: Array.isArray(data.movies) ? data.movies : [],
                    series: Array.isArray(data.series) ? data.series : []
                };
            } else {
                setDoc(docRef, { movies: [], series: [] }).catch((err) => {
                    console.error("Error initializing watchlist:", err);
                });
                state.watchlist = { movies: [], series: [] };
            }
            document.dispatchEvent(new CustomEvent('watchlistUpdated'));
        }, (error) => {
            console.error("Firestore Error:", error);
        });
    },

    async saveWatchlist() {
        if (!db || !state.user) return false;
        try {
            const docRef = doc(db, "watchlists", state.user.uid);
            await setDoc(docRef, state.watchlist);
            return true;
        } catch (error) {
            console.error("Error saving watchlist:", error);
            try {
                localStorage.setItem('offline_watchlist', JSON.stringify(state.watchlist));
            } catch { /* quota exceeded */ }
            return false;
        }
    }
};

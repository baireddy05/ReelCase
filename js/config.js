// config.js

const PLACEHOLDER_SVG = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="500" height="750" viewBox="0 0 500 750"><rect width="500" height="750" fill="%2314161c"/><rect x="32" y="32" width="436" height="686" rx="16" fill="%231a1d26" stroke="%232c313f" stroke-width="2"/><polygon points="234,320 278,348 234,376" fill="%23d9a441"/><text x="250" y="425" dominant-baseline="middle" text-anchor="middle" fill="%23eceef2" font-family="sans-serif" font-size="22" font-weight="600">No poster</text></svg>`;

export const config = {
    // TMDb API Config
    tmdbApiKey: 'a6eb2bf522ddc0f66b5a3433b55d22a5',
    tmdbBaseUrl: 'https://api.themoviedb.org/3',
    tmdbImageBaseUrl: 'https://image.tmdb.org/t/p/w500',
    placeholder: PLACEHOLDER_SVG,
    region: 'IN',

    // Firebase Config - USER MUST REPLACE THESE WITH THEIR ACTUAL PROJECT CONFIG
    firebaseConfig: {
        apiKey: "AIzaSyBg1uh8mHXDFMwibyvYrsWRHNEi4qsRrR8",
        authDomain: "movie-bucket-list-928ec.firebaseapp.com",
        projectId: "movie-bucket-list-928ec",
        storageBucket: "movie-bucket-list-928ec.firebasestorage.app",
        messagingSenderId: "416721368754",
        appId: "1:416721368754:web:7ff849edb3c3d9e4d2fbab",
        measurementId: "G-FYFQPFHKCP"
    }
};

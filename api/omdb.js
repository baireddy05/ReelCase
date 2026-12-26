// Vercel Serverless Function: proxies OMDb season lookups without exposing OMDB_API_KEY to the browser

const IMDB_ID_RE = /^tt\d{6,10}$/;

module.exports = async function handler(req, res) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(405).json({ Response: 'False', Error: 'Method not allowed' });
    }

    const apiKey = (process.env.OMDB_API_KEY || '').trim();
    if (!apiKey) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({
            Response: 'False',
            Error: 'OMDB_API_KEY is not configured',
            code: 'OMDB_UNCONFIGURED'
        });
    }

    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const imdbId = String(req.query?.i ?? parsedUrl.searchParams.get('i') ?? '').trim();
    const seasonRaw = String(req.query?.season ?? parsedUrl.searchParams.get('season') ?? '').trim();
    const seasonNum = Number(seasonRaw);

    if (!IMDB_ID_RE.test(imdbId)) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ Response: 'False', Error: 'Invalid IMDb ID' });
    }

    if (!/^\d+$/.test(seasonRaw) || !Number.isInteger(seasonNum) || seasonNum < 1 || seasonNum > 200) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(400).json({ Response: 'False', Error: 'Invalid season number' });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
        const upstreamUrl = `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&Season=${seasonNum}&apikey=${encodeURIComponent(apiKey)}`;
        const upstream = await fetch(upstreamUrl, { signal: controller.signal });
        const contentType = upstream.headers.get('content-type') || '';

        if (!contentType.includes('application/json')) {
            res.setHeader('Cache-Control', 'no-store');
            return res.status(502).json({ Response: 'False', Error: 'Unexpected response from OMDb' });
        }

        const data = await upstream.json();

        if (!upstream.ok) {
            res.setHeader('Cache-Control', 'no-store');
            const errMsg = typeof data?.Error === 'string' && data.Error ? data.Error : `OMDb HTTP ${upstream.status}`;
            return res.status(upstream.status === 401 ? 401 : (upstream.status === 429 ? 429 : 502)).json({
                Response: 'False',
                Error: errMsg
            });
        }

        if (data?.Response === 'True') {
            res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
        } else {
            res.setHeader('Cache-Control', 'public, s-maxage=3600');
        }

        return res.status(200).json(data);
    } catch (error) {
        res.setHeader('Cache-Control', 'no-store');
        const isTimeout = error?.name === 'AbortError';
        return res.status(isTimeout ? 504 : 502).json({
            Response: 'False',
            Error: isTimeout ? 'OMDb request timed out' : 'Failed to reach OMDb'
        });
    } finally {
        clearTimeout(timeoutId);
    }
};

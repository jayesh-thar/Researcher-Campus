const CACHE_KEY = 'rc_github_stars_cache_v1';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

let inFlightPromise: Promise<number | null> | null = null;

export async function fetchGitHubStars(): Promise<number | null> {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { count: number | null; fetchedAt: number };
      if (Date.now() - parsed.fetchedAt < CACHE_TTL_MS) {
        return parsed.count;
      }
    }
  } catch {
    // Ignore storage errors
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = fetch('https://api.github.com/repos/jayesh-thar/Researcher-Campus')
    .then((res) => {
      if (!res.ok) {
        // Cache failure briefly so we stop spamming GitHub API on 403 rate limits
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ count: null, fetchedAt: Date.now() }));
        } catch {}
        return null;
      }
      return res.json();
    })
    .then((data) => {
      if (data && typeof data.stargazers_count === 'number') {
        try {
          sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ count: data.stargazers_count, fetchedAt: Date.now() })
          );
        } catch {}
        return data.stargazers_count;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inFlightPromise = null;
    });

  return inFlightPromise;
}

import React, { useState, useEffect, useRef } from 'react';
import { Bolt, Search, Download, ChevronRight, Play, Pause, ArrowLeft, ArrowDown, StepBack, Expand, RotateCw, StepForward, Layers, Bookmark, Volume2, VolumeX, MessageSquare, Gauge, Server } from 'lucide-react';
import { fetchFromApi, normalizeAnime, M3U8_PROXIES } from './services/api';
import Hls from 'hls.js';

type ViewState = 'home' | 'search' | 'category' | 'details' | 'watch' | 'watchlist';

export default function App() {
  const [currentView, setCurrentView] = useState<ViewState>('home');
  const [homeData, setHomeData] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [categoryData, setCategoryData] = useState<{ title: string; items: any[]; endpoint: string; page: number }>({ title: '', items: [], endpoint: '', page: 1 });
  const [selectedAnime, setSelectedAnime] = useState<any>(null);
  const [episodes, setEpisodes] = useState<any[]>([]);
  const [currentEpisode, setCurrentEpisode] = useState<any>(null);
  const [similarAnime, setSimilarAnime] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [watchlist, setWatchlist] = useState<any[]>(() => {
    const saved = localStorage.getItem('vidstream_watchlist');
    return saved ? JSON.parse(saved) : [];
  });

  useEffect(() => {
    localStorage.setItem('vidstream_watchlist', JSON.stringify(watchlist));
  }, [watchlist]);

  const toggleWatchlist = (anime: any) => {
    setWatchlist(prev => {
      const exists = prev.find(a => a.id === anime.id);
      if (exists) return prev.filter(a => a.id !== anime.id);
      return [...prev, anime];
    });
  };

  useEffect(() => {
    if (currentView === 'home' && !homeData) {
      loadHomeData();
    }
  }, [currentView]);

  useEffect(() => {
    let interval: any;
    if (currentView === 'home' && homeData?.spotlightAnimes?.length > 0) {
      interval = setInterval(() => {
        setSpotlightIndex((prev) => (prev + 1) % homeData.spotlightAnimes.length);
      }, 7000);
    }
    return () => clearInterval(interval);
  }, [currentView, homeData]);

  const loadHomeData = async () => {
    setIsLoading(true);
    try {
      const raw = await fetchFromApi('/api/kaido/home');
      
      let donghuaList = raw.latestDonghua || raw.topDonghua || raw.donghua || [];
      if (!donghuaList || donghuaList.length === 0) {
        const donghuaEndpoints = ['/api/kaido/latest-donghua', '/api/kaido/top-donghua', '/api/kaido/donghua'];
        for (const ep of donghuaEndpoints) {
          try {
            const dRaw = await fetchFromApi(ep, true);
            const items = dRaw.animes || dRaw.results || dRaw.data?.animes || dRaw.data || [];
            if (Array.isArray(items) && items.length > 0) {
              donghuaList = items;
              break;
            }
          } catch (e) { 
            // Ignore fallback errors
          }
        }
      }

      setHomeData({
        spotlightAnimes: (raw.data || raw.spotlight || []).map((a: any) => ({
          ...normalizeAnime(a),
          description: a.synopsis || a.description || ''
        })),
        trendingAnimes: (raw.trending || []).map(normalizeAnime),
        latestEpisodeAnimes: (raw.recentlyUpdated || raw.latestEpisodes || []).map(normalizeAnime),
        chineseAnimes: donghuaList.map(normalizeAnime),
        topAiringAnimes: (raw.topAiring || []).map(normalizeAnime),
        mostPopularAnimes: (raw.mostPopular || []).map(normalizeAnime)
      });
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      setIsLoading(true);
      setCurrentView('search');
      try {
        const res = await fetchFromApi(`/api/kaido/anime/search?q=${encodeURIComponent(searchQuery)}`);
        const items = res.data || res.results || res.animes || [];
        
        const detailedItems = await Promise.all(
          items.map(async (item: any) => {
            try {
              const detailRes = await fetchFromApi(`/api/kaido/anime/${item.id}`);
              const data = detailRes.data || detailRes;
              return {
                ...normalizeAnime(item),
                status: data.status,
                genres: data.genres
              };
            } catch (err) {
              return normalizeAnime(item);
            }
          })
        );
        
        setSearchResults(detailedItems);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const showCategory = async (title: string, endpoint: string) => {
    setIsLoading(true);
    setCurrentView('category');
    try {
      const res = await fetchFromApi(`${endpoint}?page=1`);
      setCategoryData({
        title,
        items: (res.data || res.results || res.animes || []).map(normalizeAnime),
        endpoint,
        page: 1
      });
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadMoreCategory = async () => {
    setIsLoading(true);
    try {
      const nextPage = categoryData.page + 1;
      const res = await fetchFromApi(`${categoryData.endpoint}?page=${nextPage}`);
      const newItems = (res.data || res.results || res.animes || []).map(normalizeAnime);
      setCategoryData(prev => ({
        ...prev,
        items: [...prev.items, ...newItems],
        page: nextPage
      }));
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const showAnimeDetails = async (id: string) => {
    setIsLoading(true);
    setCurrentView('details');
    try {
      const raw = await fetchFromApi(`/api/kaido/anime/${id}`);
      const animeData = raw.data || raw;
      if (raw.recommendedAnime) animeData.recommendedAnimes = raw.recommendedAnime;
      if (raw.relatedAnime) animeData.relatedAnimes = raw.relatedAnime;
      setSelectedAnime(animeData);
      
      try {
        const epsRes = await fetchFromApi(`/api/kaido/anime/${id}/episodes`);
        setEpisodes(epsRes.data || epsRes.episodes || []);
      } catch (e) {
        setEpisodes(animeData.episodes || animeData.providerEpisodes || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const watchEpisode = async (ep: any) => {
    setCurrentEpisode(ep);
    setCurrentView('watch');
    // The actual video loading will be handled in the WatchView component
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-[#e5e5e5] font-sans overflow-x-hidden">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-[#0a0a0a]/95 backdrop-blur-md border-b border-white/10 transition-all py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div onClick={() => setCurrentView('home')} className="flex items-center gap-2 text-2xl sm:text-3xl font-black text-blue-500 cursor-pointer">
              <Bolt className="w-8 h-8" />
              <span className="tracking-tighter hidden md:block">VidStream</span>
            </div>
          </div>

          <div className="flex-1 max-w-2xl mx-4 sm:mx-8">
            <div className="relative w-full">
              <input 
                type="text" 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearch}
                placeholder="Search anime..." 
                className="w-full bg-zinc-900 border border-zinc-700 rounded-full py-2.5 pl-11 pr-4 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm sm:text-base transition-all"
              />
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 w-5 h-5" />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <button onClick={() => setCurrentView('watchlist')} className="flex items-center gap-2 text-zinc-400 hover:text-white font-medium transition">
              <Bookmark className="w-5 h-5" /> <span className="hidden sm:inline">Watchlist</span>
            </button>
            <button className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold px-5 py-2 rounded-full transition hidden lg:flex">
              <Download className="w-4 h-4" /> App
            </button>
            <div className="text-[10px] sm:text-xs font-bold bg-emerald-500/10 text-emerald-400 px-3 sm:px-4 py-2 rounded-full border border-emerald-500/30 whitespace-nowrap">
              AD-FREE
            </div>
          </div>
        </div>
      </header>

      <main className="pt-20">
        {isLoading && currentView !== 'home' && (
          <div className="flex flex-col items-center justify-center h-[60vh] text-zinc-500">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-4"></div>
            Loading...
          </div>
        )}

        {currentView === 'home' && homeData && (
          <HomeView 
            data={homeData} 
            spotlightIndex={spotlightIndex} 
            onShowCategory={showCategory} 
            onShowDetails={showAnimeDetails} 
            watchlist={watchlist}
            onToggleWatchlist={toggleWatchlist}
          />
        )}

        {currentView === 'search' && !isLoading && (
          <SearchView 
            query={searchQuery} 
            results={searchResults} 
            onBack={() => setCurrentView('home')} 
            onShowDetails={showAnimeDetails} 
            watchlist={watchlist}
            onToggleWatchlist={toggleWatchlist}
          />
        )}

        {currentView === 'category' && !isLoading && (
          <CategoryView 
            data={categoryData} 
            onBack={() => setCurrentView('home')} 
            onShowDetails={showAnimeDetails} 
            onLoadMore={loadMoreCategory} 
            watchlist={watchlist}
            onToggleWatchlist={toggleWatchlist}
          />
        )}

        {currentView === 'watchlist' && (
          <WatchlistView 
            watchlist={watchlist} 
            onBack={() => setCurrentView('home')} 
            onShowDetails={showAnimeDetails} 
            onToggleWatchlist={toggleWatchlist}
          />
        )}

        {currentView === 'details' && !isLoading && selectedAnime && (
          <DetailsView 
            anime={selectedAnime} 
            episodes={episodes} 
            onBack={() => setCurrentView('home')} 
            onWatch={watchEpisode} 
            isWatchlisted={watchlist.some(a => a.id === selectedAnime.id)}
            onToggleWatchlist={toggleWatchlist}
            watchlist={watchlist}
            onShowDetails={showAnimeDetails}
          />
        )}

        {currentView === 'watch' && currentEpisode && (
          <WatchView 
            episode={currentEpisode} 
            episodes={episodes}
            anime={selectedAnime}
            onBack={() => setCurrentView('details')} 
            onWatch={watchEpisode}
            watchlist={watchlist}
            onToggleWatchlist={toggleWatchlist}
            onShowDetails={showAnimeDetails}
          />
        )}
      </main>

      <footer className="bg-black py-12 text-center text-xs text-gray-500 border-t border-zinc-900 mt-12">
        VidStream • Free Anime Streaming • For demonstration purposes only
      </footer>
    </div>
  );
}

const AnimeCard: React.FC<{ anime: any; onClick: () => void; isWatchlisted?: boolean; onToggleWatchlist?: (e: React.MouseEvent) => void }> = ({ anime, onClick, isWatchlisted, onToggleWatchlist }) => {
  let epBadge = null;
  if (anime.episodes) {
    const epNum = typeof anime.episodes === 'object' ? (anime.episodes.sub || anime.episodes.dub || '') : anime.episodes;
    if (epNum) {
      epBadge = <div className="bg-zinc-900/90 text-gray-300 text-[10px] font-bold px-2 py-0.5 rounded border border-zinc-700 shadow-lg mt-1">EP {epNum}</div>;
    }
  }

  return (
    <div className="transition-all duration-300 cursor-pointer hover:-translate-y-3 hover:scale-[1.03] min-w-[150px] sm:min-w-[180px] group" onClick={onClick}>
      <div className="relative rounded-2xl overflow-hidden shadow-xl bg-zinc-900 aspect-[2/3]">
        <img src={anime.poster} className="w-full h-full object-cover transition-transform duration-600 group-hover:scale-110" loading="lazy" alt={anime.name} />
        
        {onToggleWatchlist && (
          <button 
            onClick={onToggleWatchlist}
            className="absolute top-2 left-2 p-1.5 bg-black/50 hover:bg-black/80 rounded-full text-white backdrop-blur-sm transition-colors z-10"
          >
            <Bookmark className={`w-4 h-4 ${isWatchlisted ? 'fill-blue-500 text-blue-500' : ''}`} />
          </button>
        )}

        <div className="absolute top-2 right-2 flex flex-col items-end">
          <div className="bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg">
            {anime.type}
          </div>
          {epBadge}
        </div>
      </div>
      <h3 className="mt-3 text-sm sm:text-base font-semibold line-clamp-2 text-gray-200">{anime.name}</h3>
    </div>
  );
}

function HomeView({ data, spotlightIndex, onShowCategory, onShowDetails, watchlist, onToggleWatchlist }: any) {
  const spotlight = data.spotlightAnimes?.[spotlightIndex];

  const sections = [
    { title: "Trending Now", items: data.trendingAnimes, icon: "🔥" },
    { title: "Latest Episodes", items: data.latestEpisodeAnimes, icon: "⏱️" },
    { title: "Chinese Updates", items: data.chineseAnimes, icon: "🐉" },
    { title: "Top Airing", items: data.topAiringAnimes, icon: "📺" },
    { title: "Most Popular", items: data.mostPopularAnimes, icon: "⭐" }
  ];

  return (
    <div>
      {spotlight && (
        <div className="h-[85vh] relative overflow-hidden">
          <img src={spotlight.poster} alt="Spotlight" className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-black via-black/70 to-transparent"></div>
          <div className="absolute inset-0 bg-gradient-to-t from-black to-transparent"></div>
          
          <div className="absolute bottom-[15%] left-[5%] max-w-[650px] z-10">
            <div className="inline-flex items-center gap-2 bg-blue-600 text-white text-xs font-bold px-4 py-1 rounded-full mb-4">Spotlight</div>
            <h1 className="text-5xl md:text-7xl font-black tracking-tighter leading-none mb-4">{spotlight.name}</h1>
            <p className="text-gray-300 text-lg line-clamp-3 mb-8 max-w-lg">{spotlight.description || "Popular anime right now"}</p>
            <button onClick={() => onShowDetails(spotlight.id)} className="bg-white text-black px-10 py-4 rounded-2xl font-bold text-lg flex items-center gap-3 hover:bg-gray-200 transition">
              <Play className="w-5 h-5 fill-current" /> Watch Now
            </button>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-6 py-12">
        {sections.map((section, idx) => {
          if (!section.items || section.items.length === 0) return null;
          return (
            <div key={idx} className="mb-16">
              <div className="flex items-center justify-between mb-6">
                <div className="text-[1.75rem] font-black flex items-center gap-3">
                  <span>{section.icon}</span> {section.title}
                </div>
                {section.endpoint && (
                  <button onClick={() => onShowCategory(section.title, section.endpoint)} className="text-sm font-bold text-blue-500 hover:text-blue-400 transition flex items-center gap-1">
                    See More <ChevronRight className="w-3 h-3" />
                  </button>
                )}
              </div>
              <div className="flex gap-5 overflow-x-auto pb-5 scrollbar-hide" style={{ scrollbarWidth: 'none' }}>
                {section.items.map((anime: any) => (
                  <AnimeCard 
                    key={anime.id} 
                    anime={anime} 
                    onClick={() => onShowDetails(anime.id)} 
                    isWatchlisted={watchlist?.some((a: any) => a.id === anime.id)}
                    onToggleWatchlist={(e) => { e.stopPropagation(); onToggleWatchlist(anime); }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SearchView({ query, results, onBack, onShowDetails, watchlist, onToggleWatchlist }: any) {
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [genreFilter, setGenreFilter] = useState('all');

  const filteredResults = results.filter((anime: any) => {
    if (typeFilter !== 'all' && anime.type?.toLowerCase() !== typeFilter.toLowerCase()) return false;
    if (statusFilter !== 'all' && anime.status?.toLowerCase() !== statusFilter.toLowerCase()) return false;
    if (genreFilter !== 'all' && !anime.genres?.some((g: string) => g.toLowerCase() === genreFilter.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-6 py-12">
      <button onClick={onBack} className="flex items-center gap-2 text-blue-400 hover:text-blue-500 mb-4 font-medium">
        <ArrowLeft className="w-4 h-4" /> Back to Home
      </button>
      <h1 className="text-3xl sm:text-4xl font-black mb-8">Results for "{query}"</h1>
      
      <div className="flex flex-wrap gap-4 mb-8">
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className="bg-zinc-800 text-white px-4 py-2 rounded-xl border border-zinc-700 outline-none focus:border-blue-500">
          <option value="all">All Types</option>
          <option value="tv">TV</option>
          <option value="movie">Movie</option>
          <option value="ova">OVA</option>
          <option value="special">Special</option>
          <option value="ona">ONA</option>
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="bg-zinc-800 text-white px-4 py-2 rounded-xl border border-zinc-700 outline-none focus:border-blue-500">
          <option value="all">All Statuses</option>
          <option value="finished airing">Finished Airing</option>
          <option value="currently airing">Currently Airing</option>
          <option value="not yet aired">Not yet aired</option>
        </select>
        <select value={genreFilter} onChange={e => setGenreFilter(e.target.value)} className="bg-zinc-800 text-white px-4 py-2 rounded-xl border border-zinc-700 outline-none focus:border-blue-500">
          <option value="all">All Genres</option>
          <option value="action">Action</option>
          <option value="adventure">Adventure</option>
          <option value="comedy">Comedy</option>
          <option value="drama">Drama</option>
          <option value="fantasy">Fantasy</option>
          <option value="horror">Horror</option>
          <option value="mecha">Mecha</option>
          <option value="mystery">Mystery</option>
          <option value="romance">Romance</option>
          <option value="sci-fi">Sci-Fi</option>
          <option value="slice of life">Slice of Life</option>
          <option value="sports">Sports</option>
          <option value="supernatural">Supernatural</option>
          <option value="thriller">Thriller</option>
        </select>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
        {filteredResults.length > 0 ? filteredResults.map((anime: any) => (
          <AnimeCard 
            key={anime.id} 
            anime={anime} 
            onClick={() => onShowDetails(anime.id)} 
            isWatchlisted={watchlist?.some((a: any) => a.id === anime.id)}
            onToggleWatchlist={(e) => { e.stopPropagation(); onToggleWatchlist(anime); }}
          />
        )) : (
          <div className="col-span-full text-center text-zinc-500 py-12">No results match your filters.</div>
        )}
      </div>
    </div>
  );
}

function CategoryView({ data, onBack, onShowDetails, onLoadMore, watchlist, onToggleWatchlist }: any) {
  return (
    <div className="max-w-7xl mx-auto px-6 py-12">
      <button onClick={onBack} className="flex items-center gap-2 text-blue-400 hover:text-blue-500 mb-4 font-medium">
        <ArrowLeft className="w-4 h-4" /> Back to Home
      </button>
      <h1 className="text-3xl sm:text-4xl font-black mb-8">{data.title}</h1>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
        {data.items.map((anime: any, idx: number) => (
          <AnimeCard 
            key={`${anime.id}-${idx}`} 
            anime={anime} 
            onClick={() => onShowDetails(anime.id)} 
            isWatchlisted={watchlist?.some((a: any) => a.id === anime.id)}
            onToggleWatchlist={(e) => { e.stopPropagation(); onToggleWatchlist(anime); }}
          />
        ))}
      </div>
      <div className="mt-12 flex justify-center">
        <button onClick={onLoadMore} className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 px-8 py-3 rounded-2xl font-bold transition text-sm sm:text-base">
          Load Next Page <ArrowDown className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function WatchlistView({ watchlist, onBack, onShowDetails, onToggleWatchlist }: any) {
  return (
    <div className="max-w-7xl mx-auto px-6 py-12">
      <button onClick={onBack} className="flex items-center gap-2 text-blue-400 hover:text-blue-500 mb-8 font-medium">
        <ArrowLeft className="w-4 h-4" /> Back to Home
      </button>
      <h1 className="text-3xl sm:text-4xl font-black mb-8 flex items-center gap-3">
        <Bookmark className="w-8 h-8 text-blue-500 fill-blue-500" /> My Watchlist
      </h1>
      {watchlist.length === 0 ? (
        <div className="text-center text-zinc-500 py-12">Your watchlist is empty.</div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
          {watchlist.map((anime: any) => (
            <AnimeCard 
              key={anime.id} 
              anime={anime} 
              onClick={() => onShowDetails(anime.id)} 
              isWatchlisted={true}
              onToggleWatchlist={(e) => { e.stopPropagation(); onToggleWatchlist(anime); }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function DetailsView({ anime, episodes, onBack, onWatch, isWatchlisted, onToggleWatchlist, watchlist, onShowDetails }: any) {
  const poster = anime.posterImage || anime.poster || anime.image;
  const title = anime.name || anime.title || anime.jname;
  const desc = anime.description || anime.synopsis || "No description available.";

  return (
    <div className="max-w-7xl mx-auto px-6 py-12">
      <button onClick={onBack} className="flex items-center gap-2 text-blue-400 hover:text-blue-500 mb-8 font-medium">
        <ArrowLeft className="w-4 h-4" /> Back to Home
      </button>
      <div className="flex flex-col lg:flex-row gap-10">
        <div className="lg:w-1/3">
          <img src={poster} className="w-full rounded-3xl shadow-2xl" alt="Poster" />
        </div>
        <div className="lg:w-2/3">
          <h1 className="text-4xl sm:text-5xl font-black mb-4">{title}</h1>
          <p className="text-gray-400 text-lg leading-relaxed mb-8">{desc}</p>
          
          <div className="flex flex-wrap gap-4 mb-10">
            {anime.type && <span className="bg-zinc-800 px-3 py-1 rounded-lg text-sm font-medium">{anime.type}</span>}
            {anime.status && <span className="bg-zinc-800 px-3 py-1 rounded-lg text-sm font-medium">{anime.status}</span>}
            {anime.rating && <span className="bg-zinc-800 px-3 py-1 rounded-lg text-sm font-medium">Rating: {anime.rating}</span>}
            <button 
              onClick={() => onToggleWatchlist(anime)}
              className={`flex items-center gap-2 px-4 py-1 rounded-lg text-sm font-bold transition ${isWatchlisted ? 'bg-blue-600/20 text-blue-400 hover:bg-blue-600/30' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
            >
              <Bookmark className={`w-4 h-4 ${isWatchlisted ? 'fill-current' : ''}`} />
              {isWatchlisted ? 'In Watchlist' : 'Add to Watchlist'}
            </button>
          </div>

          <h3 className="text-2xl font-bold mb-6">Episodes</h3>
          <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide" style={{ scrollbarWidth: 'none' }}>
            {episodes.length > 0 ? episodes.map((ep: any, idx: number) => (
              <button 
                key={ep.episodeId || ep.id || idx}
                onClick={() => onWatch(ep)}
                className="flex-shrink-0 bg-[#1f1f1f] border border-[#333] hover:bg-blue-500 hover:border-blue-500 hover:text-white transition-all py-3 px-6 rounded-xl text-sm font-medium whitespace-nowrap"
              >
                {ep.episodeNumber || ep.number ? `Episode ${ep.episodeNumber || ep.number}` : ep.title || `Episode ${idx + 1}`}
              </button>
            )) : (
              <div className="text-zinc-500">No episodes found.</div>
            )}
          </div>
        </div>
      </div>

      {anime?.recommendedAnimes?.length > 0 && (
        <div className="mt-16 pt-8 border-t border-zinc-900">
          <h3 className="text-2xl font-bold mb-6 flex items-center gap-2">
            <Layers className="text-blue-500 w-6 h-6" /> Recommended Anime
          </h3>
          <div className="flex gap-5 overflow-x-auto pb-5 scrollbar-hide" style={{ scrollbarWidth: 'none' }}>
            {anime.recommendedAnimes.map((rec: any) => (
              <AnimeCard 
                key={rec.id} 
                anime={normalizeAnime(rec)} 
                onClick={() => onShowDetails(rec.id)} 
                isWatchlisted={watchlist?.some((a: any) => a.id === rec.id)}
                onToggleWatchlist={(e) => { e.stopPropagation(); onToggleWatchlist(normalizeAnime(rec)); }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function WatchView({ episode, episodes, anime, onBack, onWatch, watchlist, onToggleWatchlist, onShowDetails }: any) {
  return <WatchViewContent episode={episode} episodes={episodes} anime={anime} onBack={onBack} onWatch={onWatch} watchlist={watchlist} onToggleWatchlist={onToggleWatchlist} onShowDetails={onShowDetails} />;
}

function WatchViewContent({ episode, episodes, anime, onBack, onWatch, watchlist, onToggleWatchlist, onShowDetails }: any) {
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [proxyIndex, setProxyIndex] = useState(0);
  const [server, setServer] = useState<'vidstreaming' | 'vidcloud'>('vidstreaming');
  const videoRef = useRef<HTMLVideoElement>(null);
  const [hlsInstance, setHlsInstance] = useState<Hls | null>(null);
  
  const [isAutoPlayEnabled, setIsAutoPlayEnabled] = useState(() => {
    const saved = localStorage.getItem('vidstream_autoplay');
    return saved !== null ? JSON.parse(saved) : true;
  });
  const [countdown, setCountdown] = useState<number | null>(null);

  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showSubtitles, setShowSubtitles] = useState(true);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPosition, setHoverPosition] = useState(0);
  const [intro, setIntro] = useState<{start: number, end: number} | null>(null);
  const [outro, setOutro] = useState<{start: number, end: number} | null>(null);
  const [showControls, setShowControls] = useState(true);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const thumbVideoRef = useRef<HTMLVideoElement>(null);
  const [thumbHls, setThumbHls] = useState<Hls | null>(null);

  useEffect(() => {
    localStorage.setItem('vidstream_autoplay', JSON.stringify(isAutoPlayEnabled));
  }, [isAutoPlayEnabled]);

  const currentIndex = episodes.findIndex((ep: any) => (ep.episodeId || ep.id) === (episode.episodeId || episode.id));
  const prevEp = currentIndex > 0 ? episodes[currentIndex - 1] : null;
  const nextEp = currentIndex < episodes.length - 1 ? episodes[currentIndex + 1] : null;

  useEffect(() => {
    setCountdown(null);
    loadStream();
    return () => {
      if (hlsInstance) {
        hlsInstance.destroy();
      }
      if (thumbHls) {
        thumbHls.destroy();
      }
    };
  }, [episode, proxyIndex, server]);

  const loadStream = async () => {
    setIsLoading(true);
    try {
      const epId = episode.episodeId || episode.id;
      // Fetch streaming links
      const res = await fetchFromApi(`/api/kaido/sources/${epId}?server=${server}`);
      const sources = res.sources || res.data?.sources || [];
      const subs = res.subtitles || res.data?.subtitles || [];
      const introData = res.intro || res.data?.intro || null;
      const outroData = res.outro || res.data?.outro || null;
      setSubtitles(subs);
      setIntro(introData);
      setOutro(outroData);
      
      if (sources.length > 0) {
        let url = sources[0].url;
        if (proxyIndex > 0) {
          url = M3U8_PROXIES[proxyIndex - 1] + encodeURIComponent(url);
        }
        setStreamUrl(url);
        initPlayer(url);
      } else {
        console.error("No sources found");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const initPlayer = (url: string) => {
    const video = videoRef.current;
    if (!video) return;

    video.volume = isMuted ? 0 : volume;
    video.playbackRate = playbackRate;

    if (hlsInstance) {
      hlsInstance.destroy();
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        maxBufferSize: 0,
        maxBufferLength: 30,
        enableWorker: true,
      });
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(e => console.log("Auto-play prevented", e));
      });
      setHlsInstance(hls);

      // Setup thumbnail video
      if (thumbVideoRef.current) {
        if (thumbHls) thumbHls.destroy();
        const tHls = new Hls({
          maxBufferSize: 0,
          maxBufferLength: 5,
          enableWorker: true,
        });
        tHls.loadSource(url);
        tHls.attachMedia(thumbVideoRef.current);
        setThumbHls(tHls);
      }
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = url;
      video.addEventListener('loadedmetadata', () => {
        video.play().catch(e => console.log("Auto-play prevented", e));
      });
      if (thumbVideoRef.current) {
        thumbVideoRef.current.src = url;
      }
    }
  };

  const switchProxy = () => {
    setProxyIndex((prev) => (prev + 1) % (M3U8_PROXIES.length + 1));
  };

  const toggleFullScreen = () => {
    const videoContainer = videoRef.current?.parentElement;
    if (!videoContainer) return;

    if (!document.fullscreenElement) {
      if (videoContainer.requestFullscreen) {
        videoContainer.requestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  const handleVideoEnded = () => {
    if (isAutoPlayEnabled && nextEp) {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen();
      }
      setCountdown(10);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value);
    setVolume(newVol);
    if (videoRef.current) {
      videoRef.current.volume = newVol;
      videoRef.current.muted = newVol === 0;
    }
    setIsMuted(newVol === 0);
  };

  const toggleMute = () => {
    if (videoRef.current) {
      const newMuted = !isMuted;
      videoRef.current.muted = newMuted;
      setIsMuted(newMuted);
      if (!newMuted && volume === 0) {
        setVolume(1);
        videoRef.current.volume = 1;
      }
    }
  };

  const handleSpeedChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const rate = parseFloat(e.target.value);
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const togglePlay = () => {
    if (videoRef.current) {
      if (!videoRef.current.paused) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        return;
      }

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          togglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          if (videoRef.current) {
            videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 5);
          }
          break;
        case 'ArrowRight':
          e.preventDefault();
          if (videoRef.current) {
            videoRef.current.currentTime = Math.min(duration, videoRef.current.currentTime + 5);
          }
          break;
        case 'ArrowUp':
          e.preventDefault();
          setVolume(v => {
            const newVol = Math.min(1, v + 0.1);
            if (videoRef.current) {
              videoRef.current.volume = newVol;
              videoRef.current.muted = newVol === 0;
            }
            setIsMuted(newVol === 0);
            return newVol;
          });
          break;
        case 'ArrowDown':
          e.preventDefault();
          setVolume(v => {
            const newVol = Math.max(0, v - 0.1);
            if (videoRef.current) {
              videoRef.current.volume = newVol;
              videoRef.current.muted = newVol === 0;
            }
            setIsMuted(newVol === 0);
            return newVol;
          });
          break;
        case 'KeyF':
          e.preventDefault();
          toggleFullScreen();
          break;
        case 'KeyM':
          e.preventDefault();
          toggleMute();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [duration, isMuted, volume]);

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = (e.clientX - rect.left) / rect.width;
    const newTime = pos * duration;
    if (videoRef.current) {
      videoRef.current.currentTime = newTime;
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = (e.clientX - rect.left) / rect.width;
    setHoverPosition(pos);
    setHoverTime(pos * duration);
    if (thumbVideoRef.current) {
      thumbVideoRef.current.currentTime = pos * duration;
    }
  };

  const handleMouseLeave = () => {
    setHoverTime(null);
  };

  const formatTime = (time: number) => {
    if (isNaN(time)) return "00:00";
    const m = Math.floor(time / 60).toString().padStart(2, '0');
    const s = Math.floor(time % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleContainerMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) setShowControls(false);
    }, 3000);
  };

  const skipIntro = () => {
    if (videoRef.current && intro) {
      videoRef.current.currentTime = intro.end;
    }
  };

  const skipOutro = () => {
    if (videoRef.current && outro) {
      videoRef.current.currentTime = outro.end;
    }
  };

  const showSkipIntro = intro && currentTime >= intro.start && currentTime <= intro.end;
  const showSkipOutro = outro && currentTime >= outro.start && currentTime <= outro.end;

  useEffect(() => {
    if (countdown === null) return;
    
    if (countdown === 0) {
      setCountdown(null);
      if (nextEp) {
        onWatch(nextEp);
      }
      return;
    }

    const timer = setTimeout(() => {
      setCountdown(prev => prev !== null ? prev - 1 : null);
    }, 1000);

    return () => clearTimeout(timer);
  }, [countdown, nextEp, onWatch]);

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      <div className="flex items-center justify-between mb-6">
        <button onClick={onBack} className="flex items-center gap-3 text-blue-400 hover:text-white font-medium">
          <ArrowLeft className="w-4 h-4" /> Back to Details
        </button>
        <h2 className="text-xl sm:text-2xl font-bold truncate ml-4">
          {anime?.name} - {episode.episodeNumber || episode.number ? `Episode ${episode.episodeNumber || episode.number}` : episode.title || 'Watch'}
        </h2>
      </div>

      <div 
        className="relative bg-black rounded-2xl overflow-hidden shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5)] mb-8 aspect-video group"
        onMouseMove={handleContainerMouseMove}
        onMouseLeave={() => isPlaying && setShowControls(false)}
      >
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-900/80 z-10">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
          </div>
        )}
        {countdown !== null && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 z-20 backdrop-blur-sm">
            <h3 className="text-2xl font-bold mb-4">Next Episode starting in...</h3>
            <div className="text-6xl font-black text-blue-500 mb-8">{countdown}</div>
            <div className="flex gap-4">
              <button onClick={() => setCountdown(null)} className="bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-xl font-bold transition">
                Cancel
              </button>
              <button onClick={() => { setCountdown(null); onWatch(nextEp); }} className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-bold transition">
                Play Now
              </button>
            </div>
          </div>
        )}

        {showSkipIntro && (
          <button 
            onClick={skipIntro}
            className="absolute bottom-24 right-8 z-20 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white px-4 py-2 rounded-lg font-bold transition flex items-center gap-2"
          >
            <StepForward className="w-4 h-4" /> Skip Intro
          </button>
        )}

        {showSkipOutro && (
          <button 
            onClick={skipOutro}
            className="absolute bottom-24 right-8 z-20 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white px-4 py-2 rounded-lg font-bold transition flex items-center gap-2"
          >
            <StepForward className="w-4 h-4" /> Skip Outro
          </button>
        )}

        <video 
          ref={videoRef} 
          crossOrigin="anonymous" 
          className="w-full h-full cursor-pointer" 
          playsInline
          onClick={togglePlay}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onEnded={handleVideoEnded}
        >
          {showSubtitles && subtitles.map((sub: any, idx: number) => (
            <track 
              key={idx} 
              kind="captions" 
              src={sub.url} 
              srcLang={sub.lang?.toLowerCase().substring(0, 2) || 'en'} 
              label={sub.lang} 
              default={sub.default || sub.lang === 'English'} 
            />
          ))}
        </video>

        {/* Custom Controls Overlay */}
        <div className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pt-12 pb-4 transition-opacity duration-300 z-10 ${showControls || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
          
          {/* Seek Bar */}
          <div 
            className="relative h-2 bg-white/20 rounded-full mb-4 cursor-pointer group/seek"
            onClick={handleSeek}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          >
            <div 
              className="absolute top-0 left-0 h-full bg-blue-500 rounded-full pointer-events-none"
              style={{ width: `${(currentTime / duration) * 100}%` }}
            />
            {hoverTime !== null && (
              <div 
                className="absolute bottom-full mb-2 -translate-x-1/2 flex flex-col items-center pointer-events-none"
                style={{ left: `${hoverPosition * 100}%` }}
              >
                <div className="w-32 aspect-video bg-black rounded-lg border border-white/20 overflow-hidden mb-1 shadow-xl">
                  <video ref={thumbVideoRef} muted className="w-full h-full object-cover" />
                </div>
                <div className="bg-black/80 text-white text-xs px-2 py-1 rounded font-medium">
                  {formatTime(hoverTime)}
                </div>
              </div>
            )}
          </div>

          {/* Controls Row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button onClick={togglePlay} className="text-white hover:text-blue-400 transition">
                {isPlaying ? <Pause className="w-6 h-6 fill-current" /> : <Play className="w-6 h-6 fill-current" />}
              </button>
              
              <div className="flex items-center gap-2 group/vol relative">
                <button onClick={toggleMute} className="text-white hover:text-blue-400 transition">
                  {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <input 
                  type="range" 
                  min="0" max="1" step="0.05" 
                  value={isMuted ? 0 : volume} 
                  onChange={handleVolumeChange}
                  className="w-0 opacity-0 group-hover/vol:w-20 group-hover/vol:opacity-100 transition-all duration-300 accent-blue-500 cursor-pointer"
                />
              </div>

              <div className="text-white/80 text-sm font-medium font-mono">
                {formatTime(currentTime)} / {formatTime(duration)}
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 text-white">
                <Gauge className="w-4 h-4" />
                <select 
                  value={playbackRate} 
                  onChange={handleSpeedChange}
                  className="bg-transparent text-white text-sm outline-none cursor-pointer font-medium"
                >
                  <option value="0.5" className="bg-zinc-900">0.5x</option>
                  <option value="1" className="bg-zinc-900">1x</option>
                  <option value="1.5" className="bg-zinc-900">1.5x</option>
                  <option value="2" className="bg-zinc-900">2x</option>
                </select>
              </div>

              {subtitles.length > 0 && (
                <button 
                  onClick={() => setShowSubtitles(!showSubtitles)}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded text-sm font-bold transition ${showSubtitles ? 'bg-blue-600 text-white' : 'bg-white/20 text-white hover:bg-white/30'}`}
                >
                  <MessageSquare className="w-4 h-4" />
                  CC
                </button>
              )}

              <button onClick={toggleFullScreen} className="text-white hover:text-blue-400 transition">
                <Expand className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-4">
        {prevEp && (
          <button onClick={() => onWatch(prevEp)} className="flex items-center gap-3 bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-2xl font-medium transition text-sm sm:text-base">
            <StepBack className="w-4 h-4" /> Prev Ep
          </button>
        )}
        <button onClick={toggleFullScreen} className="flex items-center gap-3 bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-2xl font-medium transition text-sm sm:text-base">
          <Expand className="w-4 h-4" /> Full Screen
        </button>
        <button onClick={switchProxy} className="flex items-center gap-3 bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-2xl font-medium transition text-sm sm:text-base">
          <RotateCw className="w-4 h-4" /> Switch Node ({proxyIndex === 0 ? 'Default' : `Proxy ${proxyIndex}`})
        </button>
        <button onClick={() => setServer(s => s === 'vidstreaming' ? 'vidcloud' : 'vidstreaming')} className="flex items-center gap-3 bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-2xl font-medium transition text-sm sm:text-base">
          <Server className="w-4 h-4" /> Server: {server === 'vidstreaming' ? 'VidStreaming' : 'VidCloud (Ads Free)'}
        </button>
        {streamUrl && (
          <button onClick={() => window.open(streamUrl, '_blank')} className="flex items-center gap-3 bg-zinc-800 hover:bg-zinc-700 px-6 py-3 rounded-2xl font-medium transition text-sm sm:text-base">
            <Download className="w-4 h-4" /> Download
          </button>
        )}
        <button onClick={() => setIsAutoPlayEnabled(!isAutoPlayEnabled)} className={`flex items-center gap-3 px-6 py-3 rounded-2xl font-medium transition text-sm sm:text-base ${isAutoPlayEnabled ? 'bg-blue-600/20 text-blue-400 hover:bg-blue-600/30' : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400'}`}>
          Auto-play Next: {isAutoPlayEnabled ? 'ON' : 'OFF'}
        </button>
        {nextEp && (
          <button onClick={() => onWatch(nextEp)} className="flex items-center gap-3 bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-2xl font-medium transition text-sm sm:text-base">
            Next Ep <StepForward className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="mt-12 pt-8 border-t border-zinc-900">
        <h3 className="text-xl sm:text-2xl font-bold mb-6">Episodes</h3>
        <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide" style={{ scrollbarWidth: 'none' }}>
          {episodes.length > 0 ? episodes.map((ep: any, idx: number) => {
            const isCurrent = (ep.episodeId || ep.id) === (episode.episodeId || episode.id);
            return (
              <button 
                key={ep.episodeId || ep.id || idx}
                onClick={() => onWatch(ep)}
                className={`flex-shrink-0 border transition-all py-3 px-6 rounded-xl text-sm font-medium whitespace-nowrap ${
                  isCurrent 
                    ? 'bg-blue-600 border-blue-500 text-white' 
                    : 'bg-[#1f1f1f] border-[#333] hover:bg-blue-500 hover:border-blue-500 hover:text-white'
                }`}
              >
                {ep.episodeNumber || ep.number ? `Episode ${ep.episodeNumber || ep.number}` : ep.title || `Episode ${idx + 1}`}
              </button>
            );
          }) : (
            <div className="text-zinc-500">No episodes found.</div>
          )}
        </div>
      </div>

      {anime?.recommendedAnimes?.length > 0 && (
        <div className="mt-12 pt-8 border-t border-zinc-900">
          <h3 className="text-xl sm:text-2xl font-bold mb-6 flex items-center gap-2">
            <Layers className="text-blue-500 w-6 h-6" /> Recommended Anime
          </h3>
          <div className="flex gap-5 overflow-x-auto pb-5 scrollbar-hide" style={{ scrollbarWidth: 'none' }}>
            {anime.recommendedAnimes.map((rec: any) => (
              <AnimeCard 
                key={rec.id} 
                anime={normalizeAnime(rec)} 
                onClick={() => onShowDetails(rec.id)} 
                isWatchlisted={watchlist?.some((a: any) => a.id === rec.id)}
                onToggleWatchlist={(e) => { e.stopPropagation(); onToggleWatchlist(normalizeAnime(rec)); }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}


'use client';

import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, Upload, RefreshCw, Folder, Trash2, CheckCircle2, 
  AlertCircle, FileText, Globe, Layers, ArrowUpRight, Database
} from 'lucide-react';

function loadLottie(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Window not defined'));
  if ((window as any).lottie) return Promise.resolve((window as any).lottie);

  return new Promise((resolve, reject) => {
    const existing = document.getElementById('lottie-script');
    if (existing) {
      if ((window as any).lottie) {
        resolve((window as any).lottie);
      } else {
        existing.addEventListener('load', () => resolve((window as any).lottie));
        existing.addEventListener('error', reject);
      }
      return;
    }

    const script = document.createElement('script');
    script.id = 'lottie-script';
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/bodymovin/5.12.2/lottie.min.js';
    script.async = true;
    script.onload = () => {
      if ((window as any).lottie) {
        resolve((window as any).lottie);
      } else {
        reject(new Error('lottie not found on window'));
      }
    };
    script.onerror = () => {
      const fbScript = document.createElement('script');
      fbScript.src = 'https://cdn.jsdelivr.net/npm/lottie-web@5.12.2/build/player/lottie.min.js';
      fbScript.async = true;
      fbScript.onload = () => resolve((window as any).lottie);
      fbScript.onerror = reject;
      document.body.appendChild(fbScript);
    };
    document.body.appendChild(script);
  });
}

const tgsCache = new Map<string, any>();

function TgsThumbnail({
  file,
  url,
  name,
  isCover = false,
  className = 'w-12 h-12',
}: {
  file?: File;
  url?: string;
  name?: string;
  isCover?: boolean;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<any>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [loading, setLoading] = useState(true);

  // Lazy load using IntersectionObserver
  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible || !containerRef.current) return;

    let isCancelled = false;

    async function renderAnimation() {
      try {
        setLoading(true);
        setHasError(false);

        const cacheKey = file ? `${file.name}_${file.size}_${file.lastModified}` : (url || '');
        let animationData = cacheKey ? tgsCache.get(cacheKey) : null;

        if (!animationData) {
          if (file) {
            const lower = file.name.toLowerCase();
            if (lower.endsWith('.tgs')) {
              const ds = new DecompressionStream('gzip');
              const stream = file.stream().pipeThrough(ds);
              const text = await new Response(stream).text();
              animationData = JSON.parse(text);
            } else if (lower.endsWith('.json')) {
              const text = await file.text();
              animationData = JSON.parse(text);
            }
          } else if (url) {
            const lower = url.toLowerCase();
            if (lower.endsWith('.tgs')) {
              const res = await fetch(url);
              const ds = new DecompressionStream('gzip');
              const stream = res.body!.pipeThrough(ds);
              const text = await new Response(stream).text();
              animationData = JSON.parse(text);
            } else if (lower.endsWith('.json')) {
              const res = await fetch(url);
              animationData = await res.json();
            }
          }

          if (cacheKey && animationData) {
            tgsCache.set(cacheKey, animationData);
          }
        }

        if (isCancelled || !containerRef.current || !animationData) {
          if (!animationData) setHasError(true);
          setLoading(false);
          return;
        }

        const lottie = await loadLottie();
        if (isCancelled || !containerRef.current) return;

        if (animRef.current) {
          try {
            animRef.current.destroy();
          } catch (_) {}
          animRef.current = null;
        }

        containerRef.current.innerHTML = '';
        const anim = lottie.loadAnimation({
          container: containerRef.current,
          renderer: 'svg',
          loop: isCover,
          autoplay: isCover,
          animationData,
        });
        animRef.current = anim;

        if (!isCover) {
          anim.addEventListener('DOMLoaded', () => {
            if (!isCancelled && anim) {
              const total = anim.totalFrames || 30;
              const target = Math.min(8, Math.floor(total / 3));
              anim.goToAndStop(target, true);
            }
          });
        }

        setLoading(false);
      } catch (err) {
        if (!isCancelled) {
          console.warn('TgsThumbnail render notice:', err);
          setHasError(true);
          setLoading(false);
        }
      }
    }

    renderAnimation();

    return () => {
      isCancelled = true;
      if (animRef.current) {
        try {
          animRef.current.destroy();
        } catch (_) {}
        animRef.current = null;
      }
    };
  }, [isVisible, file, url, isCover]);

  const handleMouseEnter = () => {
    if (animRef.current && !isCover) {
      animRef.current.play();
    }
  };

  const handleMouseLeave = () => {
    if (animRef.current && !isCover) {
      animRef.current.pause();
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`relative ${className} flex items-center justify-center overflow-hidden [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain`}
    >
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-zinc-800/40 rounded">
          <div className="w-3 h-3 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
        </div>
      )}
      {hasError && !loading && (
        <div className="w-full h-full rounded bg-zinc-800 flex items-center justify-center text-[10px] font-bold text-zinc-400">
          {name?.split('.').pop()?.toUpperCase() || 'TGS'}
        </div>
      )}
    </div>
  );
}

interface StickerPack {
  id: string;
  name: string;
  iconEmoji?: string;
  coverUrl?: string;
  stickersCount: number;
  files: string[];
  sampleUrls?: string[];
  createdAt?: string;
}

interface FilePreviewItem {
  file: File;
  name: string;
  url: string;
  isImage: boolean;
}

export function StickersManagerView() {
  const [packs, setPacks] = useState<StickerPack[]>([]);
  const [totalPacks, setTotalPacks] = useState(0);
  const [totalStickers, setTotalStickers] = useState(0);
  const [manifestFound, setManifestFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Upload modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [packName, setPackName] = useState('');
  const [iconEmoji, setIconEmoji] = useState('✨');
  const [selectedFiles, setSelectedFiles] = useState<FileList | null>(null);
  const [filePreviews, setFilePreviews] = useState<FilePreviewItem[]>([]);
  const [selectedCoverIndex, setSelectedCoverIndex] = useState<number>(0);

  const fetchStickers = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/stickers');
      const data = await res.json();
      if (data.success) {
        setPacks(data.packs || []);
        setTotalPacks(data.totalPacks || 0);
        setTotalStickers(data.totalStickers || 0);
        setManifestFound(data.manifestFound || false);
      } else {
        setFeedback({ type: 'error', message: data.error || 'Failed to fetch stickers' });
      }
    } catch (err: any) {
      console.error('Failed to load stickers:', err);
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStickers();
  }, []);

  const handleGenerateManifest = async () => {
    try {
      setGenerating(true);
      setFeedback(null);
      const res = await fetch('/api/admin/stickers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate_manifest' }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ type: 'success', message: 'Manifest generated and Cloudflare R2 CDN synced!' });
        fetchStickers();
      } else {
        setFeedback({ type: 'error', message: data.error || 'Failed to generate manifest' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setGenerating(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) {
      setSelectedFiles(null);
      setFilePreviews([]);
      return;
    }

    setSelectedFiles(files);

    // Clean up old object URLs
    filePreviews.forEach((p) => {
      if (p.url) URL.revokeObjectURL(p.url);
    });

    const previews: FilePreviewItem[] = [];
    let detectedName = packName;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const isImg = /\.(png|webp|gif|svg|jpe?g)$/i.test(file.name);
      const url = isImg ? URL.createObjectURL(file) : '';
      previews.push({
        file,
        name: file.name,
        url,
        isImage: isImg,
      });

      // Auto-derive pack name if empty
      if (!detectedName) {
        if (file.webkitRelativePath && file.webkitRelativePath.includes('/')) {
          detectedName = file.webkitRelativePath.split('/')[0];
        } else {
          const clean = file.name.replace(/\.[^/.]+$/, '');
          const match = clean.match(/^([A-Za-z0-9]+)[_-]?\d*$/);
          if (match && match[1]) {
            detectedName = match[1];
          }
        }
      }
    }

    setFilePreviews(previews);
    setSelectedCoverIndex(0);
    if (!packName && detectedName) {
      setPackName(detectedName);
    }
  };

  const handleCloseModal = () => {
    filePreviews.forEach((p) => {
      if (p.url) URL.revokeObjectURL(p.url);
    });
    setIsModalOpen(false);
    setSelectedFiles(null);
    setFilePreviews([]);
    setPackName('');
    setIconEmoji('✨');
    setSelectedCoverIndex(0);
  };

  const handleUploadPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packName.trim() || !selectedFiles || selectedFiles.length === 0) {
      setFeedback({ type: 'error', message: 'Please provide a pack name and select files.' });
      return;
    }

    try {
      setUploading(true);
      setFeedback(null);
      const formData = new FormData();
      formData.append('packName', packName.trim());
      formData.append('iconEmoji', '');

      // Append selected cover file name
      const coverFile = filePreviews[selectedCoverIndex]?.name || '';
      if (coverFile) {
        formData.append('coverFileName', coverFile);
      }

      for (let i = 0; i < selectedFiles.length; i++) {
        formData.append('files', selectedFiles[i]);
      }

      const res = await fetch('/api/admin/stickers', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();

      if (data.success) {
        setFeedback({ 
          type: 'success', 
          message: data.message || `Pack '${packName}' uploaded to Cloudflare R2 and synced to database successfully!` 
        });
        handleCloseModal();
        fetchStickers();
      } else {
        setFeedback({ type: 'error', message: data.error || 'Upload failed' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePack = async (id: string) => {
    if (!confirm(`Are you sure you want to delete pack '${id}'? This will remove all stickers in this pack from database and update manifest.`)) {
      return;
    }

    try {
      setLoading(true);
      const res = await fetch('/api/admin/stickers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_pack', packName: id }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ type: 'success', message: data.message });
        fetchStickers();
      } else {
        setFeedback({ type: 'error', message: data.error || 'Delete failed' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-indigo-500/10 text-indigo-500 border border-indigo-500/20">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                Stickers & Dynamic Packs
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
                  Cloudflare R2 Live
                </span>
              </h1>
              <p className="text-sm text-zinc-400 mt-0.5">
                Manage global animated sticker packs for ZEV Chat and Live broadcasts with Cloudflare R2 and Supabase database.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleGenerateManifest}
            disabled={generating}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-semibold transition border border-zinc-700/60 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
            {generating ? 'Running Sync...' : 'Sync Manifest (R2)'}
          </button>

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition shadow-lg shadow-indigo-600/20"
          >
            <Upload className="w-4 h-4" />
            Upload New Pack
          </button>
        </div>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div
          className={`p-4 rounded-xl flex items-center gap-3 text-sm font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Total Global Packs</span>
            <Folder className="w-4 h-4 text-indigo-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">{totalPacks}</p>
          <span className="text-xs text-zinc-500 mt-1 block">Live in Database & R2</span>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Total Animated Stickers</span>
            <Layers className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2">{totalStickers}</p>
          <span className="text-xs text-zinc-500 mt-1 block">TGS / JSON / WebP / PNG</span>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Cloudflare R2 CDN</span>
            <Globe className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-lg font-bold text-emerald-400 mt-2">media.zevapp.com</p>
          <span className="text-xs text-zinc-500 mt-1 block">Zero App Update Sync</span>
        </div>

        <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Database Engine</span>
            <Database className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-lg font-bold text-white mt-2">PostgreSQL</p>
          <span className="text-xs text-zinc-500 mt-1 block">sticker_packs & stickers</span>
        </div>
      </div>

      {/* Packs Grid */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-white">Active Sticker Packs</h2>

        {loading ? (
          <div className="p-12 text-center text-zinc-400">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-400" />
            Loading sticker packs from database...
          </div>
        ) : packs.length === 0 ? (
          <div className="p-12 text-center bg-zinc-900/40 rounded-2xl border border-zinc-800 text-zinc-400">
            No packs found. Click &quot;Upload New Pack&quot; to add your first animated sticker pack!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {packs.map((pack) => (
              <div
                key={pack.id}
                className="p-5 rounded-2xl bg-zinc-900/50 border border-zinc-800 hover:border-zinc-700 transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-indigo-500/10 flex items-center justify-center text-xl font-bold border border-indigo-500/20 overflow-hidden flex-shrink-0">
                        {pack.coverUrl ? (
                          (pack.coverUrl.toLowerCase().endsWith('.tgs') || pack.coverUrl.toLowerCase().endsWith('.json')) ? (
                            <TgsThumbnail
                              url={pack.coverUrl}
                              name={pack.name}
                              isCover={true}
                              className="w-full h-full p-1"
                            />
                          ) : (
                            <img
                              src={pack.coverUrl}
                              alt={pack.name}
                              className="w-full h-full object-contain p-1"
                            />
                          )
                        ) : (
                          pack.iconEmoji || '✨'
                        )}
                      </div>
                      <div>
                        <h3 className="font-semibold text-white text-base">{pack.name}</h3>
                        <p className="text-xs text-zinc-400">{pack.id}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDeletePack(pack.id)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                      title="Delete pack"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-zinc-800 text-xs font-semibold text-zinc-300">
                      {pack.stickersCount} Stickers
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-xs font-semibold text-emerald-400 border border-emerald-500/20">
                      Cloudflare R2 Live
                    </span>
                  </div>

                  {pack.files && pack.files.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-zinc-800/80">
                      <p className="text-xs text-zinc-500 mb-2 font-medium">Sample Files:</p>
                      <div className="flex flex-wrap gap-1.5">
                        {pack.files.map((file, fIdx) => (
                          <span
                            key={fIdx}
                            className="text-[11px] px-2 py-0.5 rounded bg-zinc-800/70 text-zinc-400 border border-zinc-700/40"
                          >
                            {file}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-5 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-500">
                  <span className="truncate max-w-[200px]">media.zevapp.com/stickers/{pack.id}</span>
                  <span className="text-emerald-400 font-medium flex items-center gap-1">
                    Ready <ArrowUpRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upload Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-indigo-400" />
                Upload New Sticker / Emoji Pack
              </h3>
              <button
                onClick={handleCloseModal}
                className="text-zinc-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUploadPack} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  1. Select Sticker / Emoji Files (.webp, .png, .gif, .json, .tgs)
                </label>
                <input
                  type="file"
                  multiple
                  onChange={handleFileChange}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-300 text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
                />
                <p className="text-[11px] text-zinc-400 mt-1.5">
                  Direct upload to Cloudflare R2 (<code className="text-indigo-400">media.zevapp.com</code>) & instant database sync.
                </p>
              </div>

              {/* Dynamic Sticker Preview & Cover Selection */}
              {filePreviews.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-zinc-200">
                      2. Choose Pack Cover Icon ({filePreviews.length} files selected)
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-indigo-500/10 border border-indigo-500/30 overflow-hidden flex items-center justify-center flex-shrink-0">
                        {filePreviews[selectedCoverIndex]?.isImage ? (
                          <img
                            src={filePreviews[selectedCoverIndex]?.url}
                            alt="Cover"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <TgsThumbnail
                            file={filePreviews[selectedCoverIndex]?.file}
                            name={filePreviews[selectedCoverIndex]?.name}
                            isCover={true}
                            className="w-full h-full"
                          />
                        )}
                      </div>
                      <span className="text-[11px] text-indigo-400 font-medium truncate max-w-[180px]">
                        {filePreviews[selectedCoverIndex]?.name}
                      </span>
                    </div>
                  </div>
                  <div className="max-h-56 overflow-y-auto p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800 grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {filePreviews.map((p, idx) => (
                      <div
                        key={idx}
                        onClick={() => setSelectedCoverIndex(idx)}
                        className={`relative rounded-xl p-2 flex flex-col items-center justify-center cursor-pointer transition border ${
                          selectedCoverIndex === idx
                            ? 'bg-indigo-600/20 border-indigo-500 ring-2 ring-indigo-500/50 shadow-lg shadow-indigo-500/20'
                            : 'bg-zinc-900 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {selectedCoverIndex === idx && (
                          <span className="absolute -top-1.5 -right-1.5 bg-indigo-500 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] shadow font-bold z-10">
                            ✓
                          </span>
                        )}
                        <div className="w-12 h-12 flex items-center justify-center">
                          {p.isImage ? (
                            <img
                              src={p.url}
                              alt={p.name}
                              className="w-12 h-12 object-contain rounded"
                            />
                          ) : (p.name.toLowerCase().endsWith('.tgs') || p.name.toLowerCase().endsWith('.json')) ? (
                            <TgsThumbnail
                              file={p.file}
                              name={p.name}
                              isCover={selectedCoverIndex === idx}
                              className="w-12 h-12 rounded"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded bg-zinc-800 flex items-center justify-center text-[10px] font-bold text-zinc-400">
                              {p.name.split('.').pop()?.toUpperCase() || 'FILE'}
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] text-zinc-400 mt-1 truncate w-full text-center">
                          {p.name}
                        </span>
                        {selectedCoverIndex === idx && (
                          <span className="mt-0.5 text-[9px] font-bold text-indigo-400">
                            ★ Cover
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  2. Pack Folder / ID Name (e.g. `DuckEmoji`, `FunkyGoose`)
                </label>
                <input
                  type="text"
                  value={packName}
                  onChange={(e) => setPackName(e.target.value)}
                  placeholder="e.g. DuckEmoji"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-800 border border-zinc-700 text-white placeholder-zinc-500 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-sm font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition flex items-center gap-2 disabled:opacity-50"
                >
                  {uploading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Uploading to Cloudflare R2...
                    </>
                  ) : (
                    'Upload to Cloudflare R2'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

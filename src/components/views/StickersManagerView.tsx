'use client';

import React, { useState, useEffect } from 'react';
import { 
  Sparkles, Upload, RefreshCw, Folder, Trash2, CheckCircle2, 
  AlertCircle, FileText, Globe, Layers, ArrowUpRight, Database
} from 'lucide-react';

interface StickerPack {
  id: string;
  name: string;
  iconEmoji?: string;
  stickersCount: number;
  files: string[];
  sampleUrls?: string[];
  createdAt?: string;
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
      formData.append('iconEmoji', iconEmoji.trim() || '✨');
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
        setIsModalOpen(false);
        setPackName('');
        setIconEmoji('✨');
        setSelectedFiles(null);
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
                      <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center text-xl font-bold border border-indigo-500/20">
                        {pack.iconEmoji || '✨'}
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
          <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-indigo-400" />
                Upload New Sticker / Emoji Pack
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-zinc-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUploadPack} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Pack Folder Name (e.g. `DuckEmoji`, `FunkyGoose`, `CoolCat`)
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

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Pack Icon Emoji (e.g. 🦆, 🪿, 🍒, 🍓, 🐱)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={iconEmoji}
                    onChange={(e) => setIconEmoji(e.target.value)}
                    placeholder="🦆"
                    className="w-20 px-3.5 py-2.5 text-center text-xl rounded-xl bg-zinc-800 border border-zinc-700 text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                  <div className="flex gap-1.5">
                    {['🦆', '🪿', '🐱', '🍒', '🍓', '🔥', '❤️', '😎', '🎉'].map((em) => (
                      <button
                        type="button"
                        key={em}
                        onClick={() => setIconEmoji(em)}
                        className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center transition border ${
                          iconEmoji === em
                            ? 'bg-indigo-600/30 border-indigo-500'
                            : 'bg-zinc-800 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Select Sticker / Emoji Files (.tgs, .json, .webp, .png, .gif)
                </label>
                <input
                  type="file"
                  multiple
                  onChange={(e) => setSelectedFiles(e.target.files)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-300 text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
                />
                <p className="text-[11px] text-zinc-400 mt-1.5">
                  All files will be uploaded directly to Cloudflare R2 (<code className="text-indigo-400">media.zevapp.com</code>) and recorded in PostgreSQL. Zero app update required!
                </p>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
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

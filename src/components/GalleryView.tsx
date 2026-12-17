import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Trash2,
  Hand,
  Upload,
  Search,
  Images,
  Wand2,
} from 'lucide-react';
import type { GalleryImage } from '../types/dooms';

interface GalleryViewProps {
  images: GalleryImage[];
  onSaveUploadedImage: (image: GalleryImage) => Promise<void>;
  onDeleteImage: (id: string) => Promise<void>;
  onOpenInStudio: (image: GalleryImage) => void;
  onGoToGenerator: () => void;
}

export const GalleryView: React.FC<GalleryViewProps> = ({
  images,
  onSaveUploadedImage,
  onDeleteImage,
  onOpenInStudio,
  onGoToGenerator,
}) => {
  const [query, setQuery] = useState('');
  const [filterSource, setFilterSource] = useState<'all' | 'generated' | 'uploaded'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return images.filter((img) => {
      if (filterSource !== 'all' && img.source !== filterSource) return false;
      if (!q) return true;
      return img.prompt.toLowerCase().includes(q) || img.model.toLowerCase().includes(q);
    });
  }, [images, query, filterSource]);

  const handleDownload = (img: GalleryImage) => {
    const a = document.createElement('a');
    a.href = img.dataUrl;
    const slug = img.prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'dooms-image';
    a.download = `${slug}.png`;
    a.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose a valid image file (PNG, JPEG, or WebP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setUploadError('Image exceeds the 8 MB limit for local IndexedDB gallery storage.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      const item: GalleryImage = {
        id: crypto.randomUUID(),
        prompt: file.name.replace(/\.[^.]+$/, ''),
        dataUrl: result,
        aspectRatio: 'custom',
        model: 'local-upload',
        createdAt: Date.now(),
        source: 'uploaded',
      };
      await onSaveUploadedImage(item);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#ECFDF5]">
              Image Gallery
            </h1>
            <p className="text-sm text-[#9EC2B3]">
              Saved artwork and imported visuals preserved locally in IndexedDB.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-[#0D2119] px-4 py-2 text-xs font-medium text-[#ECFDF5] hover:border-[#34D399] whitespace-nowrap"
            >
              <Upload className="h-4 w-4 text-[#34D399]" />
              <span>Upload Image</span>
            </button>
            <button
              type="button"
              onClick={onGoToGenerator}
              className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120D] hover:bg-[#34D399] whitespace-nowrap"
            >
              <Wand2 className="h-4 w-4" />
              <span>Generate New</span>
            </button>
          </div>
        </div>

        {uploadError && (
          <div className="rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3 text-xs text-red-200">
            {uploadError}
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7DA898]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter gallery by prompt or name…"
              aria-label="Search gallery images"
              className="w-full rounded-xl border border-emerald-500/20 bg-[#0D2119] py-2.5 pl-10 pr-4 text-sm text-[#ECFDF5] placeholder-[#6B9484] focus:border-[#34D399] focus:outline-none"
            />
          </div>

          <div className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/20 bg-[#0D2119] p-1 shrink-0">
            {(['all', 'generated', 'uploaded'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterSource(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  filterSource === tab
                    ? 'bg-[#10B981] text-[#04120D]'
                    : 'text-[#9EC2B3] hover:text-[#ECFDF5]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-emerald-500/15 bg-[#0D2119] p-12 text-center space-y-4">
            <Images className="mx-auto h-9 w-9 text-[#10B981]" />
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-[#ECFDF5]">
                {images.length === 0 ? 'Your gallery is empty' : 'No matching images'}
              </h2>
              <p className="text-sm text-[#9EC2B3]">
                {images.length === 0
                  ? 'Generate images with Gemini or upload your own photo to explore in 3D Gesture Studio.'
                  : 'Try clearing your search filter.'}
              </p>
            </div>
            {images.length === 0 && (
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onGoToGenerator}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120D] hover:bg-[#34D399]"
                >
                  <Wand2 className="h-4 w-4" />
                  <span>Open Image Generator</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-[#07130F] px-4 py-2 text-xs font-medium text-[#ECFDF5] hover:border-[#34D399]"
                >
                  <Upload className="h-4 w-4 text-[#34D399]" />
                  <span>Upload Local Image</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((img) => {
              const isDeleting = confirmDeleteId === img.id;
              return (
                <article
                  key={img.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-emerald-500/18 bg-[#0D2119]"
                >
                  <div className="aspect-[4/3] bg-[#07130F] overflow-hidden">
                    <img
                      src={img.dataUrl}
                      alt={img.prompt}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                    <div className="space-y-1.5">
                      <p className="line-clamp-2 text-sm font-medium text-[#ECFDF5]">
                        {img.prompt}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-[#7DA898] tabular-nums">
                        <span>{img.source === 'generated' ? 'Gemini' : 'Uploaded'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{new Date(img.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-emerald-500/10">
                      <button
                        type="button"
                        onClick={() => onOpenInStudio(img)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#04120D] hover:bg-[#34D399] whitespace-nowrap"
                      >
                        <Hand className="h-3.5 w-3.5" />
                        <span>3D Gesture</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDownload(img)}
                          className="rounded-lg p-2 text-[#9EC2B3] hover:bg-emerald-500/15 hover:text-[#ECFDF5]"
                          aria-label="Download image"
                          title="Download image"
                        >
                          <Download className="h-4 w-4" />
                        </button>

                        {isDeleting ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                void onDeleteImage(img.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-red-500/20 border border-red-400/40 px-2 py-1 text-xs font-medium text-red-200"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-1.5 py-1 text-xs text-[#94B8AA]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(img.id)}
                            className="rounded-lg p-2 text-[#9EC2B3] hover:bg-red-500/15 hover:text-red-300"
                            aria-label="Delete image"
                            title="Delete image"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

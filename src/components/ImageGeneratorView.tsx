import React, { useState } from 'react';
import {
  Wand2,
  Download,
  Hand,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Images,
} from 'lucide-react';
import type { AspectRatioOption, GalleryImage } from '../types/dooms';

interface ImageGeneratorViewProps {
  recentImages: GalleryImage[];
  onSaveGeneratedImage: (image: GalleryImage) => Promise<void>;
  onOpenInStudio: (image: GalleryImage) => void;
  onOpenGallery: () => void;
}

const ASPECT_RATIOS: Array<{ value: AspectRatioOption; label: string }> = [
  { value: '1:1', label: '1:1 Square' },
  { value: '16:9', label: '16:9 Wide' },
  { value: '4:3', label: '4:3 Standard' },
  { value: '3:4', label: '3:4 Portrait' },
  { value: '9:16', label: '9:16 Vertical' },
];

const MODEL_OPTIONS = [
  { value: 'gemini-3.1-flash-lite-image', label: 'Flash Image (Fast)' },
  { value: 'gemini-nano-banana-3', label: 'Nano Banana 3 (High Detail)' },
];

const SAMPLE_PROMPTS = [
  'Bioluminescent emerald crystal monolith rising from black volcanic glass, dramatic rim lighting',
  'Minimalist futuristic architectural pavilion in an ancient moss forest at twilight',
  'Macro photography of liquid emerald metal droplets on brushed obsidian stone',
];

export const ImageGeneratorView: React.FC<ImageGeneratorViewProps> = ({
  recentImages,
  onSaveGeneratedImage,
  onOpenInStudio,
  onOpenGallery,
}) => {
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioOption>('1:1');
  const [model, setModel] = useState('gemini-3.1-flash-lite-image');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestImage, setLatestImage] = useState<GalleryImage | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isGenerating) return;

    setIsGenerating(true);
    setError(null);

    try {
      const response = await fetch('/api/image/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          aspectRatio,
          model,
        }),
      });

      const data = (await response.json()) as {
        imageUrl?: string;
        model?: string;
        aspectRatio?: string;
        error?: string;
      };

      if (!response.ok || !data.imageUrl) {
        throw new Error(data.error || `Image generation failed (${response.status}).`);
      }

      const newImage: GalleryImage = {
        id: crypto.randomUUID(),
        prompt: trimmed,
        dataUrl: data.imageUrl,
        aspectRatio: data.aspectRatio || aspectRatio,
        model: data.model || model,
        createdAt: Date.now(),
        source: 'generated',
      };

      await onSaveGeneratedImage(newImage);
      setLatestImage(newImage);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate image from the Gemini backend.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = (img: GalleryImage) => {
    const a = document.createElement('a');
    a.href = img.dataUrl;
    const slug = img.prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'dooms-ai';
    a.download = `${slug}.png`;
    a.click();
  };

  const generatedHistory = recentImages.filter((img) => img.source === 'generated').slice(0, 6);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#ECFDF5]">
              AI Image Generator
            </h1>
            <p className="text-sm text-[#9EC2B3]">
              Generate real images with Gemini models, save automatically to IndexedDB, and open any creation in 3D Gesture Studio.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenGallery}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-[#0D2119] px-4 py-2 text-xs font-medium text-[#ECFDF5] hover:border-[#34D399] whitespace-nowrap shrink-0"
          >
            <Images className="h-4 w-4 text-[#34D399]" />
            <span>Gallery ({recentImages.length})</span>
          </button>
        </div>

        {/* Prompt Form */}
        <form
          onSubmit={handleGenerate}
          className="rounded-2xl border border-emerald-500/20 bg-[#0D2119] p-5 sm:p-6 space-y-5"
        >
          <div>
            <label htmlFor="image-prompt-input" className="block text-sm font-medium text-[#ECFDF5] mb-2">
              Image Prompt
            </label>
            <textarea
              id="image-prompt-input"
              rows={3}
              maxLength={1500}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the scene, lighting, composition, and mood..."
              className="w-full rounded-xl border border-emerald-500/25 bg-[#07130F] p-3.5 text-sm text-[#ECFDF5] placeholder-[#6B9484] focus:border-[#34D399] focus:outline-none focus:ring-2 focus:ring-emerald-400/25"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setPrompt(sample)}
                className="rounded-lg border border-emerald-500/18 bg-[#07130F] px-3 py-1.5 text-left text-xs text-[#9EC2B3] hover:border-[#34D399]/50 hover:text-[#ECFDF5]"
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="aspect-ratio-select" className="block text-xs font-medium text-[#9EC2B3] mb-1.5">
                Aspect Ratio
              </label>
              <select
                id="aspect-ratio-select"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatioOption)}
                className="w-full rounded-xl border border-emerald-500/25 bg-[#07130F] px-3.5 py-2.5 text-sm text-[#ECFDF5] focus:border-[#34D399] focus:outline-none"
              >
                {ASPECT_RATIOS.map((ratio) => (
                  <option key={ratio.value} value={ratio.value}>
                    {ratio.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="image-model-select" className="block text-xs font-medium text-[#9EC2B3] mb-1.5">
                Gemini Image Model
              </label>
              <select
                id="image-model-select"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-xl border border-emerald-500/25 bg-[#07130F] px-3.5 py-2.5 text-sm text-[#ECFDF5] focus:border-[#34D399] focus:outline-none"
              >
                {MODEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <span className="text-xs text-[#7DA898] tabular-nums">
              {prompt.trim().length} / 1500 characters
            </span>
            <button
              type="submit"
              disabled={prompt.trim().length < 2 || isGenerating}
              className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-6 py-2.5 text-sm font-semibold text-[#04120D] transition-all hover:bg-[#34D399] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generating…</span>
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  <span>Generate Image</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Honest Error Feedback */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-red-400/35 bg-red-950/35 p-4 text-sm text-red-200"
          >
            <AlertCircle className="h-5 w-5 shrink-0 text-red-400 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-red-100">Image generation did not complete</p>
              <p className="text-xs leading-relaxed text-red-200/90">{error}</p>
            </div>
          </div>
        )}

        {/* Latest Generated Result */}
        {latestImage && (
          <section className="rounded-2xl border border-emerald-500/25 bg-[#0D2119] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-[#34D399]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Generated &amp; Saved to Gallery</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleDownload(latestImage)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-[#07130F] px-3.5 py-2 text-xs font-medium text-[#ECFDF5] hover:border-[#34D399]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInStudio(latestImage)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120D] hover:bg-[#34D399]"
                >
                  <Hand className="h-3.5 w-3.5" />
                  <span>3D Gesture</span>
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-emerald-500/20 bg-[#07130F]">
              <img
                src={latestImage.dataUrl}
                alt={latestImage.prompt}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[540px] w-auto object-contain"
              />
            </div>

            <p className="text-xs text-[#9EC2B3]">
              {latestImage.prompt} · {latestImage.aspectRatio} · {latestImage.model}
            </p>
          </section>
        )}

        {/* Recent Generated Images */}
        {generatedHistory.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#ECFDF5]">
              Recently Generated
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {generatedHistory.map((img) => (
                <div
                  key={img.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-emerald-500/18 bg-[#0D2119]"
                >
                  <div className="aspect-square bg-[#07130F] overflow-hidden">
                    <img
                      src={img.dataUrl}
                      alt={img.prompt}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4 gap-3">
                    <p className="line-clamp-2 text-xs text-[#C2DBD0]">{img.prompt}</p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDownload(img)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-[#07130F] px-3 py-1.5 text-xs font-medium text-[#ECFDF5] hover:border-[#34D399]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInStudio(img)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#04120D] hover:bg-[#34D399]"
                      >
                        <Hand className="h-3.5 w-3.5" />
                        <span>3D Gesture</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

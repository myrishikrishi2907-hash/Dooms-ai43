import React from 'react';
import { ShieldCheck, Cpu, Database, Layers } from 'lucide-react';
import { DoomsLogo } from './DoomsLogo';

export const AboutView: React.FC = () => {
  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="rounded-2xl border border-emerald-500/20 bg-[#0D2119] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <DoomsLogo size={64} />
          <div className="space-y-1.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#ECFDF5]">
              DOOMS AI
            </h1>
            <p className="text-sm sm:text-base font-medium text-[#34D399]">
              Your AI. Your Imagination. Your World.
            </p>
            <p className="text-sm text-[#C2DBD0] leading-relaxed pt-1">
              A full-stack creative and conversational AI environment engineered with React, TypeScript, Node.js, Three.js, and MediaPipe.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-5 space-y-2">
            <Cpu className="h-5 w-5 text-[#34D399]" />
            <h2 className="font-display text-base font-semibold text-[#ECFDF5]">
              Server-Proxied Gemini Intelligence
            </h2>
            <p className="text-xs leading-relaxed text-[#9EC2B3]">
              All chat streaming and image generation requests pass through Express API routes on the server using the server-side Gemini secret with request validation and rate limiting.
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-5 space-y-2">
            <Database className="h-5 w-5 text-[#34D399]" />
            <h2 className="font-display text-base font-semibold text-[#ECFDF5]">
              Private Local Persistence
            </h2>
            <p className="text-xs leading-relaxed text-[#9EC2B3]">
              Your conversations, preferences, and saved gallery images live locally in your browser&apos;s IndexedDB database so your workspace remains yours across reloads.
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-5 space-y-2">
            <Layers className="h-5 w-5 text-[#34D399]" />
            <h2 className="font-display text-base font-semibold text-[#ECFDF5]">
              2.5D Depth &amp; Gesture Studio
            </h2>
            <p className="text-xs leading-relaxed text-[#9EC2B3]">
              Uses a custom Three.js luminance-derived depth parallax shader to project flat 2D images into a layered 2.5D spatial stage—honestly rendered as depth-displaced parallax rather than claiming a true 3D mesh—paired with MediaPipe hand tracking and touchscreen fallback.
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/18 bg-[#0D2119] p-5 space-y-2">
            <ShieldCheck className="h-5 w-5 text-[#34D399]" />
            <h2 className="font-display text-base font-semibold text-[#ECFDF5]">
              Camera &amp; Security Hygiene
            </h2>
            <p className="text-xs leading-relaxed text-[#9EC2B3]">
              Camera access is requested only after you explicitly click Enable Camera in the 3D Gesture Studio, processed entirely on-device in WebAssembly, and stopped cleanly whenever you leave.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

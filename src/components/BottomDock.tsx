import React from 'react';
import { ChevronDown, ChevronUp, Compass, Layers, Radio } from 'lucide-react';
import { CameraPreset, HologramMode, ProjectionMode } from '../scene/sriYantraScene';

interface BottomDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  projection: ProjectionMode;
  onChangeProjection: (mode: ProjectionMode) => void;
  hologram: HologramMode;
  onChangeHologram: (mode: HologramMode) => void;
  elevation: number;
  onChangeElevation: (val: number) => void;
  onSelectCamera: (preset: CameraPreset) => void;
}

const PROJECTION_OPTIONS: { value: ProjectionMode; label: string }[] = [
  { value: 'planar', label: '2D Planar' },
  { value: 'meru', label: '3D Meru' },
  { value: 'spherical', label: 'Spherical' },
  { value: 'exploded', label: 'Exploded' },
];

const HOLOGRAM_OPTIONS: { value: HologramMode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'cymatic', label: 'Cymatic' },
  { value: 'particles', label: 'Particles' },
  { value: 'full', label: 'Full Field' },
];

const CAMERA_OPTIONS: { value: CameraPreset; label: string }[] = [
  { value: 'iso', label: 'Iso' },
  { value: 'top', label: 'Top' },
  { value: 'side', label: 'Side' },
];

export const BottomDock: React.FC<BottomDockProps> = ({
  collapsed,
  onToggleCollapse,
  projection,
  onChangeProjection,
  hologram,
  onChangeHologram,
  elevation,
  onChangeElevation,
  onSelectCamera,
}) => {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex flex-col items-center px-4">
      <div className="pointer-events-auto flex flex-col items-center">
        <button
          type="button"
          onClick={onToggleCollapse}
          className="mb-1.5 flex items-center gap-1.5 whitespace-nowrap rounded-md border border-white/12 bg-[#0F141E]/95 px-3 py-1 text-[11px] font-medium tracking-wide text-[#CBD5E1] transition-colors hover:border-[#D4A853]/50 hover:text-[#F5E6C4]"
          title="Toggle controls (H)"
        >
          {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{collapsed ? 'Show Controls' : 'Hide Controls'}</span>
        </button>

        {!collapsed && (
          <div className="flex max-w-[96vw] flex-wrap items-center justify-center gap-x-4 gap-y-2.5 rounded-lg border border-white/12 bg-[#0D121B]/95 px-4 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.58)]">
            {/* 3D Form Projection */}
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                <Layers className="h-3.5 w-3.5 text-[#D4A853]" />
                Form
              </span>
              <div className="flex items-center rounded-md border border-white/10 bg-[#080B10] p-0.5">
                {PROJECTION_OPTIONS.map((opt) => {
                  const active = projection === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeProjection(opt.value)}
                      className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#D4A853] text-[#0B0E14]'
                          : 'text-[#CBD5E1] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hidden h-5 w-px bg-white/10 md:block" />

            {/* Holographic Sound Field */}
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                <Radio className="h-3.5 w-3.5 text-[#7FB8E6]" />
                Field
              </span>
              <div className="flex items-center rounded-md border border-white/10 bg-[#080B10] p-0.5">
                {HOLOGRAM_OPTIONS.map((opt) => {
                  const active = hologram === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeHologram(opt.value)}
                      className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#2B4C6B] text-[#F1F5F9]'
                          : 'text-[#CBD5E1] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hidden h-5 w-px bg-white/10 lg:block" />

            {/* Elevation Depth Slider */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Relief
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={elevation}
                onChange={(e) => onChangeElevation(parseFloat(e.target.value))}
                className="studio-slider w-20"
                aria-label="3D elevation relief"
              />
              <span className="font-mono-tabular w-8 text-right text-[11px] text-[#CBD5E1]">
                {Math.round(elevation * 100)}%
              </span>
            </div>

            <div className="hidden h-5 w-px bg-white/10 lg:block" />

            {/* Camera Viewpoints */}
            <div className="flex items-center gap-1.5">
              <Compass className="h-3.5 w-3.5 text-[#94A3B8]" />
              {CAMERA_OPTIONS.map((cam) => (
                <button
                  key={cam.value}
                  type="button"
                  onClick={() => onSelectCamera(cam.value)}
                  className="whitespace-nowrap shrink-0 rounded border border-white/10 bg-[#141A26] px-2 py-1 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#D4A853]/50 hover:text-white"
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

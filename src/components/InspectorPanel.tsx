import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import {
  DERIVATION_STEPS,
  EXACT_UNIT_CIRCLE_S,
  FrequencyMappingMode,
  HarmonicVoiceSpec,
  RESONANT_BINDU_WAVENUMBERS,
  SriYantraSolution,
  SubTriangle,
  computeBinduCoherence,
  computeCoreParityBeatHz,
} from '../math/sriYantraSolver';
import { EmitterSet, FieldStyle, PhaseMode } from '../scene/sriYantraScene';

export type InspectorTab = 'algorithm' | 'resonance' | 'sound' | 'hologram';

interface InspectorPanelProps {
  open: boolean;
  onClose: () => void;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  solution: SriYantraSolution;
  // Algorithm
  constructionStep: number;
  onChangeConstructionStep: (step: number) => void;
  autoDeriving: boolean;
  onToggleAutoDerive: () => void;
  showBlueprint: boolean;
  onToggleBlueprint: () => void;
  // Resonance
  sParam: number;
  onChangeSParam: (val: number) => void;
  perturbation: number;
  onChangePerturbation: (val: number) => void;
  // Sound
  fundamentalHz: number;
  onChangeFundamentalHz: (hz: number) => void;
  mappingMode: FrequencyMappingMode;
  onChangeMappingMode: (mode: FrequencyMappingMode) => void;
  snapToShruti: boolean;
  onToggleSnapToShruti: () => void;
  voices: HarmonicVoiceSpec[];
  mutedIds: Set<string>;
  soloId: string | null;
  onToggleMuteVoice: (id: string) => void;
  onToggleSoloVoice: (id: string) => void;
  onPluckVoice: (voice: HarmonicVoiceSpec) => void;
  onHoverPrimary: (id: string | null) => void;
  sweepActive: 'outward' | 'inward' | null;
  activeSweepSub: SubTriangle | null;
  onStartSweep: (dir: 'outward' | 'inward') => void;
  onStopSweep: () => void;
  getSpectrumBins: (out: Float32Array) => boolean;
  // Hologram
  fieldStyle: FieldStyle;
  onChangeFieldStyle: (style: FieldStyle) => void;
  wavenumber: number;
  onChangeWavenumber: (k: number) => void;
  waveAmplitude: number;
  onChangeWaveAmplitude: (amp: number) => void;
  phaseMode: PhaseMode;
  onChangePhaseMode: (mode: PhaseMode) => void;
  emitterSet: EmitterSet;
  onChangeEmitterSet: (set: EmitterSet) => void;
  onResetParticles: () => void;
}

const TABS: { id: InspectorTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'algorithm', label: 'Algorithm', icon: Compass },
  { id: 'resonance', label: 'Resonance', icon: Activity },
  { id: 'sound', label: 'Sound', icon: Volume2 },
  { id: 'hologram', label: 'Hologram', icon: Radio },
];

const TUNING_PRESETS = [
  { label: '110 · A2', value: 110 },
  { label: '130.8 · C3', value: 130.81 },
  { label: '146.8 · D3', value: 146.83 },
  { label: '220 · A3', value: 220 },
];

/** Compact live FFT spectrum display, active only while Sound tab is visible */
const LiveSpectrum: React.FC<{ getSpectrumBins: (out: Float32Array) => boolean }> = ({
  getSpectrumBins,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bins = new Float32Array(32);
    let rafId = 0;
    let lastDraw = 0;

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (now - lastDraw < 33) return;
      lastDraw = now;

      const active = getSpectrumBins(bins);
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barW = w / bins.length;
      for (let i = 0; i < bins.length; i++) {
        const v = active ? bins[i] : 0.04;
        const barH = Math.max(2, v * (h - 4));
        const t = i / (bins.length - 1);
        ctx.fillStyle = active
          ? `rgba(${Math.round(212 - t * 86)}, ${Math.round(168 + t * 18)}, ${Math.round(83 + t * 145)}, ${0.42 + v * 0.58})`
          : 'rgba(148, 163, 184, 0.18)';
        ctx.fillRect(i * barW + 1, h - barH, Math.max(1, barW - 2), barH);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [getSpectrumBins]);

  return (
    <canvas
      ref={canvasRef}
      width={320}
      height={44}
      className="h-11 w-full rounded border border-white/8 bg-[#080B10]"
    />
  );
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  open,
  onClose,
  activeTab,
  onChangeTab,
  solution,
  constructionStep,
  onChangeConstructionStep,
  autoDeriving,
  onToggleAutoDerive,
  showBlueprint,
  onToggleBlueprint,
  sParam,
  onChangeSParam,
  perturbation,
  onChangePerturbation,
  fundamentalHz,
  onChangeFundamentalHz,
  mappingMode,
  onChangeMappingMode,
  snapToShruti,
  onToggleSnapToShruti,
  voices,
  mutedIds,
  soloId,
  onToggleMuteVoice,
  onToggleSoloVoice,
  onPluckVoice,
  onHoverPrimary,
  sweepActive,
  activeSweepSub,
  onStartSweep,
  onStopSweep,
  getSpectrumBins,
  fieldStyle,
  onChangeFieldStyle,
  wavenumber,
  onChangeWavenumber,
  waveAmplitude,
  onChangeWaveAmplitude,
  phaseMode,
  onChangePhaseMode,
  emitterSet,
  onChangeEmitterSet,
  onResetParticles,
}) => {
  const [showCoordTable, setShowCoordTable] = useState(false);

  if (!open) return null;

  const currentStepInfo = DERIVATION_STEPS[Math.max(0, Math.min(8, constructionStep))];
  const { analysis } = solution;
  const liveBinduCoherence = computeBinduCoherence(solution.marmas, wavenumber);
  const coreBeatHz = computeCoreParityBeatHz(voices);
  const isExactRoot =
    Math.abs(sParam - EXACT_UNIT_CIRCLE_S) < 0.0004 && Math.abs(perturbation) < 0.0001;

  return (
    <aside className="fixed right-4 top-[70px] bottom-24 z-30 flex w-[364px] max-w-[92vw] flex-col overflow-hidden rounded-lg border border-white/12 bg-[#0D121B]/95 text-[#E2E8F0] shadow-[0_20px_48px_rgba(0,0,0,0.68)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <h2 className="font-display text-lg font-semibold tracking-wide text-[#F3E5C2]">
          Inspector
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1.5 text-[#94A3B8] transition-colors hover:bg-white/8 hover:text-white"
          aria-label="Close inspector"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 4-Tab Bar */}
      <div className="grid grid-cols-4 border-b border-white/10 bg-[#090D14]">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTab(t.id)}
              className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'border-[#D4A853] bg-[#131A26] text-[#F5E4BE]'
                  : 'border-transparent text-[#94A3B8] hover:text-[#E2E8F0]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="studio-scroll flex-1 overflow-y-auto px-4 py-3.5">
        {/* ================= TAB 1: ALGORITHM ================= */}
        {activeTab === 'algorithm' && (
          <div className="space-y-3.5">
            {/* Transport & Tactile 9-Tick Step Scrubber */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeConstructionStep(Math.max(0, constructionStep - 1))}
                    disabled={constructionStep <= 0}
                    className="rounded border border-white/12 bg-[#141B27] p-1.5 text-[#CBD5E1] transition-colors hover:border-[#D4A853]/50 disabled:opacity-35"
                    aria-label="Previous derivation step"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onToggleAutoDerive}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                      autoDeriving
                        ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0E14]'
                        : 'border-white/12 bg-[#141B27] text-[#F1F5F9] hover:border-[#D4A853]/50'
                    }`}
                  >
                    {autoDeriving ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{autoDeriving ? 'Pause' : 'Auto-Derive'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeConstructionStep(Math.min(8, constructionStep + 1))}
                    disabled={constructionStep >= 8}
                    className="rounded border border-white/12 bg-[#141B27] p-1.5 text-[#CBD5E1] transition-colors hover:border-[#D4A853]/50 disabled:opacity-35"
                    aria-label="Next derivation step"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <span className="font-mono-tabular text-xs text-[#D4A853]">
                  0{constructionStep} / 08
                </span>
              </div>

              {/* 9-Segment Scrubber */}
              <div className="grid grid-cols-9 gap-1">
                {DERIVATION_STEPS.map((st) => {
                  const selected = st.step === constructionStep;
                  const reached = st.step <= constructionStep;
                  return (
                    <button
                      key={st.step}
                      type="button"
                      onClick={() => onChangeConstructionStep(st.step)}
                      title={st.title}
                      className={`h-2 rounded-sm transition-colors ${
                        selected
                          ? 'bg-[#E8BF6A]'
                          : reached
                            ? 'bg-[#D4A853]/45 hover:bg-[#D4A853]/70'
                            : 'bg-white/10 hover:bg-white/20'
                      }`}
                      aria-label={st.title}
                    />
                  );
                })}
              </div>
            </div>

            {/* Active Derivation Card */}
            <div className="space-y-2.5 rounded-md border border-white/10 bg-[#0A0E16] p-3.5">
              <div className="text-sm font-semibold text-[#F5E4BE]">{currentStepInfo.title}</div>
              <div className="font-mono-tabular overflow-x-auto rounded border border-white/8 bg-[#121824] px-2.5 py-2 text-[11px] text-[#E6C57B]">
                {currentStepInfo.equation}
              </div>
              <p className="text-xs leading-relaxed text-[#CBD5E1]">{currentStepInfo.summary}</p>
              <div className="border-t border-white/8 pt-2 text-[11px] leading-relaxed text-[#94A3B8]">
                <span className="font-medium text-[#7FB8E6]">Note: </span>
                {currentStepInfo.insight}
              </div>
            </div>

            {/* Sulba Sutra Blueprint Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-md border border-white/10 bg-[#0A0E16] p-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#F5E4BE]">Sulba Sutra Blueprint</div>
                <div className="mt-0.5 text-[11px] text-[#94A3B8]">
                  Compass arcs, baselines &amp; equal-area square (√π/2)
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleBlueprint}
                className={`whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  showBlueprint
                    ? 'border-[#7FB8E6] bg-[#213B54] text-white'
                    : 'border-white/12 bg-[#141B27] text-[#CBD5E1] hover:border-white/25'
                }`}
              >
                {showBlueprint ? 'On' : 'Off'}
              </button>
            </div>

            {/* Collapsible Vertex Table */}
            <div className="overflow-hidden rounded-md border border-white/10 bg-[#0A0E16]">
              <button
                type="button"
                onClick={() => setShowCoordTable((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-[11px] font-medium text-[#CBD5E1] hover:bg-white/5"
              >
                <span>Solved 9-Triangle Coordinates (R = 1)</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#94A3B8] transition-transform ${
                    showCoordTable ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {showCoordTable && (
                <table className="w-full border-t border-white/8 text-left text-[11px]">
                  <thead className="border-b border-white/10 bg-[#111723] text-[10px] uppercase text-[#94A3B8]">
                    <tr>
                      <th className="px-2 py-1.5">ID</th>
                      <th className="px-2 py-1.5">Apex</th>
                      <th className="px-2 py-1.5">Base</th>
                      <th className="px-2 py-1.5">Half-w</th>
                      <th className="px-2 py-1.5 text-right">Angle</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-tabular divide-y divide-white/6">
                    {solution.triangles.map((tri) => (
                      <tr
                        key={tri.id}
                        onMouseEnter={() => onHoverPrimary(tri.id)}
                        onMouseLeave={() => onHoverPrimary(null)}
                        className={`transition-colors hover:bg-white/5 ${
                          tri.step <= constructionStep ? 'text-[#E2E8F0]' : 'text-[#475569]'
                        }`}
                      >
                        <td className="px-2 py-1 font-medium">
                          <span
                            className={
                              tri.polarity === 'shiva' ? 'text-[#CBD5E1]' : 'text-[#D4A853]'
                            }
                          >
                            {tri.id}
                          </span>
                        </td>
                        <td className="px-2 py-1">{tri.a >= 0 ? `+${tri.a.toFixed(3)}` : tri.a.toFixed(3)}</td>
                        <td className="px-2 py-1">{tri.b >= 0 ? `+${tri.b.toFixed(3)}` : tri.b.toFixed(3)}</td>
                        <td className="px-2 py-1">{tri.w.toFixed(3)}</td>
                        <td className="px-2 py-1 text-right">{tri.baseAngleDeg.toFixed(1)}°</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 2: RESONANCE ================= */}
        {activeTab === 'resonance' && (
          <div className="space-y-3.5">
            {/* Parametric Stability Lab */}
            <div className="space-y-3 rounded-md border border-white/10 bg-[#0A0E16] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F5E4BE]">
                  Concurrency Stability Lab
                </span>
                {!isExactRoot && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeSParam(EXACT_UNIT_CIRCLE_S);
                      onChangePerturbation(0);
                    }}
                    className="flex items-center gap-1 rounded border border-[#D4A853]/45 bg-[#1C212C] px-2 py-0.5 text-[11px] text-[#F5E4BE] hover:bg-[#D4A853] hover:text-[#0B0E14]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Lock Exact</span>
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">Equatorial Root s</span>
                  <span className="font-mono-tabular text-[#D4A853]">
                    {sParam.toFixed(5)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.095}
                  max={0.205}
                  step={0.0005}
                  value={sParam}
                  onChange={(e) => onChangeSParam(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
                <p className="text-[11px] text-[#94A3B8]">
                  Unique unit-circle root s* = 0.12817 locks all 14 outer tips onto R = 1.
                </p>
              </div>

              <div className="space-y-1 border-t border-white/8 pt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">Concurrency Fracture ε</span>
                  <span className="font-mono-tabular text-[#E2E8F0]">
                    {perturbation.toFixed(3)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.035}
                  step={0.001}
                  value={perturbation}
                  onChange={(e) => onChangePerturbation(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
                <p className="text-[11px] text-[#94A3B8]">
                  Small drawing error fractures triple nodes into stray pentagon gaps.
                </p>
              </div>
            </div>

            {/* Compact Zero-Duplication Topology Readout */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded border border-white/8 bg-[#0A0E16] p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  Chambers / Gaps
                </div>
                <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-[#F5E4BE]">
                  {analysis.totalSubTriangles} tris ·{' '}
                  <span
                    className={
                      analysis.accidentalGapPolygons === 0 ? 'text-[#7DD3FC]' : 'text-[#F59E0B]'
                    }
                  >
                    {analysis.accidentalGapPolygons} gaps
                  </span>
                </div>
              </div>

              <div className="rounded border border-white/8 bg-[#0A0E16] p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  Triple-Node Error
                </div>
                <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-[#E2E8F0]">
                  {analysis.maxConcurrencyError < 1e-10
                    ? '< 10⁻¹⁴'
                    : analysis.maxConcurrencyError.toFixed(4)}
                </div>
              </div>

              <div className="rounded border border-white/8 bg-[#0A0E16] p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  Crown Base b(D1)
                </div>
                <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-[#E2E8F0]">
                  {analysis.solvedBD1.toFixed(4)}{' '}
                  <span className="text-[10px] font-normal text-[#7FB8E6]">
                    Δ{analysis.crownSin30DeltaPct.toFixed(2)}% sin 30°
                  </span>
                </div>
              </div>

              <div className="rounded border border-white/8 bg-[#0A0E16] p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#94A3B8]">
                  Bindu Focus Gain
                </div>
                <div className="font-mono-tabular mt-0.5 text-sm font-semibold text-[#7FB8E6]">
                  {liveBinduCoherence.toFixed(2)}× RMS
                </div>
              </div>
            </div>

            {/* Verified Invariant Summary */}
            <div className="space-y-2 rounded-md border border-white/10 bg-[#0A0E16] p-3 text-[11px]">
              <div className="flex items-center justify-between border-b border-white/6 pb-1.5">
                <span className="text-[#94A3B8]">4-vs-5 Core Parity (D4 / U4)</span>
                <span className="font-mono-tabular text-[#D4A853]">
                  {analysis.coreParityAreaDeltaPct.toFixed(2)}% area · {coreBeatHz.toFixed(1)} Hz beat
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-white/6 pb-1.5">
                <span className="text-[#94A3B8]">Outer / Inner Area Scale</span>
                <span className="font-mono-tabular text-[#E2E8F0]">
                  {analysis.outerToInnerAreaScale.toFixed(1)}× (2-octave jump)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#94A3B8]">Circle Rim Error · Quads</span>
                <span className="font-mono-tabular text-[#E2E8F0]">
                  {analysis.outerTipsOnCircleMaxErr < 1e-6
                    ? '< 10⁻⁶'
                    : analysis.outerTipsOnCircleMaxErr.toFixed(4)}{' '}
                  · {analysis.totalQuads} quads
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 3: SOUND ================= */}
        {activeTab === 'sound' && (
          <div className="space-y-3.5">
            {/* Live Harmonic Spectrum */}
            <LiveSpectrum getSpectrumBins={getSpectrumBins} />

            {/* Acoustic Law, Shruti Snap & Fundamental */}
            <div className="space-y-3 rounded-md border border-white/10 bg-[#0A0E16] p-3">
              <div className="grid grid-cols-3 gap-1 rounded border border-white/10 bg-[#080B10] p-0.5">
                {(
                  [
                    { id: 'area', label: 'Area 1/√A' },
                    { id: 'perimeter', label: 'Perim 1/P' },
                    { id: 'radial', label: 'Radial 1/r' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeMappingMode(m.id)}
                    className={`rounded py-1 text-[11px] font-medium transition-colors ${
                      mappingMode === m.id
                        ? 'bg-[#253146] text-[#F5E4BE]'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 rounded border border-white/8 bg-[#111723] px-2.5 py-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#E2E8F0]">
                    22-Shruti Just Intonation
                  </div>
                  <div className="font-mono-tabular text-[10px] text-[#94A3B8]">
                    D4–U4 beat:{' '}
                    <span className="text-[#D4A853]">
                      {coreBeatHz < 0.05 ? 'Locked (0.0 Hz)' : `${coreBeatHz.toFixed(1)} Hz`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleSnapToShruti}
                  className={`whitespace-nowrap shrink-0 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    snapToShruti
                      ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0E14]'
                      : 'border-white/12 bg-[#161E2D] text-[#CBD5E1] hover:border-[#D4A853]/50'
                  }`}
                >
                  {snapToShruti ? 'Shruti Snap' : 'Raw Geometry'}
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">Base Pitch (Sa · U3/D3)</span>
                  <span className="font-mono-tabular text-[#D4A853]">
                    {fundamentalHz.toFixed(1)} Hz
                  </span>
                </div>
                <input
                  type="range"
                  min={64}
                  max={320}
                  step={0.5}
                  value={fundamentalHz}
                  onChange={(e) => onChangeFundamentalHz(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
                <div className="flex items-center gap-1">
                  {TUNING_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => onChangeFundamentalHz(p.value)}
                      className={`font-mono-tabular flex-1 rounded border py-1 text-[10px] transition-colors ${
                        Math.abs(fundamentalHz - p.value) < 0.6
                          ? 'border-[#D4A853]/70 bg-[#1D2432] text-[#F5E4BE]'
                          : 'border-white/10 bg-[#101622] text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 43-Chamber Acoustic Sweep */}
            <div className="space-y-2 rounded-md border border-white/10 bg-[#0A0E16] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  43-Chamber Sweep
                </span>
                {sweepActive && (
                  <button
                    type="button"
                    onClick={onStopSweep}
                    className="rounded border border-white/15 bg-[#1B2230] px-2 py-0.5 text-[10px] text-[#E2E8F0] hover:border-[#D4A853]"
                  >
                    Stop
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onStartSweep('outward')}
                  className={`rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    sweepActive === 'outward'
                      ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0E14]'
                      : 'border-white/12 bg-[#141B27] text-[#CBD5E1] hover:border-[#D4A853]/50'
                  }`}
                >
                  Center → Out
                </button>
                <button
                  type="button"
                  onClick={() => onStartSweep('inward')}
                  className={`rounded border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    sweepActive === 'inward'
                      ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0E14]'
                      : 'border-white/12 bg-[#141B27] text-[#CBD5E1] hover:border-[#D4A853]/50'
                  }`}
                >
                  Out → Center
                </button>
              </div>
              {activeSweepSub && (
                <div className="font-mono-tabular truncate rounded border border-[#D4A853]/30 bg-[#141A26] px-2 py-1 text-[10px] text-[#F5E4BE]">
                  #{activeSweepSub.index + 1} · {activeSweepSub.ringName}
                </div>
              )}
            </div>

            {/* Streamlined 9-Voice Polyphonic Mixer */}
            <div className="divide-y divide-white/8 overflow-hidden rounded-md border border-white/10 bg-[#0A0E16]">
              {voices.map((v) => {
                const isMuted = mutedIds.has(v.id);
                const isSolo = soloId === v.id;
                return (
                  <div
                    key={v.id}
                    onMouseEnter={() => onHoverPrimary(v.id)}
                    onMouseLeave={() => onHoverPrimary(null)}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 transition-colors hover:bg-white/5"
                  >
                    <button
                      type="button"
                      onClick={() => onPluckVoice(v)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                      title={`Click to pluck ${v.label}`}
                    >
                      <span
                        className={`font-mono-tabular w-7 text-xs font-semibold ${
                          v.polarity === 'shiva' ? 'text-[#CBD5E1]' : 'text-[#D4A853]'
                        }`}
                      >
                        {v.id}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[#E2E8F0]">
                        {v.frequencyHz.toFixed(1)} Hz
                      </span>
                      <span className="font-mono-tabular flex-1 text-right text-[10px] text-[#94A3B8]">
                        {v.nearestJustName} ({v.nearestJustRatio})
                        {Math.abs(v.centsError) >= 1
                          ? ` ${v.centsError > 0 ? '+' : ''}${v.centsError.toFixed(0)}¢`
                          : ''}
                      </span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleMuteVoice(v.id)}
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                          isMuted
                            ? 'border-[#F59E0B]/70 bg-[#F59E0B]/20 text-[#FCD34D]'
                            : 'border-white/12 bg-[#121823] text-[#94A3B8] hover:text-white'
                        }`}
                        title="Mute voice"
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSoloVoice(v.id)}
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                          isSolo
                            ? 'border-[#7FB8E6] bg-[#244360] text-white'
                            : 'border-white/12 bg-[#121823] text-[#94A3B8] hover:text-white'
                        }`}
                        title="Solo voice"
                      >
                        S
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= TAB 4: HOLOGRAM ================= */}
        {activeTab === 'hologram' && (
          <div className="space-y-3.5">
            <div className="space-y-3.5 rounded-md border border-white/10 bg-[#0A0E16] p-3.5">
              {/* Wave Physics Model */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-[#94A3B8]">
                  Wave Physics Model
                </span>
                <div className="grid grid-cols-2 gap-1 rounded border border-white/10 bg-[#080B10] p-0.5">
                  {(
                    [
                      { id: 'array' as FieldStyle, label: 'Marma Phased Array' },
                      { id: 'bowl' as FieldStyle, label: 'Singing-Bowl Faraday' },
                    ]
                  ).map((fs) => (
                    <button
                      key={fs.id}
                      type="button"
                      onClick={() => onChangeFieldStyle(fs.id)}
                      className={`rounded py-1 text-[11px] font-medium transition-colors ${
                        fieldStyle === fs.id
                          ? 'bg-[#253146] text-[#F5E4BE]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {fs.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Wavenumber k + One-Click Bindu Resonance Locks */}
              <div className="space-y-1.5 border-t border-white/8 pt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">Acoustic Wavenumber k</span>
                  <span className="font-mono-tabular text-[#7FB8E6]">
                    {wavenumber.toFixed(2)} rad/u
                  </span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={40}
                  step={0.25}
                  value={wavenumber}
                  onChange={(e) => onChangeWavenumber(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                  <span className="font-mono-tabular text-[10px] text-[#94A3B8]">
                    Bindu Focus: <span className="text-[#F5E4BE]">{liveBinduCoherence.toFixed(2)}×</span>
                  </span>
                  <div className="flex items-center gap-1">
                    {RESONANT_BINDU_WAVENUMBERS.map((rk) => (
                      <button
                        key={rk}
                        type="button"
                        onClick={() => onChangeWavenumber(rk)}
                        className={`font-mono-tabular rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                          Math.abs(wavenumber - rk) < 0.3
                            ? 'border-[#D4A853] bg-[#D4A853]/20 text-[#F5E4BE]'
                            : 'border-white/12 bg-[#121823] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        Lock k={rk}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Wave Amplitude */}
              <div className="space-y-1 border-t border-white/8 pt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#CBD5E1]">Wave Displacement</span>
                  <span className="font-mono-tabular text-[#D4A853]">
                    {Math.round((waveAmplitude / 0.55) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.04}
                  max={0.55}
                  step={0.01}
                  value={waveAmplitude}
                  onChange={(e) => onChangeWaveAmplitude(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
              </div>

              {/* Phase / Azimuthal Mode */}
              <div className="space-y-1.5 border-t border-white/8 pt-3">
                <span className="text-[10px] font-medium uppercase tracking-wider text-[#94A3B8]">
                  {fieldStyle === 'bowl' ? 'Faraday Azimuthal Mode' : 'Interference Phase Law'}
                </span>
                <div className="grid grid-cols-3 gap-1 rounded border border-white/10 bg-[#080B10] p-0.5">
                  {(
                    fieldStyle === 'bowl'
                      ? [
                          { id: 0 as PhaseMode, label: '8-Fold Star' },
                          { id: 1 as PhaseMode, label: '9-Fold Star' },
                          { id: 2 as PhaseMode, label: 'Rotating' },
                        ]
                      : [
                          { id: 0 as PhaseMode, label: 'Coherent' },
                          { id: 1 as PhaseMode, label: 'Anti-Phase' },
                          { id: 2 as PhaseMode, label: 'Vortex' },
                        ]
                  ).map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => onChangePhaseMode(pm.id)}
                      className={`rounded py-1 text-[11px] font-medium transition-colors ${
                        phaseMode === pm.id
                          ? 'bg-[#253146] text-[#F5E4BE]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Emitter Array (only in Marma Phased Array mode) */}
              {fieldStyle === 'array' && (
                <div className="space-y-1.5 border-t border-white/8 pt-3">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-[#94A3B8]">
                    Acoustic Source Array
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded border border-white/10 bg-[#080B10] p-0.5">
                    {(
                      [
                        { id: 'marmas' as EmitterSet, label: 'Marma Nodes' },
                        { id: 'apexes' as EmitterSet, label: '9 Apexes' },
                        { id: 'subcentroids' as EmitterSet, label: 'Chambers' },
                      ]
                    ).map((em) => (
                      <button
                        key={em.id}
                        type="button"
                        onClick={() => onChangeEmitterSet(em.id)}
                        className={`rounded py-1 text-[11px] font-medium transition-colors ${
                          emitterSet === em.id
                            ? 'bg-[#253146] text-[#F5E4BE]'
                            : 'text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {em.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={onResetParticles}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-white/12 bg-[#141B27] py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#D4A853]/50 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Re-Scatter Cymatic Particles</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

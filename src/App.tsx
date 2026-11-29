/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import {
  EXACT_UNIT_CIRCLE_S,
  FrequencyMappingMode,
  HarmonicVoiceSpec,
  SubTriangle,
  deriveHarmonicVoices,
  deriveSubTriangleFrequency,
  solveSriYantra,
} from './math/sriYantraSolver';
import { SriYantraAudioEngine } from './audio/sriYantraAudio';
import {
  CameraPreset,
  EmitterSet,
  FieldStyle,
  HologramMode,
  HoverPickInfo,
  PhaseMode,
  ProjectionMode,
  SriYantraSceneController,
} from './scene/sriYantraScene';
import { BottomDock } from './components/BottomDock';
import { InspectorPanel, InspectorTab } from './components/InspectorPanel';

export default function App() {
  // Mathematical solver state
  const [sParam, setSParam] = useState<number>(EXACT_UNIT_CIRCLE_S);
  const [perturbation, setPerturbation] = useState<number>(0);

  // 3D monument & construction state
  const [projection, setProjection] = useState<ProjectionMode>('meru');
  const [elevation, setElevation] = useState<number>(0.78);
  const [constructionStep, setConstructionStep] = useState<number>(8);
  const [autoDeriving, setAutoDeriving] = useState<boolean>(false);
  const [showBlueprint, setShowBlueprint] = useState<boolean>(false);

  // Holographic acoustic field state (default locked to verified Bindu focus peak k = 19.0)
  const [hologram, setHologram] = useState<HologramMode>('full');
  const [fieldStyle, setFieldStyle] = useState<FieldStyle>('array');
  const [wavenumber, setWavenumber] = useState<number>(19.0);
  const [waveAmplitude, setWaveAmplitude] = useState<number>(0.24);
  const [phaseMode, setPhaseMode] = useState<PhaseMode>(0);
  const [emitterSet, setEmitterSet] = useState<EmitterSet>('marmas');

  // Audio synthesis state (default acoustic concert C3 = 130.81 Hz)
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [fundamentalHz, setFundamentalHz] = useState<number>(130.81);
  const [mappingMode, setMappingMode] = useState<FrequencyMappingMode>('area');
  const [snapToShruti, setSnapToShruti] = useState<boolean>(false);
  const [mutedIds, setMutedIds] = useState<Set<string>>(() => new Set());
  const [soloId, setSoloId] = useState<string | null>(null);
  const [sweepActive, setSweepActive] = useState<'outward' | 'inward' | null>(null);
  const [activeSweepSub, setActiveSweepSub] = useState<SubTriangle | null>(null);

  // UI chrome state
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('algorithm');
  const [hoverInfo, setHoverInfo] = useState<HoverPickInfo | null>(null);
  const [hoveredPrimaryId, setHoveredPrimaryId] = useState<string | null>(null);

  // Exact parametric solution & derived harmonic voices
  const solution = useMemo(
    () => solveSriYantra(sParam, perturbation),
    [sParam, perturbation]
  );

  const voices = useMemo(
    () => deriveHarmonicVoices(solution.triangles, fundamentalHz, mappingMode, snapToShruti),
    [solution.triangles, fundamentalHz, mappingMode, snapToShruti]
  );

  const maxSubArea = useMemo(
    () => Math.max(...solution.subTriangles.map((s) => s.area), 1e-4),
    [solution.subTriangles]
  );

  // Persistent engine & scene refs (never recreated by React re-renders)
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<SriYantraSceneController | null>(null);
  const audioRef = useRef<SriYantraAudioEngine | null>(null);

  // Mutable callback refs for pointer interactions from Three.js
  const latestClickSubRef = useRef<(sub: SubTriangle) => void>(() => {});
  latestClickSubRef.current = (sub: SubTriangle) => {
    const engine = audioRef.current;
    if (!engine) return;
    const freq = deriveSubTriangleFrequency(sub, maxSubArea, fundamentalHz);
    engine.pluckFrequency(freq, sub.centroid[0] * 0.75, 1.35, 0.18);
  };

  // Mount Three.js scene and audio engine exactly once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const audio = new SriYantraAudioEngine();
    audioRef.current = audio;

    const controller = new SriYantraSceneController({
      container: mount,
      initialSolution: solution,
      initialConfig: {
        projection,
        hologram,
        fieldStyle,
        showBlueprint,
        elevation,
        constructionStep,
        wavenumber,
        waveAmplitude,
        phaseMode,
        emitterSet,
        mutedIds,
        soloId,
        highlightedSubIndex: null,
        highlightedPrimaryId: null,
      },
      getAudioTelemetry: () => audio.getTelemetry(),
      onHoverSub: (info) => setHoverInfo(info),
      onClickSub: (sub) => latestClickSubRef.current(sub),
    });
    sceneRef.current = controller;

    return () => {
      controller.dispose();
      sceneRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
    // Intentionally run once on mount; live updates flow through dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push geometry updates when solver parameters change
  useEffect(() => {
    sceneRef.current?.setSolution(solution);
    audioRef.current?.updateParameters(solution, fundamentalHz, mappingMode, snapToShruti);
  }, [solution, fundamentalHz, mappingMode, snapToShruti]);

  // Push visual & holographic config updates to Three.js controller
  useEffect(() => {
    sceneRef.current?.updateConfig({
      projection,
      hologram,
      fieldStyle,
      showBlueprint,
      elevation,
      constructionStep,
      wavenumber,
      waveAmplitude,
      phaseMode,
      emitterSet,
      mutedIds,
      soloId,
      highlightedSubIndex: activeSweepSub ? activeSweepSub.index : null,
      highlightedPrimaryId: hoveredPrimaryId,
    });
  }, [
    projection,
    hologram,
    fieldStyle,
    showBlueprint,
    elevation,
    constructionStep,
    wavenumber,
    waveAmplitude,
    phaseMode,
    emitterSet,
    mutedIds,
    soloId,
    activeSweepSub,
    hoveredPrimaryId,
  ]);

  // Sync mute/solo state with audio engine
  useEffect(() => {
    audioRef.current?.setMutedIds(mutedIds, soloId);
  }, [mutedIds, soloId]);

  // Auto-derive construction step timer
  useEffect(() => {
    if (!autoDeriving) return;
    const timer = window.setInterval(() => {
      setConstructionStep((prev) => {
        if (prev >= 8) {
          setAutoDeriving(false);
          return 8;
        }
        return prev + 1;
      });
    }, 1350);
    return () => window.clearInterval(timer);
  }, [autoDeriving]);

  const handleTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.getIsPlaying()) {
      audio.stop();
      setIsPlaying(false);
      setSweepActive(null);
      setActiveSweepSub(null);
    } else {
      audio.start(solution, fundamentalHz, mappingMode, snapToShruti);
      setIsPlaying(true);
    }
  }, [solution, fundamentalHz, mappingMode, snapToShruti]);

  const handleToggleAutoDerive = useCallback(() => {
    setAutoDeriving((prev) => {
      if (!prev && constructionStep >= 8) {
        setConstructionStep(0);
      }
      return !prev;
    });
  }, [constructionStep]);

  const handleToggleMuteVoice = useCallback((id: string) => {
    setMutedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleSoloVoice = useCallback((id: string) => {
    setSoloId((prev) => (prev === id ? null : id));
  }, []);

  const handlePluckVoice = useCallback((voice: HarmonicVoiceSpec) => {
    audioRef.current?.pluckFrequency(voice.frequencyHz, voice.pan, 1.5, 0.18);
  }, []);

  const handleStartSweep = useCallback(
    (dir: 'outward' | 'inward') => {
      const audio = audioRef.current;
      if (!audio) return;
      setSweepActive(dir);
      audio.startSubTriangleSweep(solution, fundamentalHz, dir, (sub) => {
        setActiveSweepSub(sub);
        if (!sub) {
          setSweepActive(null);
        }
      });
    },
    [solution, fundamentalHz]
  );

  const handleStopSweep = useCallback(() => {
    audioRef.current?.stopSweep();
    setSweepActive(null);
    setActiveSweepSub(null);
  }, []);

  const handleSelectCamera = useCallback((preset: CameraPreset) => {
    sceneRef.current?.setCameraPreset(preset);
  }, []);

  const handleResetParticles = useCallback(() => {
    sceneRef.current?.resetParticles();
  }, []);

  const getSpectrumBins = useCallback((out: Float32Array) => {
    return audioRef.current ? audioRef.current.getSpectrumBins(out) : false;
  }, []);

  // Keyboard shortcuts: H = hide/show controls, I = toggle inspector, Space = toggle sound
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      } else if (e.key === 'i' || e.key === 'I') {
        setInspectorOpen((o) => !o);
      } else if (e.code === 'Space' && tag !== 'BUTTON') {
        e.preventDefault();
        handleTogglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const activeChamber = hoverInfo?.subTriangle ?? activeSweepSub;
  const activeChamberFreq = activeChamber
    ? deriveSubTriangleFrequency(activeChamber, maxSubArea, fundamentalHz)
    : null;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0B0E14] text-[#F1F5F9]">
      {/* Isolated Full-Bleed WebGL Viewport */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      {/* Minimal Top Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between px-5 py-4">
        <div className="pointer-events-auto">
          <h1 className="font-display text-2xl font-semibold tracking-wide text-[#F5E4BE] sm:text-[26px]">
            Sri Yantra
          </h1>
          <p className="mt-0.5 text-xs tracking-wide text-[#94A3B8]">
            9 Triangles · {solution.analysis.totalSubTriangles} Chambers · Exact Concurrency &amp; Acoustic Field
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-md border px-3.5 py-2 text-xs font-medium transition-colors ${
              isPlaying
                ? 'border-[#D4A853]/70 bg-[#1B2230]/95 text-[#F5E4BE] hover:border-[#D4A853]'
                : 'border-[#D4A853] bg-[#D4A853] text-[#0B0E14] hover:bg-[#E0B764]'
            }`}
          >
            {isPlaying ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            <span>{isPlaying ? 'Mute Sound' : 'Play Sound'}</span>
          </button>

          <button
            type="button"
            onClick={() => setInspectorOpen((o) => !o)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-md border px-3.5 py-2 text-xs font-medium transition-colors ${
              inspectorOpen
                ? 'border-[#D4A853]/70 bg-[#1B2230]/95 text-[#F5E4BE]'
                : 'border-white/15 bg-[#0F141E]/95 text-[#CBD5E1] hover:border-[#D4A853]/50 hover:text-white'
            }`}
            title="Toggle inspector (I)"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Inspector</span>
          </button>
        </div>
      </header>

      {/* Subtle Bottom-Left Active Chamber Acoustic Readout */}
      {activeChamber && activeChamberFreq !== null && (
        <div className="pointer-events-none fixed bottom-24 left-5 z-20 max-w-[270px] rounded-md border border-white/12 bg-[#0D121B]/95 px-3 py-2 shadow-lg">
          <div className="flex items-center justify-between gap-3 text-xs font-medium text-[#F5E4BE]">
            <span>Chamber #{activeChamber.index + 1}</span>
            <span className="font-mono-tabular text-[#7FB8E6]">
              {activeChamberFreq.toFixed(1)} Hz
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#94A3B8]">{activeChamber.ringName}</div>
          <div className="font-mono-tabular mt-1 flex items-center justify-between text-[10px] text-[#CBD5E1]">
            <span>Area {activeChamber.area.toFixed(4)} u²</span>
            <span>Click to pluck</span>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <BottomDock
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        projection={projection}
        onChangeProjection={setProjection}
        hologram={hologram}
        onChangeHologram={setHologram}
        elevation={elevation}
        onChangeElevation={setElevation}
        onSelectCamera={handleSelectCamera}
      />

      {/* Toggleable Right-Side Inspector Drawer */}
      <InspectorPanel
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        activeTab={inspectorTab}
        onChangeTab={setInspectorTab}
        solution={solution}
        constructionStep={constructionStep}
        onChangeConstructionStep={setConstructionStep}
        autoDeriving={autoDeriving}
        onToggleAutoDerive={handleToggleAutoDerive}
        showBlueprint={showBlueprint}
        onToggleBlueprint={() => setShowBlueprint((b) => !b)}
        sParam={sParam}
        onChangeSParam={setSParam}
        perturbation={perturbation}
        onChangePerturbation={setPerturbation}
        fundamentalHz={fundamentalHz}
        onChangeFundamentalHz={setFundamentalHz}
        mappingMode={mappingMode}
        onChangeMappingMode={setMappingMode}
        snapToShruti={snapToShruti}
        onToggleSnapToShruti={() => setSnapToShruti((s) => !s)}
        voices={voices}
        mutedIds={mutedIds}
        soloId={soloId}
        onToggleMuteVoice={handleToggleMuteVoice}
        onToggleSoloVoice={handleToggleSoloVoice}
        onPluckVoice={handlePluckVoice}
        onHoverPrimary={setHoveredPrimaryId}
        sweepActive={sweepActive}
        activeSweepSub={activeSweepSub}
        onStartSweep={handleStartSweep}
        onStopSweep={handleStopSweep}
        getSpectrumBins={getSpectrumBins}
        fieldStyle={fieldStyle}
        onChangeFieldStyle={setFieldStyle}
        wavenumber={wavenumber}
        onChangeWavenumber={setWavenumber}
        waveAmplitude={waveAmplitude}
        onChangeWaveAmplitude={setWaveAmplitude}
        phaseMode={phaseMode}
        onChangePhaseMode={setPhaseMode}
        emitterSet={emitterSet}
        onChangeEmitterSet={setEmitterSet}
        onResetParticles={handleResetParticles}
      />
    </div>
  );
}

/**
 * Custom GLSL Shaders for the Sri Yantra Holographic Sound Field
 *
 * 1. Cymatic / Chladni Acoustic Interference Plane:
 *    Evaluates exact multi-source coherent wave superposition from up to 24 geometric
 *    emitters (Marma Sthanas / triangle apexes), displacing vertices along Y and shading
 *    constructive antinodes (luminous gold) vs destructive nodal Chladni contours (deep slate).
 *
 * 2. Volumetric Holographic Standing-Wave Iso-Shells:
 *    3D Fresnel + standing-wave harmonic shells hovering above the Maha Meru pyramid,
 *    modulated in real time by acoustic wavenumber, phase mode, and Web Audio FFT energy.
 */

export const MAX_EMITTERS = 24;

export const CYMATIC_VERTEX_SHADER = /* glsl */ `
  #define MAX_EMITTERS 24

  uniform float uTime;
  uniform float uWavenumber;
  uniform float uAmplitude;
  uniform float uAudioBoost;
  uniform int uPhaseMode;
  uniform int uFieldStyle;
  uniform int uEmitterCount;
  uniform vec3 uEmitters[MAX_EMITTERS];

  varying vec2 vPlanePos;
  varying float vWave;
  varying float vEnvelope;
  varying float vRadial;

  float evalFaradayBowl(vec2 p) {
    float r = length(p);
    float theta = atan(p.y, p.x);
    float kr = uWavenumber * 0.62 * r;
    // Smooth Bessel-like radial standing wave inside circular resonant bowl (no r=0 singularity)
    float radDecay = 1.0 / sqrt(1.0 + 0.55 * kr);
    float j0 = cos(kr - 0.785398) * radDecay;
    float azOrder = (uPhaseMode == 1) ? 9.0 : 8.0;
    float spin = (uPhaseMode == 2) ? uTime * 0.9 : 0.0;
    float radialCore = smoothstep(0.0, 0.75, r);
    float jM = cos(kr - azOrder * 1.570796 - 0.785398) * radDecay * radialCore;
    float angular = cos(azOrder * theta - spin);
    // Superpose axisymmetric bowl fundamental with polygonal Faraday standing star
    float mode = (0.48 * j0 + 0.78 * jM * angular) * cos(uTime * 2.4);
    return mode * 1.35;
  }

  float evalStandingWave(vec2 p) {
    if (uFieldStyle == 1) {
      return evalFaradayBowl(p);
    }
    float sum = 0.0;
    float count = max(1.0, float(uEmitterCount));
    for (int i = 0; i < MAX_EMITTERS; i++) {
      if (i >= uEmitterCount) break;
      vec3 em = uEmitters[i];
      float d = length(p - em.xy);
      float atten = 1.0 / (1.0 + 0.95 * d);
      float phase = 0.0;
      if (uPhaseMode == 1) {
        // Shiva / Shakti anti-phase (em.z carries +1 or -1 polarity)
        phase = em.z * 1.5707963;
      } else if (uPhaseMode == 2) {
        // Radial vortex topological charge
        phase = atan(em.y, em.x) * 3.0;
      }
      sum += cos(uWavenumber * d - uTime * 2.6 + phase) * atten;
    }
    return sum / sqrt(count);
  }

  void main() {
    vec3 pos = position;
    // PlaneGeometry lies in XY before rotation; we map directly in local XY
    vec2 p = pos.xy;
    float r = length(p);
    float fade = smoothstep(5.4, 1.3, r);
    float w = evalStandingWave(p);
    float disp = w * uAmplitude * (1.0 + uAudioBoost * 1.65) * fade;
    pos.z += disp;

    vPlanePos = p;
    vWave = w;
    vEnvelope = abs(w);
    vRadial = r;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const CYMATIC_FRAGMENT_SHADER = /* glsl */ `
  #define MAX_EMITTERS 24

  uniform float uTime;
  uniform float uWavenumber;
  uniform float uOpacity;
  uniform float uAudioBoost;
  uniform int uPhaseMode;
  uniform int uFieldStyle;
  uniform int uEmitterCount;
  uniform vec3 uEmitters[MAX_EMITTERS];

  varying vec2 vPlanePos;
  varying float vWave;
  varying float vEnvelope;
  varying float vRadial;

  void main() {
    float instant = 0.0;
    float envelope = 0.0;

    if (uFieldStyle == 1) {
      // Circular Singing-Bowl Faraday Standing-Wave Eigenmode
      float r = length(vPlanePos);
      float theta = atan(vPlanePos.y, vPlanePos.x);
      float kr = uWavenumber * 0.62 * r;
      float radDecay = 1.0 / sqrt(1.0 + 0.55 * kr);
      float j0 = cos(kr - 0.785398) * radDecay;
      float azOrder = (uPhaseMode == 1) ? 9.0 : 8.0;
      float spin = (uPhaseMode == 2) ? uTime * 0.9 : 0.0;
      float radialCore = smoothstep(0.0, 0.75, r);
      float jM = cos(kr - azOrder * 1.570796 - 0.785398) * radDecay * radialCore;
      float spatial = (0.48 * j0 + 0.78 * jM * cos(azOrder * theta - spin)) * 1.45;
      instant = spatial * cos(uTime * 2.4);
      envelope = abs(spatial);
    } else {
      // High-resolution per-fragment multi-emitter Marma interference field
      float re = 0.0;
      float im = 0.0;
      float count = max(1.0, float(uEmitterCount));

      for (int i = 0; i < MAX_EMITTERS; i++) {
        if (i >= uEmitterCount) break;
        vec3 em = uEmitters[i];
        float d = length(vPlanePos - em.xy);
        float atten = 1.0 / (1.0 + 0.85 * d);
        float phase = 0.0;
        if (uPhaseMode == 1) {
          phase = em.z * 1.5707963;
        } else if (uPhaseMode == 2) {
          phase = atan(em.y, em.x) * 3.0;
        }
        float arg = uWavenumber * d - uTime * 2.6 + phase;
        re += cos(arg) * atten;
        im += sin(arg) * atten;
      }

      float norm = 1.0 / sqrt(count);
      instant = re * norm;
      envelope = length(vec2(re, im)) * norm;
    }

    // Crisp Chladni / Faraday nodal line extraction where |instant| ≈ 0
    float nodalLine = 1.0 - smoothstep(0.0, 0.14, abs(instant));
    // Constructive antinode peaks
    float peakPos = smoothstep(0.32, 1.32, instant);
    float peakNeg = smoothstep(0.32, 1.32, -instant);

    vec3 deepObsidian = vec3(0.043, 0.055, 0.082);
    vec3 coolCerulean = vec3(0.24, 0.56, 0.78);
    vec3 warmGold = vec3(0.86, 0.68, 0.34);
    vec3 nodalChalk = vec3(0.96, 0.90, 0.76);

    vec3 col = deepObsidian;
    col = mix(col, warmGold, peakPos * (0.68 + uAudioBoost * 0.45));
    col = mix(col, coolCerulean, peakNeg * (0.58 + uAudioBoost * 0.35));
    col = mix(col, nodalChalk, nodalLine * 0.55 * smoothstep(0.15, 0.65, envelope));

    // Subtle concentric distance calibration rings
    float ringFreq = abs(fract(vRadial * 0.5) - 0.5);
    float subtleGrid = 1.0 - smoothstep(0.0, 0.012, ringFreq);
    col += vec3(0.45, 0.38, 0.24) * subtleGrid * 0.16;

    float radialMask = smoothstep(5.5, 2.2, vRadial);
    float alpha = radialMask * uOpacity * clamp(0.22 + envelope * 0.58 + nodalLine * 0.35, 0.0, 0.94);

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

export const VOLUMETRIC_SHELL_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWavenumber;
  uniform float uAudioBoost;
  uniform float uShellIndex;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vHarmonic;

  void main() {
    vec3 pos = position;
    float theta = atan(pos.z, pos.x);
    float phi = acos(clamp(pos.y / max(0.001, length(pos)), -1.0, 1.0));

    // Spherical harmonic standing-wave modulation matching 9-fold / 14-fold yantra symmetry
    float ylm = cos(9.0 * theta + uShellIndex * 1.1) * sin(phi * (4.0 + uShellIndex * 2.0));
    float radialWave = sin(uWavenumber * 0.28 * length(pos) - uTime * 2.1 + uShellIndex * 1.4);
    float harmonic = ylm * radialWave;

    pos += normal * (harmonic * 0.055 * (1.0 + uAudioBoost * 1.8));
    vHarmonic = harmonic;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const VOLUMETRIC_SHELL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform float uAudioBoost;
  uniform float uShellIndex;
  uniform float uTime;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vHarmonic;

  void main() {
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vNormal))), 2.4);

    // Banded acoustic interference contour lines across the 3D shell
    float band = smoothstep(0.72, 0.98, abs(sin(vWorldPos.y * 14.0 - uTime * 1.6 + vHarmonic * 5.0)));

    vec3 goldTint = vec3(0.88, 0.71, 0.36);
    vec3 iceTint = vec3(0.36, 0.67, 0.88);
    vec3 col = mix(goldTint, iceTint, clamp(uShellIndex * 0.38 + (vHarmonic * 0.5 + 0.5) * 0.35, 0.0, 1.0));

    float intensity = fresnel * (0.65 + band * 0.55) * (1.0 + uAudioBoost * 0.9);
    float alpha = clamp(intensity * uOpacity, 0.0, 0.72);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(col * (1.05 + band * 0.35), alpha);
  }
`;

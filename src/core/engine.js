// Three.js r188 (0.188.0) WebGPURenderer + RenderPipeline + TSL Engine
// Automatic WebGPU -> WebGL2 fallback, MRT, GTAO, SSGI, SSR, Selective Bloom,
// Bokeh DoF, Tunnel Eye Adaptation, 4-Preset Cinematic Colour Grading, CA & CAS.
import * as THREE from 'three/webgpu';
import {
  pass, mrt, output, emissive, normalView, screenUV, uniform, vec2, vec3, vec4,
  float, clamp, smoothstep, mix, dot, length, pow, max, min, abs,
  acesFilmicToneMapping, workingToColorSpace, fog, exponentialHeightFogFactor,
  positionWorld, sin, cos, builtinAOContext
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { ssgi } from 'three/addons/tsl/display/SSGINode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js';
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js';
import { errorOverlay } from './errorOverlay.js';

export async function createRenderEngine(canvas, initialQuality, initialWeather, initialGrade) {
  const urlParams = new URLSearchParams(window.location.search);
  const requestedBackend = (urlParams.get('backend') || '').toLowerCase();
  const forceWebGL = requestedBackend === 'webgl2' || requestedBackend === 'webgl';

  let renderer = null;
  let backendName = 'WebGPU';

  async function tryInitRenderer(useWebGL) {
    const r = new THREE.WebGPURenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      forceWebGL: useWebGL,
      preserveDrawingBuffer: true, // needed for Photo Mode Save PNG
    });
    r.setClearColor(0x05070d, 1);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap; // Soft by default in r188 (PCFSoftShadowMap removed in r186)
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = initialWeather.exposure;
    r.outputColorSpace = THREE.SRGBColorSpace;
    await r.init();
    return r;
  }

  try {
    if (forceWebGL) throw new Error('Forced WebGL2 backend via query string');
    if (!navigator.gpu) throw new Error('navigator.gpu unavailable');
    renderer = await tryInitRenderer(false);
    // Double-check whether r188 silently picked WebGL backend
    backendName = renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2 (Auto)';
  } catch (err) {
    if (!forceWebGL) {
      console.warn('[ENGINE] WebGPU unavailable, falling back to WebGL2:', err.message);
    }
    try {
      renderer = await tryInitRenderer(true);
      backendName = forceWebGL ? 'WebGL2 (Forced)' : 'WebGL2 (Fallback)';
    } catch (err2) {
      errorOverlay.report('RENDERER', 'Failed to initialize WebGPU and WebGL2', err2.message);
      throw err2;
    }
  }

  const maxAniso = renderer.getMaxAnisotropy ? renderer.getMaxAnisotropy() : 8;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070d);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / Math.max(1, window.innerHeight), 0.15, 920);
  camera.position.set(0, 2.5, -6.5);

  // Height-based drifting volumetric fog in TSL
  const fogU = {
    uColor: uniform(new THREE.Color(initialWeather.fogColor)),
    uDensity: uniform(initialWeather.fogDensity),
    uHeight: uniform(initialWeather.fogHeight),
    uTime: uniform(0),
    uEnabled: uniform(initialQuality.useVolumetricFog ? 1.0 : 0.0),
  };

  const driftWave = sin(positionWorld.x.mul(0.022).add(fogU.uTime.mul(0.18)))
    .mul(cos(positionWorld.z.mul(0.019).sub(fogU.uTime.mul(0.14))))
    .mul(0.28).add(1.0);
  const hFactor = exponentialHeightFogFactor(fogU.uDensity.mul(driftWave).mul(fogU.uEnabled), fogU.uHeight);
  scene.fogNode = fog(fogU.uColor, hFactor);

  // Post-processing dynamic uniforms
  const ppU = {
    uExposure: uniform(initialWeather.exposure),
    uEyeAdapt: uniform(1.0),
    uFocusDist: uniform(22.0),
    uFocalLen: uniform(18.0),
    uBokehScale: uniform(0.0),
    uCA: uniform(0.0),
    uContrast: uniform(initialGrade.contrast),
    uSaturation: uniform(initialGrade.saturation),
    uVibrance: uniform(initialGrade.vibrance),
    uLift: uniform(new THREE.Vector3(...initialGrade.lift)),
    uGamma: uniform(new THREE.Vector3(...initialGrade.gamma)),
    uGain: uniform(new THREE.Vector3(...initialGrade.gain)),
    uVignette: uniform(initialGrade.vignette),
    uBloomStrength: uniform(0.58),
    uSharpness: uniform(0.32), // SharpenNode: 0 = max, 2 = none
  };

  // Custom TSL Cinematic Colour Grading Pass (after ACES Filmic tone mapping)
  function applyCinematicGrade(inputColor) {
    // Tone map linear HDR -> ACES Filmic (r188 requires both color and exposure)
    const mapped = acesFilmicToneMapping(inputColor, ppU.uExposure.mul(ppU.uEyeAdapt));

    // Lift / Gamma / Gain split-toning
    const lifted = max(mapped.add(ppU.uLift.mul(float(1.0).sub(mapped))), vec3(0.0));
    const gammad = pow(lifted, float(1.0).div(max(ppU.uGamma, vec3(0.05))));
    const gained = gammad.mul(ppU.uGain);

    // Filmic S-curve contrast around mid-grey
    const contrasted = clamp(gained.sub(0.5).mul(ppU.uContrast).add(0.5), vec3(0.0), vec3(1.0));

    // Vibrance (protects neutrals while boosting neon reflections) + saturation
    const luma = dot(contrasted, vec3(0.2126, 0.7152, 0.0722));
    const maxC = max(max(contrasted.r, contrasted.g), contrasted.b);
    const minC = min(min(contrasted.r, contrasted.g), contrasted.b);
    const satVal = maxC.sub(minC);
    const vibAmt = ppU.uVibrance.mul(float(1.0).sub(satVal));
    const graded = mix(vec3(luma), contrasted, max(float(0.0), ppU.uSaturation.add(vibAmt)));

    // Optical corner vignette
    const dCenter = length(screenUV.sub(0.5).mul(vec2(1.18, 1.0)));
    const vig = smoothstep(0.95, 0.34, dCenter);
    const vigMul = mix(float(1.0).sub(ppU.uVignette), float(1.0), vig);

    return clamp(graded.mul(vigMul), vec3(0.0), vec3(1.0));
  }

  let renderPipeline = null;
  let activeQuality = initialQuality;
  let pipelineMode = 'direct';
  let activeFeatures = {
    planar: false,
    ssr: false,
    gtao: false,
    ssgi: false,
    bloom: false,
    dof: false,
    cas: false,
  };

  function applyResize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = window.devicePixelRatio || 1;
    const longEdge = Math.max(w, h);
    const maxDpr = activeQuality.maxLongEdge / longEdge;
    const targetDpr = Math.min(dpr, Math.max(0.65, maxDpr));
    renderer.setPixelRatio(targetDpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  applyResize();

  function buildPipeline(quality) {
    activeQuality = quality;
    applyResize();

    if (renderPipeline && renderPipeline.dispose) {
      try { renderPipeline.dispose(); } catch {}
    }
    renderPipeline = null;
    pipelineMode = 'direct';
    activeFeatures = {
      planar: quality.usePlanar,
      ssr: false,
      gtao: false,
      ssgi: false,
      bloom: false,
      dof: false,
      cas: false,
    };

    // Mobile Smooth: direct render with wet Fresnel reflections & soft shadows
    if (quality.id === 'smooth') {
      return { mode: 'direct', features: activeFeatures };
    }

    try {
      const rp = new THREE.RenderPipeline(renderer);
      const scenePass = pass(scene, camera);

      // Build MRT for selective emissive bloom + normals (for GTAO / SSR / SSGI)
      let hasMRT = false;
      try {
        scenePass.setMRT(mrt({
          output,
          emissive,
          normal: normalView,
        }));
        hasMRT = true;
      } catch (e) {
        console.warn('[PIPELINE] MRT fallback to basic output:', e.message);
      }

      const sceneColor = scenePass.getTextureNode('output');
      const sceneDepth = scenePass.getTextureNode('depth');
      const sceneNormal = hasMRT ? scenePass.getTextureNode('normal') : null;
      const viewZ = scenePass.getViewZNode();

      let composed = sceneColor.rgb;

      // Ground-Truth Ambient Occlusion (GTAO)
      if (quality.useGTAO && hasMRT && sceneNormal) {
        try {
          const aoPass = ao(sceneDepth, sceneNormal, camera);
          aoPass.resolutionScale = quality.id === 'high' ? 0.5 : 0.75;
          aoPass.radius.value = 0.65;
          aoPass.scale.value = 1.2;
          const aoTex = aoPass.getTextureNode();
          composed = composed.mul(mix(float(1.0), aoTex.r, float(0.62)));
          activeFeatures.gtao = true;
        } catch (e) {
          console.warn('[PIPELINE] GTAO skipped:', e.message);
        }
      }

      // 1-Bounce SSGI (in Beyond-CarX Ultra & Photo 2K Ultra)
      if (quality.useSSGI && hasMRT && sceneNormal) {
        try {
          const giPass = ssgi(sceneColor, sceneDepth, sceneNormal, camera);
          giPass.resolutionScale = 0.5;
          giPass.sliceCount.value = 1;
          giPass.stepCount.value = 8;
          giPass.giIntensity.value = 3.2;
          giPass.radius.value = 10;
          const giTex = giPass.getGINode ? giPass.getGINode() : giPass.getTextureNode('gi');
          composed = composed.add(giTex.rgb.mul(0.28));
          activeFeatures.ssgi = true;
        } catch (e) {
          console.warn('[PIPELINE] SSGI skipped:', e.message);
        }
      }

      // Screen-Space Reflections (SSR) for banked flyovers, skyscrapers, car paint, glass
      if (quality.useSSR && hasMRT && sceneNormal) {
        try {
          const ssrPass = ssr(sceneColor, sceneDepth, sceneNormal, { camera, reflectNonMetals: true });
          ssrPass.resolutionScale = quality.id === 'high' ? 0.5 : 0.65;
          const ssrCol = ssrPass.rgb;
          const ssrA = clamp(ssrPass.a, 0.0, 1.0);
          composed = mix(composed, ssrCol, ssrA.mul(0.26));
          activeFeatures.ssr = true;
        } catch (e) {
          console.warn('[PIPELINE] SSR skipped:', e.message);
        }
      }

      // Selective MRT Bloom strictly on emissive buffer (lights, Horizon LEDs, canopies, brakes)
      if (quality.useBloom) {
        try {
          const emissiveSrc = hasMRT ? scenePass.getTextureNode('emissive') : sceneColor;
          const bloomThreshold = hasMRT ? 0.36 : 1.05;
          const bloomPass = bloom(emissiveSrc, hasMRT ? 0.38 : 0.28, 0.38, bloomThreshold);
          composed = composed.add(bloomPass.rgb.mul(ppU.uBloomStrength));
          activeFeatures.bloom = true;
        } catch (e) {
          console.warn('[PIPELINE] Bloom skipped:', e.message);
        }
      }

      // Physically Based Bokeh Depth of Field (strictly gated off below 100 km/h unless Photo Mode!)
      let ldrInput = vec4(composed, 1.0);
      if (quality.useDOF) {
        try {
          const dofPass = dof(ldrInput, viewZ, ppU.uFocusDist, ppU.uFocalLen, ppU.uBokehScale);
          ldrInput = mix(ldrInput, dofPass, clamp(ppU.uBokehScale.mul(2.5), 0.0, 1.0));
          activeFeatures.dof = true;
        } catch (e) {
          console.warn('[PIPELINE] DOF skipped:', e.message);
        }
      }

      // Chromatic Aberration pulse during Nitro boost
      let caOut = ldrInput;
      try {
        caOut = chromaticAberration(ldrInput, ppU.uCA, vec2(0.5, 0.5), 1.08);
      } catch (e) {
        console.warn('[PIPELINE] CA skipped:', e.message);
      }

      // Custom TSL Cinematic Colour Grading + ACES Filmic + Vignette
      const gradedRGB = applyCinematicGrade(caOut.rgb);
      let finalNode = vec4(gradedRGB, 1.0);

      // Contrast Adaptive Sharpening (RCAS/CAS) via SharpenNode
      if (quality.useCAS) {
        try {
          finalNode = sharpen(finalNode, ppU.uSharpness, true);
          activeFeatures.cas = true;
        } catch (e) {
          console.warn('[PIPELINE] CAS Sharpen skipped:', e.message);
        }
      }

      // Output transform already done inside applyCinematicGrade -> encode linear->sRGB cleanly
      rp.outputColorTransform = false;
      rp.outputNode = workingToColorSpace(finalNode, THREE.SRGBColorSpace);

      renderPipeline = rp;
      pipelineMode = hasMRT ? 'pipeline-mrt' : 'pipeline-basic';
    } catch (e) {
      errorOverlay.report('PIPELINE', 'RenderPipeline failed, falling back to direct render', e.message);
      renderPipeline = null;
      pipelineMode = 'direct';
    }

    return { mode: pipelineMode, features: activeFeatures };
  }

  function applyWeather(w) {
    fogU.uColor.value.setHex(w.fogColor);
    fogU.uDensity.value = w.fogDensity;
    fogU.uHeight.value = w.fogHeight;
    ppU.uExposure.value = w.exposure;
    renderer.toneMappingExposure = w.exposure;
  }

  function applyColorGrade(g) {
    ppU.uContrast.value = g.contrast;
    ppU.uSaturation.value = g.saturation;
    ppU.uVibrance.value = g.vibrance;
    ppU.uLift.value.set(g.lift[0], g.lift[1], g.lift[2]);
    ppU.uGamma.value.set(g.gamma[0], g.gamma[1], g.gamma[2]);
    ppU.uGain.value.set(g.gain[0], g.gain[1], g.gain[2]);
    ppU.uVignette.value = g.vignette;
  }

  function render() {
    if (renderPipeline) {
      try {
        renderPipeline.render();
      } catch (e) {
        errorOverlay.report('RENDER', 'RenderPipeline frame failed; switching to direct renderer', e.message);
        renderPipeline = null;
        pipelineMode = 'direct-fallback';
        renderer.render(scene, camera);
      }
    } else {
      renderer.render(scene, camera);
    }
  }

  // Soft eye-adaptation state (simulates 48-tap metering for tunnel entry/exit & golden sunset)
  let currentEyeAdapt = 1.0;
  function updateAtmosphere(dt, elapsed, inTunnel, weather, speedKmh, nitroActive, photoMode, photoParams) {
    fogU.uTime.value = elapsed;
    fogU.uEnabled.value = activeQuality.useVolumetricFog ? 1.0 : 0.0;

    // Smooth Tunnel Eye Adaptation
    const targetAdapt = inTunnel ? 1.48 : weather.isNight ? 1.04 : 0.88;
    currentEyeAdapt = THREE.MathUtils.lerp(currentEyeAdapt, targetAdapt, Math.min(1, dt * 1.8));
    ppU.uEyeAdapt.value = currentEyeAdapt;

    // Nitro chromatic aberration pulse + speed-reactive Bokeh DoF
    ppU.uCA.value = nitroActive ? 0.45 + Math.sin(elapsed * 22.0) * 0.12 : 0.0;

    if (photoMode && photoParams) {
      ppU.uFocusDist.value = photoParams.focus;
      ppU.uBokehScale.value = photoParams.bokeh;
      ppU.uExposure.value = photoParams.exposure;
      camera.fov = photoParams.fov;
      camera.updateProjectionMatrix();
    } else {
      ppU.uFocusDist.value = 10.0;
      ppU.uBokehScale.value = speedKmh > 100 ? Math.min(1.6, (speedKmh - 100) * 0.014) : 0.0;
      ppU.uExposure.value = weather.exposure;
    }
  }

  return {
    renderer,
    scene,
    camera,
    backendName,
    maxAniso,
    getPipelineMode: () => pipelineMode,
    getActiveFeatures: () => ({ ...activeFeatures }),
    buildPipeline,
    applyResize,
    applyWeather,
    applyColorGrade,
    updateAtmosphere,
    render,
    setBloomStrength: (v) => { ppU.uBloomStrength.value = v; },
    dispose: () => {
      try { if (renderPipeline) renderPipeline.dispose(); } catch {}
      renderer.dispose();
    },
  };
}

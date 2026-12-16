/* React Bits GlassSurface — licence for the adapted optical component.
MIT + Commons Clause License Condition v1.0

Copyright (c) 2026 David Haz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, and distribute the Software **as part of an application, website, or product**, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

## Commons Clause Restriction

You may use this Software, including for any commercial purpose, **so long as you do not sell, sublicense, or redistribute the components themselves-whether alone, in a bundle, or as a ported version.**

## No Warranty

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
/* Matery v3.2.4 — IB heightfield water and shared GlassSurface optics.
 * Water: fixed 60Hz simulation, budgeted WebGL drawing, independent SVG petals.
 * Glass: static RGB displacement per control; CSS fallback on Safari/mobile.
 * Existing lg2 DOM/API names remain stable for the Notion critical CSS.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__materyLiquidGlassV2) return;
  window.__materyLiquidGlassV2 = true;

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var mqlReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var mqlCoarse = window.matchMedia ? window.matchMedia('(pointer: coarse)') : null;
  var osReduced = !!(mqlReduced && mqlReduced.matches);
  var forcedReduced = null; // null = follow OS; true/false = QA override
  var forcedFallback = !!window.__MATERY_LG2_FORCE_FALLBACK__;

  var currentRoot = null;
  var currentHeader = null;
  var currentNav = null;
  var currentTools = null;
  var currentArticle = null;
  var currentWrapper = null;
  var activeCleanup = null;
  var rootObserver = null;
  var latestState = {
    version: '3.2.4',
    mounted: false,
    isHomeHero: false,
    refractionMode: 'none',
    inlineRefractStylePresent: false,
    glassMaps: null,
    canvasWidth: 0,
    canvasHeight: 0,
    activeRipples: 0,
    fallingCount: 0,
    floatingPetals: 0,
    waterPaused: true,
    activeRafCount: 0,
    activeTimerCount: 0,
    observerConnected: false,
    toolsHidden: false,
    reducedMotion: osReduced,
    tickCount: 0,
    avgTickMs: 0,
    maxTickMs: 0,
    recentTicksPerSec: 0
  };

  function isReduced() {
    return forcedReduced !== null ? forcedReduced : osReduced;
  }

  function isMobileViewport() {
    return (mqlCoarse && mqlCoarse.matches) || window.innerWidth <= 900;
  }

  function notionConfig() {
    var router = window.next?.router;
    var current = router?.components?.[router.route]?.props?.pageProps?.NOTION_CONFIG;
    if (current && typeof current === 'object' && !Array.isArray(current)) return current;
    var key = String.fromCharCode(95, 95);
    var initial = window[key + 'NEXT_DATA' + key]?.props?.pageProps?.NOTION_CONFIG;
    if (initial) return initial;
    try {
      return JSON.parse(document.getElementById('__NEXT_DATA__').textContent)?.props?.pageProps?.NOTION_CONFIG;
    } catch (_) {}
  }

  function supportsChromiumSvgBackdrop() {
    if (forcedFallback || isReduced() || isMobileViewport()) return false;
    var ua = navigator.userAgent || '';
    var isChromium = /Chrom(e|ium)\/|Edg\//.test(ua) && !/OPR\/|SamsungBrowser/i.test(ua);
    if (!isChromium) return false;
    try {
      return !!(window.CSS && window.CSS.supports && window.CSS.supports('backdrop-filter', 'url(#lg2-test)'));
    } catch (e) {
      return false;
    }
  }

  /* GlassSurface optics adapted from React Bits, Copyright (c) 2026 David Haz.
   * MIT with Commons Clause: see LICENSES/ReactBits-license.txt.
   * https://github.com/DavidHDev/react-bits/tree/1eeb6f105c68b964289d85dabbe84a1d551f3797
   * Matches moxuna's navbar map and RGB scales. Only the backdrop is filtered;
   * the foreground text, icons and dropdown remain sharp.
   */
  var glassScales = [-92, -84, -76];

  function makeGlassMapDataUri(w, h, radius) {
    var inset = Math.min(w, h) * .1 * .5;
    var map = '<svg viewBox="0 0 ' + w + ' ' + h + '" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="r" x1="100%" y1="0%" x2="0%" y2="0%">' +
      '<stop offset="0%" stop-color="#0000"/><stop offset="100%" stop-color="red"/>' +
      '</linearGradient><linearGradient id="b" x1="0%" y1="0%" x2="0%" y2="100%">' +
      '<stop offset="0%" stop-color="#0000"/><stop offset="100%" stop-color="blue"/>' +
      '</linearGradient></defs>' +
      '<rect width="' + w + '" height="' + h + '" fill="black"/>' +
      '<rect width="' + w + '" height="' + h + '" rx="' + radius + '" fill="url(#r)"/>' +
      '<rect width="' + w + '" height="' + h + '" rx="' + radius + '" fill="url(#b)" style="mix-blend-mode:difference"/>' +
      '<rect x="' + inset + '" y="' + inset + '" width="' + (w - inset * 2) + '" height="' + (h - inset * 2) + '" rx="' + radius + '" fill="hsl(0 0% 68% / .88)" style="filter:blur(9px)"/>' +
      '</svg>';
    return 'data:image/svg+xml,' + encodeURIComponent(map);
  }

  function createSvgFilterDef(id, mapUri, scales = glassScales, size) {
    function el(tag, attrs) {
      var node = document.createElementNS(SVG_NS, tag);
      for (var k in attrs) node.setAttribute(k, String(attrs[k]));
      return node;
    }
    var bounds = size ? { x: 0, y: 0, width: size.width, height: size.height } : { x: '0%', y: '0%', width: '100%', height: '100%' };
    var f = el('filter', { id: id, ...bounds, ...(size && { filterUnits: 'userSpaceOnUse' }), 'color-interpolation-filters': 'sRGB' });
    f.appendChild(el('feImage', { href: mapUri, ...bounds, preserveAspectRatio: 'none', result: 'map' }));
    var matrices = [
      '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
      '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
      '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'
    ];
    ['red', 'green', 'blue'].forEach(function (channel, i) {
      f.appendChild(el('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: scales[i], xChannelSelector: 'R', yChannelSelector: 'G', result: 'displaced-' + channel }));
      f.appendChild(el('feColorMatrix', { in: 'displaced-' + channel, type: 'matrix', values: matrices[i], result: channel }));
    });
    f.appendChild(el('feBlend', { in: 'red', in2: 'green', mode: 'screen', result: 'red-green' }));
    f.appendChild(el('feBlend', { in: 'red-green', in2: 'blue', mode: 'screen', result: 'output' }));
    f.appendChild(el('feGaussianBlur', { in: 'output', stdDeviation: .35 }));
    return f;
  }

  function buildRefractionSvgDefs(maps) {
    var existing = document.getElementById('lg2-svg-defs');
    if (existing) existing.remove();
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('id', 'lg2-svg-defs');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;opacity:0;z-index:-1;';

    var defs = document.createElementNS(SVG_NS, 'defs');
    var totalPixels = 0;
    Object.keys(maps).forEach(function (name) {
      var size = maps[name];
      defs.appendChild(createSvgFilterDef('lg2-refract-' + name, makeGlassMapDataUri(size.width, size.height, size.radius)));
      totalPixels += size.width * size.height;
    });
    latestState.glassMaps = Object.assign({ totalPixels: totalPixels, scales: glassScales.slice(), mapBlurPx: 9, outputBlurPx: .35 }, maps);
    svg.appendChild(defs);
    document.body.appendChild(svg);
    return svg;
  }

  /* Same-document inline <style> ensures url(#lg2-refract-*) resolves against the
     host HTML document even when CSS/JS are served from a cross-origin CDN. */
  function buildInlineRefractStyle() {
    var existing = document.getElementById('lg2-refract-style');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    var st = document.createElement('style');
    st.id = 'lg2-refract-style';
    st.textContent = ['nav', 'pill', 'squircle'].map(function (name) {
      return '#theme-matery.lg2-svg-refract .lg2-sheen[data-lg2-lens="' + name + '"]{' +
        'backdrop-filter:url(#lg2-refract-' + name + ');' +
      '}';
    }).join('\n');
    (document.head || document.documentElement).appendChild(st);
    return st;
  }

  /* --------------------------------------------------------------------------
     Interactive Liquid Glass Sheen & Spring Press Binding
     - Updates CSS variables ONLY while pointer interacts with that element
     - Zero background loops
     -------------------------------------------------------------------------- */
  function attachGlassInteraction(el, lens, cleanupFns) {
    if (!el) return;
    el.classList.add('lg2-glass-el');

    var sheen = el.querySelector(':scope > .lg2-sheen');
    var createdSheen = false;
    if (!sheen) {
      sheen = document.createElement('span');
      sheen.className = 'lg2-sheen';
      sheen.setAttribute('aria-hidden', 'true');
      el.insertBefore(sheen, el.firstChild);
      createdSheen = true;
    }
    sheen.dataset.lg2Lens = lens;

    var raf = 0;
    var pendingX = 30;
    var pendingY = 20;

    function flush() {
      raf = 0;
      el.style.setProperty('--lg-mx', pendingX.toFixed(1) + '%');
      el.style.setProperty('--lg-my', pendingY.toFixed(1) + '%');
    }

    function onMove(ev) {
      if (isReduced() || ev.pointerType === 'touch') return;
      var rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pendingX = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
      pendingY = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
      if (!raf) raf = window.requestAnimationFrame(flush);
    }

    function onEnter() {
      el.style.setProperty('--lg-hover', '1');
    }

    function onLeave() {
      el.style.setProperty('--lg-hover', '0');
      el.style.setProperty('--lg-press', '0');
      el.classList.remove('lg2-pressed');
    }

    function onDown() {
      if (isReduced()) return;
      el.style.setProperty('--lg-press', '1');
      el.classList.add('lg2-pressed');
    }

    function onUp() {
      el.style.setProperty('--lg-press', '0');
      el.classList.remove('lg2-pressed');
    }

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerenter', onEnter, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    el.addEventListener('pointerdown', onDown, { passive: true });
    el.addEventListener('pointerup', onUp, { passive: true });
    el.addEventListener('pointercancel', onUp, { passive: true });

    cleanupFns.push(function () {
      if (raf) window.cancelAnimationFrame(raf);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.classList.remove('lg2-glass-el', 'lg2-pressed');
      el.style.removeProperty('--lg-mx');
      el.style.removeProperty('--lg-my');
      el.style.removeProperty('--lg-hover');
      el.style.removeProperty('--lg-press');
      if (createdSheen && sheen.parentNode) sheen.parentNode.removeChild(sheen);
    });
  }

  /* --------------------------------------------------------------------------
     Keyboard Accessibility Helper (restores original attributes on unmount)
     -------------------------------------------------------------------------- */
  function enhanceKeyboardButton(el, cleanupFns) {
    if (!el) return;
    var isNative = el.matches('a[href],button,input,select,textarea');
    if (isNative) return;
    var hadTab = el.hasAttribute('tabindex');
    var prevTab = hadTab ? el.getAttribute('tabindex') : null;
    var hadRole = el.hasAttribute('role');
    var prevRole = hadRole ? el.getAttribute('role') : null;

    if (!hadTab || prevTab === '-1') el.setAttribute('tabindex', '0');
    if (!hadRole) el.setAttribute('role', 'button');

    function onKey(ev) {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        el.click();
      }
    }
    el.addEventListener('keydown', onKey);

    cleanupFns.push(function () {
      el.removeEventListener('keydown', onKey);
      if (hadTab) el.setAttribute('tabindex', prevTab);
      else el.removeAttribute('tabindex');
      if (hadRole) el.setAttribute('role', prevRole);
      else el.removeAttribute('role');
    });
  }

  /* --------------------------------------------------------------------------
     Overhead Top-Down Water Surface Simulation (Orthographic Camera)
     - Strictly circular ripples (aspect = 1.0)
     - Falling droplets & sakura petals descend vertically under gravity toward
       their exact (x, y) landing coordinates, with converging shadow cues
     - Sakura petals transition to floating/drifting with gentle ripple response
     - Event-driven WebGL and independently paced surface petals pause offscreen
     -------------------------------------------------------------------------- */
/*
 * Required Notice: Copyright © 2025–2026 Sui. Internal Beyond (https://github.com/Sui-IB/InternalBeyond)
 * Heightfield, impact kernel and optical calibration adapted under PolyForm Noncommercial 1.0.0.
 * https://polyformproject.org/licenses/noncommercial/1.0.0
 */
function mountOverheadWater(header, cleanupFns) {
  var stage = document.createElement('div');
  stage.className = 'lg2-water-stage';
  stage.setAttribute('aria-hidden', 'true');
  stage.innerHTML = '<canvas class="lg2-water-canvas lg3-refracted-water"></canvas><div class="lg3-water-particles"></div>';
  header.appendChild(stage);
  var canvas = stage.querySelector('canvas');
  var particleLayer = stage.querySelector('.lg3-water-particles');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:1;';
  particleLayer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2;';

  var W = 1, H = 1, SW = 2, SH = 2, cell = 4.5;
  var h1, h2, damping, heightBytes;
  var gl = null, program = null, backgroundTexture = null, heightTexture = null, buffer = null, uniforms = {};
  var floatHeights = false, heightTextureReady = false;
  var imageElement = null, sourceImage = null, sourceUrl = '', imageReady = false, imageGeneration = 0;
  var failedReason = '', destroyed = false, inView = false;
  var rafId = 0, nextFrameAt = null, inTick = false, autoEvents = true;
  var spawnClocks = {
    rain: { timer: 0, dueAt: 0, remaining: rand(650, 1200), delay: 0, count: 0, events: 0, skipped: 0, lastSpawnAt: null, recentSpawns: [] },
    petal: { timer: 0, dueAt: 0, remaining: rand(2200, 3800), delay: 0, count: 0, events: 0, skipped: 0, lastSpawnAt: null, recentSpawns: [] }
  };
  var rainCluster = { timer: 0, remaining: 0, x: 0, y: 0, count: 0, skipped: 0 };
  var rainSpawnCount = 0, rainImpactCount = 0, lastRainSpawnAt = null, lastRainImpactAt = null;
  var lastTs = 0, accumulator = 0, simTime = 0, calm = true;
  var pending = [], waves = [], falling = [], floaters = [], settledPetals = [];
  var petalMotion = { timer: 0, time: 0, lastAt: null, updates: 0, nextId: 0, peakWaveSpeed: 0 };
  var pointerPending = null, pointerLast = null, pointerSamples = 0;
  var finePointer = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
  var fixedSteps = 0, drawCount = 0, textureUploads = 0, tickCount = 0, totalTickMs = 0, maxTickMs = 0, recentTicks = [], recentDraws = [];
  var energy = 0, velocityEnergy = 0, lastImpact = null;
  var sourceObserver = null, io = null, ro = null;
  var MAX_HEIGHT = 8, STEP = 1 / 60;
  var cover = [0, 0, 1, 1];
  var mobile = isMobileViewport();
  var previewFps = null;
  var weatherEnabled = true, weatherRain = 'drops', weatherPetals = 'fall';
  var rainDensity = 35, petalDensity = 35;
  var rainInterval = 'auto', petalInterval = 'auto';

  function rand(a, b) { return a + Math.random() * (b - a); }
  function canRun() { return !destroyed && weatherEnabled && inView && !document.hidden && !isReduced(); }
  function parseFps(value) {
    if (typeof value === 'string') value = value.trim();
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    return [24, 30, 40, 60].includes(Number(value)) ? Number(value) : null;
  }
  function waterFpsCap() {
    var requested = previewFps ?? (mobile ? 20 : 24);
    return mobile ? Math.min(requested, 30) : requested;
  }
  function setWaterFps(value) {
    var rate = parseFps(value);
    if (rate === null && value != null && value !== 'auto') return false;
    if (previewFps === rate) return waterFpsCap();
    previewFps = rate;
    nextFrameAt = null;
    recentDraws.length = 0;
    pausePetals();
    schedulePetals();
    syncStats();
    return waterFpsCap();
  }
  function cadenceRange(kind) {
    var density = kind === 'rain' ? rainDensity : petalDensity;
    var mode = kind === 'rain' ? weatherRain : weatherPetals;
    if (!density || mode === 'off') return [0, 0];
    var interval = kind === 'rain' ? rainInterval : petalInterval;
    var range = Array.isArray(interval) ? interval.map(function (seconds) { return seconds * 1000; }) :
      (kind === 'rain' ? (mobile ? [4200, 6500] : [2800, 4600]) : (mobile ? [11000, 17000] : [8000, 14000]));
    var scale = 35 / density * (mode === 'drizzle' ? .30 : mode === 'blizzard' ? .14 : 1);
    return range.map(function (ms) { return Math.max(350, Math.min(300000, ms * scale)); });
  }
  function cadenceSnapshot() {
    var result = {
      mode: mobile ? 'mobile' : 'desktop', enabled: autoEvents, unit: 'milliseconds', pauseBehavior: 'remaining-wait-preserved',
      rainClusters: { enabled: autoEvents && cadenceRange('rain')[0] > 0, chance: mobile ? .12 : .18, totalDrops: [2, 4], dropGapMs: [110, 260], pendingDrops: rainCluster.remaining, activeTimer: !!rainCluster.timer, clusterCount: rainCluster.count, capacitySkipCount: rainCluster.skipped }
    };
    ['rain', 'petal'].forEach(function (kind) {
      var clock = spawnClocks[kind];
      result[kind] = {
        intervalMs: cadenceRange(kind).slice(), initialDelayMs: kind === 'rain' ? [650, 1200] : [2200, 3800],
        source: (kind === 'rain' ? rainInterval : petalInterval) === 'auto' ? 'auto' : 'settings',
        configKey: 'MATERY_ANIMATION_DEFAULTS.' + (kind === 'rain' ? 'rainInterval' : 'petalInterval'),
        enabled: autoEvents && cadenceRange(kind)[0] > 0, automaticEventCount: clock.events,
        scheduledDelayMs: clock.delay, nextSpawnDueAtMs: clock.timer ? clock.dueAt : null,
        remainingMs: clock.timer ? Math.max(0, clock.dueAt - performance.now()) : clock.remaining,
        automaticSpawnCount: clock.count, capacitySkipCount: clock.skipped,
        lastAutomaticSpawnAtMs: clock.lastSpawnAt, recentAutomaticSpawnAtMs: clock.recentSpawns.slice()
      };
    });
    return result;
  }
  function syncStats() {
    latestState.waterMode = imageReady && gl ? 'webgl-heightfield-refraction' : 'static-image-fallback';
    latestState.waterFallbackReason = failedReason;
    latestState.waterTextureSource = imageReady ? sourceUrl : '';
    latestState.canvasWidth = canvas.width;
    latestState.canvasHeight = canvas.height;
    latestState.simulationWidth = SW;
    latestState.simulationHeight = SH;
    latestState.simulationSteps = fixedSteps;
    latestState.waterDrawCount = drawCount;
    latestState.heightTextureUploads = textureUploads;
    latestState.activeRipples = waves.length;
    latestState.fallingCount = falling.length;
    latestState.floatingPetals = floaters.length;
    latestState.settledPetals = settledPetals.length;
    latestState.settledPetalCapacity = petalCapacity();
    latestState.petalLayer = 'animated-svg-and-paced-svg';
    latestState.petalSizeCss = mobile ? '10–16px' : '13–22px';
    latestState.waterPointerSamples = pointerSamples;
    latestState.waterPaused = !rafId;
    latestState.activeRafCount = rafId ? 1 : 0;
    latestState.activeTimerCount = (petalMotion.timer ? 1 : 0) + (spawnClocks.rain.timer ? 1 : 0) + (spawnClocks.petal.timer ? 1 : 0) + (rainCluster.timer ? 1 : 0);
    latestState.waterFpsCap = waterFpsCap();
    latestState.waterCadence = cadenceSnapshot();
    latestState.rainSpawnCount = rainSpawnCount;
    latestState.rainImpactCount = rainImpactCount;
    latestState.lastRainSpawnAtMs = lastRainSpawnAt;
    latestState.lastRainImpactAtMs = lastRainImpactAt;
    latestState.tickCount = tickCount;
    latestState.avgTickMs = tickCount ? +(totalTickMs / tickCount).toFixed(3) : 0;
    latestState.maxTickMs = +maxTickMs.toFixed(3);
    latestState.waterEnergy = +energy.toExponential(3);
    latestState.waterVelocityEnergy = +velocityEnergy.toExponential(3);
    latestState.lastWaterImpact = lastImpact;
    var now = performance.now();
    while (recentTicks.length && now - recentTicks[0] > 1000) recentTicks.shift();
    latestState.recentTicksPerSec = latestState.waterPaused ? 0 : recentTicks.length;
  }

  function shader(type, source) {
    var s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      var error = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error(error || 'Shader compilation failed');
    }
    return s;
  }

  // Check actual signed bilinear sampling once; extension availability alone is insufficient.
  function supportsFloatLinearSampling(gl) {
    var textures = [], shaders = [], program = null, buffer = null, framebuffer = null;
    var attribute = -1, dither = gl.isEnabled(gl.DITHER);
    try {
      if (!gl.getExtension('OES_texture_float') || !gl.getExtension('OES_texture_float_linear')) return false;
      function compile(type, source) {
        var shader = gl.createShader(type);
        if (!shader) throw new Error('Float sampling probe shader unavailable');
        shaders.push(shader);
        gl.shaderSource(shader, source); gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Float sampling probe compilation failed');
        return shader;
      }
      function texture(filter) {
        var result = gl.createTexture();
        if (!result) throw new Error('Float sampling probe texture unavailable');
        textures.push(result);
        gl.bindTexture(gl.TEXTURE_2D, result);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        return result;
      }
      var vertex = compile(gl.VERTEX_SHADER, 'attribute vec2 a;varying highp vec2 uv;void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}');
      var fragment = compile(gl.FRAGMENT_SHADER, 'precision highp float;varying highp vec2 uv;uniform highp sampler2D t;void main(){float h=texture2D(t,uv).r;gl_FragColor=vec4(h*64.+.5,h*16384.+.5,.25,1.);}');
      program = gl.createProgram();
      if (!program) return false;
      gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
      gl.useProgram(program);
      buffer = gl.createBuffer();
      if (!buffer) return false;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      attribute = gl.getAttribLocation(program, 'a');
      gl.enableVertexAttribArray(attribute); gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      var heights = new Float32Array([-1 / 256, 1 / 512, -1 / 131072, 1 / 65536]);
      var input = texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 2, 2, 0, gl.LUMINANCE, gl.FLOAT, heights);
      var output = texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      framebuffer = gl.createFramebuffer();
      if (!framebuffer) return false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, output, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;
      gl.bindTexture(gl.TEXTURE_2D, input); gl.uniform1i(gl.getUniformLocation(program, 't'), 0);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DITHER);
      gl.viewport(0, 0, 4, 4); gl.drawArrays(gl.TRIANGLES, 0, 3);
      var pixels = new Uint8Array(64);
      gl.readPixels(0, 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      if (gl.getError() !== gl.NO_ERROR) return false;
      for (var y = 0; y < 4; y++) for (var x = 0; x < 4; x++) {
        var u = Math.max(0, Math.min(1, x * .5 - .25));
        var v = Math.max(0, Math.min(1, y * .5 - .25));
        var h = (heights[0] * (1 - u) + heights[1] * u) * (1 - v) + (heights[2] * (1 - u) + heights[3] * u) * v;
        var expected = [Math.round(Math.max(0, Math.min(1, h * 64 + .5)) * 255), Math.round(Math.max(0, Math.min(1, h * 16384 + .5)) * 255), 64, 255];
        for (var channel = 0; channel < 4; channel++) if (Math.abs(pixels[(y * 4 + x) * 4 + channel] - expected[channel]) > 2) return false;
      }
      return true;
    } catch (_) {
      return false;
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (attribute >= 0) gl.disableVertexAttribArray(attribute);
      gl.useProgram(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      if (framebuffer) gl.deleteFramebuffer(framebuffer);
      textures.forEach(function (texture) { if (texture) gl.deleteTexture(texture); });
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      shaders.forEach(function (shader) { if (shader) gl.deleteShader(shader); });
      if (dither) gl.enable(gl.DITHER);
      for (var error = 0; error < 8 && gl.getError() !== gl.NO_ERROR; error++) {}
    }
  }

  function setupGL() {
    if (gl || destroyed || isReduced()) return;
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('WebGL unavailable');
      floatHeights = supportsFloatLinearSampling(gl);
      if (floatHeights) heightBytes = null;
      else if (!heightBytes) heightBytes = new Uint8Array(SW * SH * 4);
      var vs = shader(gl.VERTEX_SHADER, 'attribute vec2 aPosition; varying highp vec2 vUv; void main(){vUv=aPosition*.5+.5;gl_Position=vec4(aPosition,0.,1.);}');
      var fs = shader(gl.FRAGMENT_SHADER, [
        'precision highp float; varying highp vec2 vUv;',
        'uniform sampler2D uBackground; uniform highp sampler2D uHeight;',
        'uniform vec2 uGrid; uniform vec2 uSize; uniform vec4 uCover;',
        // Interpolating packed RG bytes in hardware introduces false slopes at byte carries.
        floatHeights ? 'float heightAt(vec2 p){return texture2D(uHeight,clamp(p,vec2(0.),vec2(1.))).r;}' :
          'float heightTexel(vec2 p){vec2 e=texture2D(uHeight,(clamp(p,vec2(0.),uGrid-1.)+.5)/uGrid).rg;return ((e.r*65280.+e.g*255.)/65535.-.5)*8.;}' +
          'float heightMix(vec4 h,vec2 f){return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}',
        'void main(){',
        'vec2 p=vec2(vUv.x,1.-vUv.y);vec2 d=1./uGrid;',
        floatHeights ? 'float c=heightAt(p),l=heightAt(p-vec2(d.x,0.)),r=heightAt(p+vec2(d.x,0.)),u=heightAt(p-vec2(0.,d.y)),b=heightAt(p+vec2(0.,d.y));' : [
          'vec2 q=p*uGrid-.5,a=floor(q),f=fract(q);',
          'vec4 h=vec4(heightTexel(a),heightTexel(a+vec2(1.,0.)),heightTexel(a+vec2(0.,1.)),heightTexel(a+1.));',
          'float c=heightMix(h,f);',
          'float l=heightMix(vec4(heightTexel(a-vec2(1.,0.)),h.x,heightTexel(a+vec2(-1.,1.)),h.z),f);',
          'float r=heightMix(vec4(h.y,heightTexel(a+vec2(2.,0.)),h.w,heightTexel(a+vec2(2.,1.))),f);',
          'float u=heightMix(vec4(heightTexel(a-vec2(0.,1.)),heightTexel(a+vec2(1.,-1.)),h.x,h.y),f);',
          'float b=heightMix(vec4(h.z,h.w,heightTexel(a+vec2(0.,2.)),heightTexel(a+vec2(1.,2.))),f);'
        ].join(''),
        'vec2 raw=vec2(r-l,b-u);float lap=l+r+u+b-4.*c;',
        'float mask=smoothstep(.0005,.0035,length(raw)+abs(lap)*.35);',
        'if(mask<.001){gl_FragColor=vec4(0.);return;}',
        'vec2 g=raw/(1.+1.6*length(raw));',
        'vec2 offset=54.*g;',
        'vec2 imageUv=((p*uSize+offset)-uCover.xy)/uCover.zw;',
        'vec3 color=texture2D(uBackground,vec2(imageUv.x,1.-imageUv.y)).rgb;',
        'vec3 normal=normalize(vec3(-g*4.,1.));vec3 halfLight=normalize(vec3(-.36,-.93,2.8));',
        'float spec=pow(max(dot(normal,halfLight),0.),28.)-pow(halfLight.z,28.);',
        'float light=dot(g,vec2(.36,.93))*.95-lap*.48+spec*.22;',
        'color=mix(color,light>0.?vec3(.925,.965,1.):vec3(.055,.11,.21),clamp(abs(light),0.,light>0.?.42:.28));',
        'gl_FragColor=vec4(color*mask,mask);}'
      ].join('\n'));
      program = gl.createProgram();
      gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
      gl.deleteShader(vs); gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      var attribute = gl.getAttribLocation(program, 'aPosition');
      gl.enableVertexAttribArray(attribute); gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
      ['uBackground', 'uHeight', 'uGrid', 'uSize', 'uCover'].forEach(function (name) { uniforms[name] = gl.getUniformLocation(program, name); });
      function texture(unit, filter) {
        var tex = gl.createTexture(); gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
        return tex;
      }
      backgroundTexture = texture(gl.TEXTURE0, gl.LINEAR); heightTexture = texture(gl.TEXTURE1, floatHeights ? gl.LINEAR : gl.NEAREST);
      gl.uniform1i(uniforms.uBackground, 0); gl.uniform1i(uniforms.uHeight, 1);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
      if (allocateHeightTexture() && sourceImage) uploadBackground(sourceImage);
    } catch (error) {
      failedReason = String(error && error.message || error);
      imageReady = false;
      canvas.style.visibility = 'hidden';
      if (gl) { try { gl.getExtension('WEBGL_lose_context').loseContext(); } catch (_) {} }
      gl = null;
    }
    syncStats();
  }

  function allocateHeightTexture() {
    heightTextureReady = false;
    if (!gl || !h1) return false;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, heightTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, floatHeights ? gl.LUMINANCE : gl.RGBA, SW, SH, 0,
      floatHeights ? gl.LUMINANCE : gl.RGBA, floatHeights ? gl.FLOAT : gl.UNSIGNED_BYTE, floatHeights ? h1 : heightBytes);
    heightTextureReady = textureUploadSucceeded();
    return heightTextureReady;
  }

  function textureUploadSucceeded() {
    var error = gl.getError();
    if (error === gl.NO_ERROR) return true;
    imageReady = false;
    failedReason = 'WebGL texture upload failed (0x' + error.toString(16) + '); original DOM cover retained';
    canvas.style.visibility = 'hidden';
    clearWater(); syncStats();
    return false;
  }

  function uploadBackground(image) {
    if (!gl || !heightTextureReady || destroyed) return;
    try {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, backgroundTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      var maximum = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      var input = image;
      if (image.naturalWidth > maximum || image.naturalHeight > maximum) {
        var scale = maximum / Math.max(image.naturalWidth, image.naturalHeight);
        input = document.createElement('canvas'); input.width = Math.round(image.naturalWidth * scale); input.height = Math.round(image.naturalHeight * scale);
        input.getContext('2d').drawImage(image, 0, 0, input.width, input.height);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, input);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      if (!textureUploadSucceeded()) return;
      gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT);
      imageReady = true; failedReason = ''; canvas.style.visibility = '';
      updateCover();
      if (canRun()) { scheduleSpawns(); kick(); }
    } catch (error) {
      imageReady = false; failedReason = 'Image texture unavailable: ' + String(error && error.message || error); canvas.style.visibility = 'hidden'; clearWater();
    }
    syncStats();
  }

  function updateCover() {
    if (!sourceImage) return;
    var imageRect = imageElement ? imageElement.getBoundingClientRect() : null;
    var rootRect = header.getBoundingClientRect();
    var boxW = imageRect && imageRect.width > 1 ? imageRect.width : W;
    var boxH = imageRect && imageRect.height > 1 ? imageRect.height : H;
    var scale = Math.max(boxW / sourceImage.naturalWidth, boxH / sourceImage.naturalHeight);
    var imageW = sourceImage.naturalWidth * scale, imageH = sourceImage.naturalHeight * scale;
    var posX = .5, posY = .5;
    if (imageElement) {
      var position = getComputedStyle(imageElement).objectPosition.split(/\s+/);
      if (/%$/.test(position[0])) posX = parseFloat(position[0]) / 100;
      if (/%$/.test(position[1])) posY = parseFloat(position[1]) / 100;
    }
    cover = [(imageRect ? imageRect.left - rootRect.left : 0) + (boxW - imageW) * posX,
      (imageRect ? imageRect.top - rootRect.top : 0) + (boxH - imageH) * posY, imageW, imageH];
  }

  function observeSource() {
    if (!sourceObserver) return;
    sourceObserver.disconnect();
    sourceObserver.observe(header, { childList: true, subtree: true });
    if (imageElement) sourceObserver.observe(imageElement, { attributes: true, attributeFilter: ['src', 'srcset', 'style'] });
  }

  function syncSource() {
    if (destroyed) return;
    var nextElement = header.querySelector('img#header-cover') || header.querySelector('img');
    if (imageElement !== nextElement) { imageElement = nextElement; observeSource(); }
    var configured = notionConfig();
    var raw = configured && configured.HOME_BANNER_IMAGE;
    var next = imageElement && (imageElement.getAttribute('src') || imageElement.currentSrc || imageElement.src);
    if (!next && typeof raw === 'string') next = raw.trim();
    if (!next || next === sourceUrl) { updateCover(); return; }
    sourceUrl = next; imageReady = false; sourceImage = null; canvas.style.visibility = 'hidden'; clearWater();
    var generation = ++imageGeneration;
    var image = new Image(); image.crossOrigin = 'anonymous'; image.decoding = 'async';
    image.onload = function () {
      if (destroyed || generation !== imageGeneration) return;
      sourceImage = image;
      if (!gl && !isReduced()) setupGL();
      else if (gl) uploadBackground(image);
    };
    image.onerror = function () {
      if (destroyed || generation !== imageGeneration) return;
      failedReason = 'CORS or image request failed; original DOM cover retained'; imageReady = false; canvas.style.visibility = 'hidden'; clearWater(); syncStats();
    };
    image.src = next;
  }

  function resize() {
    if (destroyed) return;
    var rect = header.getBoundingClientRect();
    var width = Math.max(1, Math.round(rect.width)), height = Math.max(1, Math.round(rect.height));
    var nextMobile = isMobileViewport();
    if (W === width && H === height && mobile === nextMobile && h1) { updateCover(); return; }
    mobile = nextMobile; nextFrameAt = null;
    pausePetals();
    floaters.forEach(settlePetal);
    falling.length = floaters.length = 0;
    pointerPending = pointerLast = null;
    particleLayer.textContent = '';
    W = width; H = height;
    while (settledPetals.length > petalCapacity()) settledPetals.shift().node.remove();
    settledPetals.forEach(function (p) {
      p.waveX = p.waveY = 0;
      placeSettledPetal(p);
    });
    var scale = Math.min(1, Math.sqrt((mobile ? 300000 : 720000) / (W * H)));
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    SW = Math.max(64, Math.min(520, Math.round(W / 4.5)));
    cell = W / SW; SH = Math.max(32, Math.round(H / cell));
    h1 = new Float32Array(SW * SH); h2 = new Float32Array(SW * SH); damping = new Float32Array(SW * SH);
    heightBytes = floatHeights ? null : new Uint8Array(SW * SH * 4);
    var band = Math.max(8, Math.round(SW * .035));
    for (var y = 0; y < SH; y++) for (var x = 0; x < SW; x++) {
      var i = y * SW + x, edge = Math.min(x, y, SW - 1 - x, SH - 1 - y), t = edge >= band ? 0 : 1 - edge / band;
      damping[i] = .992 * (1 - .30 * t * t);
    }
    pending.length = 0; waves.length = 0; calm = true; energy = velocityEnergy = 0; accumulator = 0;
    if (gl) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (allocateHeightTexture() && sourceImage && !imageReady) uploadBackground(sourceImage);
      gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT);
    }
    updateCover(); schedulePetals(); syncStats();
  }

  function hat(cx, cy, amplitude, radiusCss) {
    var px = cx / W * SW, py = cy / H * SH, radius = radiusCss / cell, r2 = radius * radius;
    var x0 = Math.max(1, Math.floor(px - radius)), x1 = Math.min(SW - 2, Math.ceil(px + radius));
    var y0 = Math.max(1, Math.floor(py - radius)), y1 = Math.min(SH - 2, Math.ceil(py + radius));
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var dx = x - px, dy = y - py, q = (dx * dx + dy * dy) / r2;
      if (q >= 1) continue;
      var u = 1 - q, v = amplitude * u * u * (1 - 4 * q), i = y * SW + x;
      h1[i] += v; h2[i] += v;
    }
    calm = false;
  }

  function dip(cx, cy, ux, uy, amplitude, radiusCss) {
    var px = cx / W * SW, py = cy / H * SH, radius = radiusCss / cell, r2 = radius * radius;
    var x0 = Math.max(1, Math.floor(px - radius)), x1 = Math.min(SW - 2, Math.ceil(px + radius));
    var y0 = Math.max(1, Math.floor(py - radius)), y1 = Math.min(SH - 2, Math.ceil(py + radius));
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var dx = x - px, dy = y - py, q = (dx * dx + dy * dy) / r2;
      if (q >= 1) continue;
      var u = 1 - q, v = amplitude * u * u * (dx * ux + dy * uy) / radius * 2.6, i = y * SW + x;
      h1[i] += v; h2[i] += v;
    }
    calm = false;
  }

  function trackWave(x0, y0, x1, y1) {
    waves.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), age: 0 });
    if (waves.length > 8) {
      var old = waves.shift(), next = waves[0];
      next.x0 = Math.min(old.x0, next.x0); next.y0 = Math.min(old.y0, next.y0);
      next.x1 = Math.max(old.x1, next.x1); next.y1 = Math.max(old.y1, next.y1);
      next.age = Math.max(old.age, next.age);
    }
  }

  function emit(delay, x, y, amplitude, radiusGrid) {
    pending.push({ at: simTime + delay, x: x, y: y, a: amplitude / 4, r: radiusGrid * cell, n: 4 });
  }

  function impact(x, y, strength, kind) {
    lastImpact = { x: +x.toFixed(2), y: +y.toFixed(2), strength: +strength.toFixed(3), kind: kind, at: +simTime.toFixed(3) };
    if (gl && imageReady) {
      if (kind === 'petal') {
        emit(0, x, y, -.65 * strength, 3.2);
        emit(.24, x, y, .15 * strength, 3.0);
      } else if (kind === 'click') {
        emit(0, x, y, -.90, 5.6);
        emit(.22, x, y, .36, 4.8);
      } else {
        emit(0, x, y, -1.05 * strength, 5 + 1.2 * strength);
        emit(.19, x, y, .68 * strength, 4.6 + strength);
        emit(.40, x, y, -.34 * strength, 4.4 + .8 * strength);
      }
      trackWave(x, y, x, y);
      calm = false;
    }
    kick();
  }

  function stepWater() {
    var a = h1, b = h2, d = damping, w = SW, hh = SH, sum = 0, velocity = 0;
    for (var y = 1; y < hh - 1; y++) {
      var i = y * w + 1;
      for (var x = 1; x < w - 1; x++, i++) {
        var c = a[i];
        var lap = (a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) * .6666667 +
          (a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1]) * .1666667 - c * 3.3333333;
        var n = c + ((c - b[i]) + lap * .30) * d[i];
        if (n * n < 1e-18) n = 0;
        var v = n - c; sum += n * n; velocity += v * v; b[i] = n;
      }
    }
    h1 = b; h2 = a; fixedSteps++;
    energy = sum / (w * hh); velocityEnergy = velocity / (w * hh);
    if (energy < 4e-9 && velocityEnergy < 2e-9 && !pending.length) {
      calm = true; h1.fill(0); h2.fill(0); waves.length = 0;
    }
  }

  function renderWater(ts) {
    if (!gl || !imageReady || destroyed) return;
    recentDraws.push(ts);
    while (recentDraws.length && ts - recentDraws[0] > 1000) recentDraws.shift();
    gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT);
    if (calm) { drawCount++; return; }
    var heights = h1, bytes = heightBytes;
    if (!floatHeights) {
      for (var i = 0, length = heights.length; i < length; i++) {
        var value = heights[i] / MAX_HEIGHT + .5, k = i * 4;
        var encoded = value <= 0 ? 0 : value >= 1 ? 65535 : (value * 65535 + .5) | 0;
        bytes[k] = encoded >>> 8; bytes[k + 1] = encoded & 255;
      }
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, heightTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SW, SH, floatHeights ? gl.LUMINANCE : gl.RGBA,
      floatHeights ? gl.FLOAT : gl.UNSIGNED_BYTE, floatHeights ? heights : heightBytes); textureUploads++;
    gl.useProgram(program); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.uGrid, SW, SH); gl.uniform2f(uniforms.uSize, W, H); gl.uniform4f(uniforms.uCover, cover[0], cover[1], cover[2], cover[3]);
    var minX = W, minY = H, maxX = 0, maxY = 0, propagation = cell * Math.sqrt(.30) / STEP;
    waves.forEach(function (wave) { var r = wave.age * propagation + Math.max(76, cell * 10); minX = Math.min(minX, wave.x0 - r); maxX = Math.max(maxX, wave.x1 + r); minY = Math.min(minY, wave.y0 - r); maxY = Math.max(maxY, wave.y1 + r); });
    if (waves.length) {
      var x0 = Math.max(0, Math.floor(minX * canvas.width / W)), x1 = Math.min(canvas.width, Math.ceil(maxX * canvas.width / W));
      var y0 = Math.max(0, Math.floor((H - maxY) * canvas.height / H)), y1 = Math.min(canvas.height, Math.ceil((H - minY) * canvas.height / H));
      gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
    }
    gl.drawArrays(gl.TRIANGLES, 0, 6); gl.disable(gl.SCISSOR_TEST); drawCount++;
  }

  function landing() {
    for (var i = 0; i < 5; i++) {
      var x = rand(W * .1, W * .9), y = rand(H * .18, H * .86);
      if (Math.abs(x - W * .5) > W * .18 || Math.abs(y - H * .47) > H * .18) return { x: x, y: y };
    }
    return { x: W * .25, y: H * .55 };
  }

  var petalShapes = [
    'M15 38C8 33 4 24 7 14C9 7 12 2 15 4L17 7L20 4C25 6 27 14 24 24C22 31 18 36 15 38Z',
    'M10 36C5 29 6 20 11 12C15 5 21 2 24 5C21 7 21 9 23 11C27 20 20 32 10 36Z',
    'M18 37C11 35 5 27 5 19C5 11 10 5 15 4L17 8L21 5C26 12 27 23 23 31C22 34 20 36 18 37Z',
    'M8 34C7 24 11 16 18 10C22 6 26 5 27 8C24 9 23 11 24 14C25 23 18 32 8 34Z',
    'M18 37C9 32 6 23 9 15C12 8 16 5 20 4L20 8L24 7C27 17 25 28 18 37Z'
  ];
  var petalColors = ['#fffef7', '#fffdf6', '#fffaf0', '#f9f5ef', '#fff7f6', '#fdf9f4', '#f4dade', '#efd0d8', '#f0c9ce'];
  var settledLayer = document.createElementNS(SVG_NS, 'svg');
  settledLayer.setAttribute('class', 'lg3-settled-petals');
  settledLayer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
  settledLayer.innerHTML = '<defs>' + petalShapes.map(function (path, i) {
    return '<symbol id="lg3-petal-shape-' + i + '" viewBox="0 0 32 40" preserveAspectRatio="none">' +
      '<path d="' + path + '" stroke="#a16776" stroke-width=".65" stroke-opacity=".42"/>' +
      '<path d="M17 34C13 25 14 16 18 9C14 19 15 27 17 34Z" fill="#fff8f5" opacity=".34"/></symbol>';
  }).join('') + '</defs>';
  stage.insertBefore(settledLayer, particleLayer);

  function petalCapacity() { return mobile ? 60 : 120; }

  function petalSize(fraction) {
    return mobile ? 10 + 6 * fraction : 13 + 9 * fraction;
  }

  function stylePetalUse(use, p) {
    use.setAttribute('href', '#lg3-petal-shape-' + p.shape);
    use.setAttribute('fill', p.color);
  }

  function petalNode(p) {
    var node = document.createElementNS(SVG_NS, 'svg');
    node.setAttribute('class', 'lg3-moving-petal');
    node.setAttribute('width', p.size); node.setAttribute('height', p.size * p.aspect);
    node.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none;transform-origin:center;opacity:0;';
    var use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('width', '100%'); use.setAttribute('height', '100%');
    stylePetalUse(use, p);
    node.appendChild(use);
    return node;
  }

  function placeSettledPetal(p) {
    var size = petalSize(p.sizeFraction), height = size * p.aspect;
    p.node.setAttribute('x', -size / 2); p.node.setAttribute('y', -height / 2);
    p.node.setAttribute('width', size); p.node.setAttribute('height', height);
    positionSettledPetal(p);
  }

  function positionSettledPetal(p) {
    p.angle = surfaceAngle(p);
    p.node.setAttribute('transform', 'translate(' + (p.u * W).toFixed(2) + ' ' + (p.v * H).toFixed(2) + ') rotate(' + p.angle.toFixed(2) + ') scale(' + p.flip + ' ' + surfaceTilt(p).toFixed(3) + ')');
  }

  function surfaceAngle(p) { return p.rotation + .65 * (p.waveX - p.waveY); }
  function surfaceTilt(p) { return p.restTilt + .006 * (p.waveX + p.waveY); }

  function pausePetals() {
    if (petalMotion.timer) clearTimeout(petalMotion.timer);
    petalMotion.timer = 0; petalMotion.lastAt = null;
  }

  function schedulePetals() {
    if (petalMotion.timer || !canRun() || !(settledPetals.length || floaters.length)) return;
    if (petalMotion.lastAt === null) petalMotion.lastAt = performance.now();
    petalMotion.timer = setTimeout(function () {
      petalMotion.timer = 0;
      if (!canRun()) { petalMotion.lastAt = null; return; }
      var now = performance.now(), floating = floaters.length;
      updateSurfacePetals(Math.min(.13, (now - petalMotion.lastAt) / 1000));
      petalMotion.lastAt = now;
      schedulePetals();
      if (floaters.length !== floating) syncStats();
    }, 1000 / waterFpsCap());
  }

  function updateSurfacePetals(dt) {
    petalMotion.time += dt;
    petalMotion.updates++;
    var phase = petalMotion.time * .21, blend = 1 - Math.exp(-dt * 6.4);
    for (var i = 0; i < settledPetals.length; i++) {
      driftPetal(settledPetals[i], dt, phase, blend);
      positionSettledPetal(settledPetals[i]);
    }
    for (var f = floaters.length - 1; f >= 0; f--) {
      var p = floaters[f];
      driftPetal(p, dt, phase, blend);
      p.x = p.u * W; p.y = p.v * H; p.age += dt;
      if (p.age > p.life) { settlePetal(p); floaters.splice(f, 1); continue; }
      positionPetal(p, p.x, p.y, 1, surfaceTilt(p), surfaceAngle(p));
    }
  }

  function driftPetal(p, dt, phase, blend) {
    var slopeX = 0, slopeY = 0, verticalSpeed = 0;
    var ix = Math.floor(p.u * SW), iy = Math.floor(p.v * SH), index = iy * SW + ix;
    if (!calm && ix > 0 && iy > 0 && ix < SW - 1 && iy < SH - 1) {
      slopeX = h1[index + 1] - h1[index - 1];
      slopeY = h1[index + SW] - h1[index - SW];
      verticalSpeed = h1[index] - h2[index];
    }
    var slope = Math.hypot(slopeX, slopeY);
    // Height change times slope estimates the wave's direction of travel.
    var gain = -1100 - verticalSpeed * 1100000;
    var limit = slope ? (mobile ? 22 : 28) / slope : 0;
    gain = Math.max(-limit, Math.min(limit, gain));
    p.waveX += (slopeX * gain - p.waveX) * blend;
    p.waveY += (slopeY * gain - p.waveY) * blend;
    var waveSpeed = Math.hypot(p.waveX, p.waveY);
    p.waveTravel += waveSpeed * dt;
    petalMotion.peakWaveSpeed = Math.max(petalMotion.peakWaveSpeed, waveSpeed);
    var direction = phase * .65 + .90 * Math.sin(phase + p.u * 6.6 + p.v * 4.2) + .55 * Math.cos(p.v * 6.5 - phase * .73) + .22 * Math.sin(p.phase + phase * .65);
    var speed = (9 + .90 * Math.sin(phase * .85 - p.v * 8 + p.u * 5) + 1.45 * Math.cos(phase * 1.2 + p.phase)) * (mobile ? .88 : 1);
    var flowX = Math.cos(direction) * speed, flowY = Math.sin(direction) * speed;
    // Turn the current back inside before petals reach the visible perimeter.
    flowX += 16 * (Math.max(0, 1 - p.u / .08) - Math.max(0, 1 - (1 - p.u) / .08));
    flowY += 16 * (Math.max(0, 1 - p.v / .08) - Math.max(0, 1 - (1 - p.v) / .08));
    p.u = Math.max(0, Math.min(1, p.u + (flowX + p.waveX) * dt / W));
    p.v = Math.max(0, Math.min(1, p.v + (flowY + p.waveY) * dt / H));
    p.rotation += (3.7 * Math.sin(phase + p.phase) + .20 * (p.waveX - p.waveY)) * dt;
  }

  function settlePetal(p) {
    p.node.remove();
    p.node = settledPetals.length >= petalCapacity() ? settledPetals.shift().node : document.createElementNS(SVG_NS, 'use');
    p.id = ++petalMotion.nextId;
    p.node.setAttribute('opacity', '.9');
    stylePetalUse(p.node, p);
    placeSettledPetal(p);
    settledLayer.appendChild(p.node);
    settledPetals.push(p);
  }

  function positionPetal(p, x, y, scale, tilt, angle) {
    p.node.style.transform = 'translate3d(' + (x - p.size * .5).toFixed(2) + 'px,' + (y - p.size * p.aspect * .5).toFixed(2) + 'px,0) rotate(' + (angle ?? p.rotation).toFixed(2) + 'deg) scale(' + (scale * p.flip).toFixed(3) + ',' + (scale * tilt).toFixed(3) + ')';
  }

  function spawnPetal(x, y) {
    if (!canRun() || falling.length >= (weatherPetals === 'blizzard' ? 10 : 4) || floaters.length >= (weatherPetals === 'blizzard' ? 8 : 4)) return false;
    var point = typeof x === 'number' && typeof y === 'number' ? { x: x, y: y } : landing();
    var sizeFraction = Math.random();
    var p = {
      type: 'petal', x: point.x, y: point.y, z: 1, vz: .10, age: 0,
      sizeFraction: sizeFraction, size: petalSize(sizeFraction), aspect: rand(.90, 1.24),
      shape: Math.floor(rand(0, petalShapes.length)), color: petalColors[Math.floor(rand(0, petalColors.length))],
      flip: Math.random() < .5 ? -1 : 1, restTilt: rand(.79, .98), rotation: rand(-180, 180), spin: rand(-42, 42),
      phase: rand(0, Math.PI * 2), strength: rand(.14, .28)
    };
    p.node = petalNode(p);
    particleLayer.appendChild(p.node);
    falling.push(p);
    kick();
    return true;
  }

  function spawnDrop(x, y) {
    if (!canRun() || falling.length >= 4) return false;
    var rect = header.getBoundingClientRect(), visibleTop = Math.max(0, -rect.top), visibleBottom = Math.min(H, window.innerHeight - rect.top);
    var visibleHeight = visibleBottom - visibleTop;
    if (visibleHeight < 70) return false;
    var p = typeof x === 'number' && typeof y === 'number' ? { x: x, y: y } : {
      x: rand(W * .14, W * .86), y: rand(visibleTop + visibleHeight * .34, visibleBottom - visibleHeight * .08)
    };
    var node = document.createElement('div');
    var drizzle = weatherRain === 'drizzle';
    var width = drizzle ? rand(.9, 1.5) : rand(2.4, 3.2), coreWidth = drizzle ? .65 : rand(1.0, 1.4), duration = drizzle ? rand(.40, .58) : rand(.62, .80), vx = drizzle ? rand(15, 40) : rand(-10, 16);
    var y0 = Math.max(visibleTop + 18, p.y - H * rand(.32, .48));
    node.style.cssText = 'position:absolute;left:0;top:0;width:' + width.toFixed(2) + 'px;height:64px;border-radius:50%;background:linear-gradient(to bottom,rgba(14,30,66,0),rgba(14,30,66,.20) 50%,rgba(14,30,66,.50));pointer-events:none;transform-origin:50% 100%;opacity:0;';
    node.innerHTML = '<span style="position:absolute;bottom:0;left:50%;width:' + coreWidth.toFixed(2) + 'px;height:100%;transform:translateX(-50%);border-radius:50%;background:linear-gradient(to bottom,rgba(214,230,250,0),rgba(218,232,251,.50) 50%,rgba(246,251,255,.97));"></span>';
    particleLayer.appendChild(node);
    falling.push({ type: 'drop', node: node, x: p.x, y: p.y, x0: p.x - vx * duration, y0: y0, duration: duration, age: 0, width: width, strength: drizzle ? rand(.22, .48) : rand(.8, 1.5) });
    rainSpawnCount++; lastRainSpawnAt = performance.now();
    kick();
    return true;
  }

  function recordAutomaticSpawn(kind) {
    var clock = spawnClocks[kind];
    clock.count++; clock.lastSpawnAt = performance.now(); clock.recentSpawns.push(clock.lastSpawnAt);
    if (clock.recentSpawns.length > 12) clock.recentSpawns.shift();
  }

  function scheduleRainCluster() {
    if (rainCluster.timer || !rainCluster.remaining || !canRun() || !autoEvents || !cadenceRange('rain')[0]) return;
    rainCluster.timer = setTimeout(function () {
      rainCluster.timer = 0;
      if (!canRun() || !autoEvents) { rainCluster.remaining = 0; syncStats(); return; }
      var x = Math.max(W * .04, Math.min(W * .96, rainCluster.x + rand(-W * .11, W * .11)));
      var rect = header.getBoundingClientRect(), top = Math.max(0, -rect.top), bottom = Math.min(H, window.innerHeight - rect.top);
      var y = Math.max(top + (bottom - top) * .34, Math.min(bottom - (bottom - top) * .08, rainCluster.y + rand(-H * .11, H * .11)));
      rainCluster.remaining--;
      if (spawnDrop(x, y)) recordAutomaticSpawn('rain'); else rainCluster.skipped++;
      scheduleRainCluster(); syncStats();
    }, rand(110, 260));
  }

  function updateParticles(dt) {
    for (var i = falling.length - 1; i >= 0; i--) {
      var p = falling[i]; p.age += dt;
      if (p.type === 'drop') {
        var progress = p.age / p.duration;
        if (progress >= 1) {
          rainImpactCount++; lastRainImpactAt = performance.now();
          impact(p.x, p.y, p.strength, 'drop'); p.node.remove(); falling.splice(i, 1); continue;
        }
        var fall = p.y - p.y0, ease = progress * (.3 + .7 * progress);
        var dropX = p.x0 + (p.x - p.x0) * progress, dropY = p.y0 + fall * ease;
        var vy = fall * (.3 + 1.4 * progress) / p.duration, vx = (p.x - p.x0) / p.duration;
        var length = Math.max(14, Math.min(54, vy * .05));
        p.node.style.transform = 'translate3d(' + (dropX - p.width * .5).toFixed(2) + 'px,' + (dropY - 64).toFixed(2) + 'px,0) rotate(' + (-Math.atan2(vx, vy) * 180 / Math.PI).toFixed(2) + 'deg) scaleY(' + (length / 64).toFixed(3) + ')';
        p.node.style.opacity = String(Math.min(1, progress * 5));
        continue;
      }
      p.vz = Math.min(.68, p.vz + .46 * dt); p.z -= p.vz * dt;
      if (p.z <= 0) {
        p.z = 0;
        impact(p.x, p.y, p.strength, 'petal');
        falling.splice(i, 1);
        p.age = 0; p.life = rand(.7, 1.1);
        p.u = p.x / W; p.v = p.y / H;
        p.waveX = p.waveY = p.waveTravel = 0;
        positionPetal(p, p.x, p.y, 1, p.restTilt);
        p.node.style.opacity = '.9';
        floaters.push(p);
        if (floaters.length > 4) settlePetal(floaters.shift());
        schedulePetals();
        continue;
      }
      p.rotation += p.spin * dt;
      var px = p.x + Math.sin(p.age * 2.1 + p.phase) * 10 * p.z;
      var py = p.y + Math.cos(p.age * 1.65 + p.phase) * 5 * p.z;
      var scale = 1 + p.z * .08, tilt = .32 + Math.abs(Math.cos(p.age * 2 + p.phase)) * .65;
      positionPetal(p, px, py, scale, tilt);
      p.node.style.opacity = String(Math.min(.92, p.age * 2));
    }
  }

  function stop(clear) {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    nextFrameAt = null;
    recentDraws.length = 0;
    pauseSpawns();
    pointerPending = pointerLast = null;
    lastTs = 0; accumulator = 0;
    pausePetals();
    if (clear) {
      if (destroyed) settledPetals.length = 0;
      else floaters.forEach(settlePetal);
      falling.length = floaters.length = 0;
      particleLayer.textContent = ''; clearWater();
      if (gl) { gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT); }
    }
    syncStats();
  }

  function clearWater() {
    pending.length = waves.length = 0; calm = true; energy = velocityEnergy = 0; accumulator = 0;
    pointerPending = pointerLast = null;
    if (h1) h1.fill(0);
    if (h2) h2.fill(0);
    if (!active()) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      nextFrameAt = null;
      lastTs = 0;
    }
  }

  function pauseSpawns() {
    pauseSpawn('rain');
    pauseSpawn('petal');
  }

  function pauseSpawn(kind) {
    var now = performance.now();
    if (kind === 'rain') {
      if (rainCluster.timer) { clearTimeout(rainCluster.timer); rainCluster.timer = 0; }
      rainCluster.remaining = 0;
    }
    var clock = spawnClocks[kind];
    if (!clock.timer) return;
    clock.remaining = Math.max(0, clock.dueAt - now);
    clearTimeout(clock.timer); clock.timer = 0; clock.dueAt = 0;
  }

  function scheduleSpawn(kind) {
    var clock = spawnClocks[kind];
    if (!canRun() || !autoEvents || clock.timer || !cadenceRange(kind)[0]) return;
    clock.delay = clock.remaining;
    clock.dueAt = performance.now() + clock.delay;
    clock.timer = setTimeout(function () {
      clock.timer = 0; clock.dueAt = 0;
      var range = cadenceRange(kind);
      clock.remaining = rand(range[0], range[1]);
      if (!canRun() || !autoEvents) { syncStats(); return; }
      clock.events++;
      if (kind === 'rain' ? spawnDrop() : spawnPetal()) {
        recordAutomaticSpawn(kind);
        if (kind === 'petal' && weatherPetals === 'blizzard') {
          for (var burst = 0; burst < (mobile ? 1 : 2); burst++) if (spawnPetal()) recordAutomaticSpawn(kind);
        }
        if (kind === 'rain' && !rainCluster.remaining && Math.random() < (mobile ? .12 : .18)) {
          var drop = falling[falling.length - 1];
          rainCluster.remaining = 1 + Math.floor(rand(0, 3)); rainCluster.x = drop.x; rainCluster.y = drop.y; rainCluster.count++;
          scheduleRainCluster();
        }
      } else clock.skipped++;
      scheduleSpawn(kind); syncStats();
    }, clock.delay);
  }

  function scheduleSpawns() {
    scheduleSpawn('rain'); scheduleSpawn('petal');
    syncStats();
  }

  function active() { return !calm || pending.length || falling.length || pointerPending; }
  function kick() {
    if (!canRun() || inTick || rafId || !active()) return;
    rafId = requestAnimationFrame(tick);
  }
  function tick(ts) {
    rafId = 0;
    if (!canRun() || !active()) { lastTs = 0; nextFrameAt = null; syncStats(); return; }
    // Follow display refresh, keeping the target phase rather than adding a timer to each frame.
    if (nextFrameAt !== null && ts + 1 < nextFrameAt) { rafId = requestAnimationFrame(tick); return; }
    var frameMs = 1000 / waterFpsCap();
    if (nextFrameAt === null || ts - nextFrameAt >= frameMs) nextFrameAt = ts;
    nextFrameAt += frameMs;
    inTick = true;
    var start = performance.now(), dt = lastTs ? Math.min(.1, (ts - lastTs) / 1000) : STEP;
    lastTs = ts;
    flushPointerWake();
    updateParticles(dt);
    var hadWaves = !calm;
    if (!calm || pending.length) {
      accumulator = Math.min(.1, accumulator + dt);
      for (var count = 0; accumulator >= STEP && count < 6; count++) {
        accumulator -= STEP; simTime += STEP;
        for (var p = pending.length - 1; p >= 0; p--) {
          var item = pending[p];
          if (item.at <= simTime) { hat(item.x, item.y, item.a, item.r); if (--item.n <= 0) pending.splice(p, 1); }
        }
        if (!calm) stepWater();
      }
      waves.forEach(function (wave) { wave.age += dt; });
    }
    if (hadWaves || !calm) renderWater(ts);
    var elapsed = performance.now() - start;
    tickCount++; totalTickMs += elapsed; maxTickMs = Math.max(maxTickMs, elapsed); recentTicks.push(performance.now());
    inTick = false;
    if (active()) kick();
    else { lastTs = 0; nextFrameAt = null; syncStats(); }
  }

  function resume() {
    if (!canRun()) { stop(false); return; }
    if (!gl) setupGL();
    schedulePetals(); scheduleSpawns(); kick(); syncStats();
  }
  function onVisibility() { if (canRun()) resume(); else stop(false); }
  function isControl(target) {
    return !!(target && target.closest && target.closest('a,button,input,textarea,select,[role="button"],[contenteditable],.glassmorphism,.lg2-glass-cta,#sticky-nav'));
  }
  function resetPointer() { pointerPending = pointerLast = null; }
  function onPointerMove(event) {
    if (!canRun() || !gl || !imageReady || event.pointerType === 'touch' || !finePointer || !finePointer.matches || isControl(event.target)) {
      resetPointer(); return;
    }
    var point = { x: event.clientX, y: event.clientY, t: performance.now(), pressed: !!(event.buttons & 1) };
    if (!pointerLast) { pointerLast = point; return; }
    var dx = point.x - pointerLast.x, dy = point.y - pointerLast.y;
    if (dx * dx + dy * dy < 9) return;
    pointerPending = point; kick();
  }
  function flushPointerWake() {
    if (!pointerPending || !pointerLast || !canRun() || !gl || !imageReady || !finePointer || !finePointer.matches) { pointerPending = null; return; }
    var point = pointerPending, previous = pointerLast;
    pointerPending = null; pointerLast = point;
    var rect = header.getBoundingClientRect();
    var x0 = previous.x - rect.left, y0 = previous.y - rect.top, x1 = point.x - rect.left, y1 = point.y - rect.top;
    if (x0 < 0 || y0 < 0 || x1 < 0 || y1 < 0 || x0 > W || x1 > W || y0 > H || y1 > H) return;
    var dx = x1 - x0, dy = y1 - y0, distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < 3 || distance > 180) return;
    var gridDistance = distance / cell, speed = gridDistance / Math.max(6, point.t - previous.t) * 1000;
    var gain = Math.min(1, .16 + speed / 170), count = Math.min(point.pressed ? 12 : 8, Math.ceil(gridDistance / 1.2));
    var ux = dx / distance, uy = dy / distance, amplitude = point.pressed ? .20 : .056;
    for (var sample = 1; sample <= count; sample++) {
      var x = x0 + dx * sample / count, y = y0 + dy * sample / count;
      var ix = Math.floor(x / W * SW), iy = Math.floor(y / H * SH), height = h1[iy * SW + ix] || 0;
      var strength = amplitude * gain / (1 + height * height * 5);
      dip(x, y, ux, uy, strength, cell * 5);
      hat(x, y, -strength, cell * 4.6);
    }
    pointerSamples += count;
    trackWave(x0, y0, x1, y1);
  }
  function onClick(event) {
    if (!canRun() || isControl(event.target)) return;
    var r = header.getBoundingClientRect(); impact(event.clientX - r.left, event.clientY - r.top, .90, 'click');
  }
  function onContextLost(event) { event.preventDefault(); heightTextureReady = false; imageReady = false; failedReason = 'WebGL context lost; original DOM cover retained'; canvas.style.visibility = 'hidden'; clearWater(); syncStats(); }
  function onContextRestored() {
    gl = null; program = null; backgroundTexture = null; heightTexture = null; buffer = null;
    if (canRun()) { setupGL(); resume(); }
  }

  resize();
  var initialRect = header.getBoundingClientRect();
  inView = initialRect.bottom > 0 && initialRect.top < window.innerHeight;
  if (!isReduced()) setupGL();
  syncSource();
  sourceObserver = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      if ((mutations[i].type === 'childList' && (!imageElement || !imageElement.isConnected)) || mutations[i].target === imageElement) { syncSource(); break; }
    }
  });
  observeSource();
  if (window.IntersectionObserver) {
    io = new IntersectionObserver(function (entries) {
      inView = !!(entries[0] && entries[0].isIntersecting);
      if (canRun()) resume(); else stop(false);
    }, { threshold: .01 }); io.observe(header);
  }
  if (window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(header); }
  document.addEventListener('visibilitychange', onVisibility);
  header.addEventListener('click', onClick, { passive: true });
  header.addEventListener('pointermove', onPointerMove, { passive: true });
  header.addEventListener('pointerleave', resetPointer, { passive: true });
  header.addEventListener('pointercancel', resetPointer, { passive: true });
  window.addEventListener('scroll', resetPointer, { passive: true });
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  if (canRun()) scheduleSpawns();

  cleanupFns.push(function () {
    destroyed = true; imageGeneration++; stop(true);
    if (io) io.disconnect(); if (ro) ro.disconnect(); if (sourceObserver) sourceObserver.disconnect();
    document.removeEventListener('visibilitychange', onVisibility); header.removeEventListener('click', onClick);
    header.removeEventListener('pointermove', onPointerMove); header.removeEventListener('pointerleave', resetPointer); header.removeEventListener('pointercancel', resetPointer);
    window.removeEventListener('scroll', resetPointer);
    canvas.removeEventListener('webglcontextlost', onContextLost); canvas.removeEventListener('webglcontextrestored', onContextRestored);
    if (gl) {
      gl.deleteTexture(backgroundTexture); gl.deleteTexture(heightTexture); gl.deleteBuffer(buffer); gl.deleteProgram(program);
      var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    }
    gl = null; sourceImage = null; imageReady = false; stage.remove(); syncStats();
  });
  return {
    resize: resize,
    syncStats: syncStats,
    spawnDrop: spawnDrop,
    spawnPetal: spawnPetal,
    setWaterFps: setWaterFps,
    setWeather: function (settings) {
      var rainChanged = weatherRain !== settings.rain || rainDensity !== settings.rainDensity || rainInterval !== settings.rainInterval;
      var petalChanged = weatherPetals !== settings.petals || petalDensity !== settings.petalDensity || petalInterval !== settings.petalInterval;
      var changed = rainChanged || petalChanged;
      var enabledChanged = weatherEnabled !== settings.enabled;
      if (rainChanged) pauseSpawn('rain');
      if (petalChanged) pauseSpawn('petal');
      weatherEnabled = settings.enabled;
      weatherRain = settings.rain; weatherPetals = settings.petals;
      rainDensity = settings.rainDensity; petalDensity = settings.petalDensity;
      rainInterval = settings.rainInterval; petalInterval = settings.petalInterval;
      setWaterFps(settings.fps);
      falling = falling.filter(function (particle) {
        var remove = particle.type === 'petal' ? weatherPetals === 'off' || !petalDensity : weatherRain === 'off' || !rainDensity;
        if (remove) particle.node.remove();
        return !remove;
      });
      if (weatherPetals === 'off' || !petalDensity) {
        pausePetals();
        floaters.concat(settledPetals).forEach(function (petal) { petal.node.remove(); });
        floaters.length = settledPetals.length = 0;
      }
      if (changed) ['rain', 'petal'].forEach(function (kind) {
        if (!(kind === 'rain' ? rainChanged : petalChanged)) return;
        var range = cadenceRange(kind);
        spawnClocks[kind].remaining = rand(range[0], range[1]);
      });
      if (!weatherEnabled) { stop(true); stage.style.visibility = 'hidden'; }
      else { stage.style.visibility = ''; if (changed || enabledChanged) resume(); }
      syncStats();
    },
    syncReduced: function () { if (isReduced()) stop(true); else resume(); },
    setAuto: function (value) {
      autoEvents = !!value;
      if (autoEvents) scheduleSpawns(); else pauseSpawns();
      syncStats();
    },
    debugState: function () {
      var maximumHeight = 0, maximumGradient = 0;
      for (var y = 1; y < SH - 1; y++) for (var x = 1; x < SW - 1; x++) {
        var i = y * SW + x, gx = h1[i + 1] - h1[i - 1], gy = h1[i + SW] - h1[i - SW];
        maximumHeight = Math.max(maximumHeight, Math.abs(h1[i]));
        maximumGradient = Math.max(maximumGradient, Math.sqrt(gx * gx + gy * gy));
      }
      var drawTimestamps = recentDraws.filter(function (t) { return performance.now() - t <= 1000; });
      return {
        textureReady: imageReady, heightTextureReady: heightTextureReady, sourceUrl: sourceUrl, width: W, height: H,
        grid: [SW, SH], render: [canvas.width, canvas.height], cover: cover.slice(),
        maxHeight: maximumHeight, maxGradient: maximumGradient,
        maxDisplacementPx: 54 * maximumGradient / (1 + 1.6 * maximumGradient),
        opticalModel: 'legacy-heightfield', opticalBackgroundTaps: 1, opticalDetailTaps: 0,
        heightSampling: floatHeights ? 'float32-linear' : 'rg16-manual-linear',
        heightTextureSamplesPerFragment: floatHeights ? 5 : 12,
        renderFpsCap: waterFpsCap(), requestedFps: previewFps ?? 'auto',
        recentRenderFps: drawTimestamps.length,
        frameIntervalsMs: drawTimestamps.slice(1).map(function (t, i) { return +(t - drawTimestamps[i]).toFixed(2); }),
        impact: lastImpact, drawCount: drawCount, simulationSteps: fixedSteps,
        calm: calm, pendingImpacts: pending.length, autoEvents: autoEvents, weatherEnabled: weatherEnabled, rainMode: weatherRain, petalMode: weatherPetals, petalColors: petalColors.slice(), cadence: cadenceSnapshot(),
        rainSpawns: rainSpawnCount, rainImpacts: rainImpactCount, lastRainSpawnAtMs: lastRainSpawnAt, lastRainImpactAtMs: lastRainImpactAt,
        rainTrails: falling.filter(function (p) { return p.type === 'drop'; }).map(function (p) { return { x: p.x, y: p.y, startX: p.x0, startY: p.y0, age: p.age, duration: p.duration, width: p.width }; }),
        petals: falling.concat(floaters).filter(function (p) { return p.type === 'petal'; }).map(function (p) { return { x: p.x, y: p.y, width: p.size, height: p.size * p.aspect, falling: p.z > 0 }; }),
        settledPetals: settledPetals.length, settledPetalCapacity: petalCapacity(),
        settledPetalNodes: settledLayer.childElementCount - 1,
        settledPetalMotion: {
          updates: petalMotion.updates, time: +petalMotion.time.toFixed(3), active: !!petalMotion.timer,
          peakWaveSpeed: +petalMotion.peakWaveSpeed.toFixed(3), maxHz: waterFpsCap(),
          sample: settledPetals.slice(0, 12).map(function (p) {
            return { id: p.id, x: +(p.u * W).toFixed(2), y: +(p.v * H).toFixed(2), rotation: +p.angle.toFixed(2), waveSpeed: +Math.hypot(p.waveX, p.waveY).toFixed(3), waveTravel: +p.waveTravel.toFixed(3) };
          })
        },
        pointerSamples: pointerSamples, pointerPending: !!pointerPending,
        activeRafCount: rafId ? 1 : 0, activeTimerCount: (petalMotion.timer ? 1 : 0) + (spawnClocks.rain.timer ? 1 : 0) + (spawnClocks.petal.timer ? 1 : 0) + (rainCluster.timer ? 1 : 0)
      };
    }
  };
}


  var CONTENT_BACKGROUND_BASE = 'https://gcore.jsdelivr.net/gh/cfx2020/image@e203c9c9ec1ed7feb3128c2df13051edc0e1ba23/blog/matery-v3/';

  function mountContentBackground(root, cleanupFns) {
    var wrapper = root.querySelector('main#wrapper');
    if (!wrapper) return null;
    var layer = document.createElement('div');
    layer.className = 'lg3-content-background';
    layer.setAttribute('aria-hidden', 'true');
    var viewport = document.createElement('div');
    viewport.className = 'lg3-content-viewport';
    layer.appendChild(viewport);
    wrapper.prepend(layer);
    var current = '', generation = 0, pending = null, image = null;

    function select() {
      var theme = document.documentElement.classList.contains('dark') ? 'night' : 'day';
      if (theme === current) return;
      current = theme;
      var token = ++generation;
      if (pending) pending.remove();
      var picture = document.createElement('picture');
      picture.className = 'lg3-content-picture';
      picture.style.visibility = 'hidden';
      var base = CONTENT_BACKGROUND_BASE + 'lower-' + theme;
      ['avif', 'webp'].forEach(function (format) {
        var source = document.createElement('source');
        source.type = 'image/' + format;
        // A wide scene cropped to a portrait viewport still needs its full width.
        source.sizes = '(orientation: portrait) 180vh, 100vw';
        source.srcset = base + '-960.' + format + ' 960w, ' + base + '.' + format + ' 2000w';
        picture.appendChild(source);
      });
      var nextImage = document.createElement('img');
      nextImage.alt = '';
      nextImage.decoding = 'async';
      nextImage.loading = 'lazy';
      nextImage.sizes = '(orientation: portrait) 180vh, 100vw';
      nextImage.srcset = base + '-960.jpg 960w, ' + base + '.jpg 2000w';
      nextImage.onload = function () {
        if (token !== generation) return;
        nextImage.onload = nextImage.onerror = null;
        if (image) image.remove();
        image = picture;
        pending = null;
        layer.dataset.theme = theme;
        picture.style.visibility = '';
      };
      nextImage.onerror = function () {
        if (token !== generation) return;
        picture.remove(); pending = null;
        // Preserve the last decoded image; retry on the next theme change.
      };
      nextImage.src = base + '.jpg';
      picture.appendChild(nextImage);
      pending = picture;
      viewport.appendChild(picture);
    }
    var observer = new MutationObserver(select);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    select();
    cleanupFns.push(function () {
      generation++;
      observer.disconnect();
      layer.remove();
    });
    return { debug: function () {
      var img = image && image.querySelector('img');
      return { theme: layer.dataset.theme || null, ready: !!img, source: img ? img.currentSrc : '',
        width: img ? img.naturalWidth : 0, height: img ? img.naturalHeight : 0 };
    } };
  }

function mountWeatherAtmosphere(root, options) {
  options = options || {};
  var settings = Object.assign({}, options.settings);
  var wrapper = root.querySelector('main#wrapper');
  var canvas = document.createElement('canvas');
  canvas.className = 'lg2-weather-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;';
  root.appendChild(canvas);
  var context = canvas.getContext('2d', { alpha: true });
  var particles = [];
  var width = 0, height = 0, ratio = 1, mobile = false;
  var contentTop = Infinity, contentBottom = -Infinity, clipTop = 0, clipBottom = 0;
  var frame = 0, lastDrawAt = null, nextDrawAt = null;
  var rainBudget = 0, petalBudget = 0, time = 0, reportAt = 0;
  var paused = false, destroyed = false, seeded = false;
  var frames = 0, rainSpawned = 0, petalsSpawned = 0, peakCount = 0;
  var coarse = window.matchMedia ? window.matchMedia('(pointer: coarse)') : null;
  var whiteColors = ['#fffdf7', '#fff9f4', '#f5f4ee', '#fffefb'];
  var pinkColors = ['#f6dce1', '#f5d2dc', '#f9e3e8'];

  function random(min, max) { return min + Math.random() * (max - min); }
  function density(value) { return Math.max(0, Math.min(100, Number(value) || 0)) / 100; }
  function fps() {
    var requested = Number(settings.fps);
    if ([24, 30, 40, 60].indexOf(requested) < 0) requested = mobile ? 20 : 24;
    return mobile ? Math.min(30, requested) : requested;
  }
  function rainRate() {
    if (settings.rain === 'off') return 0;
    return density(settings.rainDensity) * (settings.rain === 'drizzle' ? 34 : 5) * (mobile ? .55 : 1);
  }
  function petalRate() {
    if (settings.petals === 'off') return 0;
    return density(settings.petalDensity) * (settings.petals === 'blizzard' ? 17 : 3.2) * (mobile ? .55 : 1);
  }
  function canRun() {
    return !destroyed && !!context && settings.enabled !== false && !paused && !document.hidden &&
      !!wrapper && wrapper.isConnected && clipBottom > clipTop && (rainRate() > 0 || petalRate() > 0);
  }
  function clear() {
    if (!context) return;
    context.clearRect(0, 0, width, height);
  }
  function counts() {
    var rain = 0;
    particles.forEach(function (particle) { if (particle.kind === 'rain') rain++; });
    return { rain: rain, petals: particles.length - rain, total: particles.length };
  }
  function debug() {
    return {
      activeRAF: frame ? 1 : 0, counts: counts(), particleLimit: mobile ? 45 : 100,
      peakCount: peakCount, cap: fps(), drawFrames: frames,
      spawned: { rain: rainSpawned, petals: petalsSpawned },
      paused: paused || document.hidden || !canRun(),
      lowerVisible: clipBottom > clipTop,
      clipTop: clipTop,
      clip: { top: clipTop, bottom: clipBottom },
      canvas: { width: canvas.width, height: canvas.height, ratio: ratio },
      settings: Object.assign({}, settings)
    };
  }
  function report() {
    if (typeof options.onStats === 'function') options.onStats(debug());
  }
  function stop() {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    lastDrawAt = nextDrawAt = null;
    clear();
  }
  function sync() {
    if (!canRun()) { stop(); report(); return; }
    if (!frame) frame = window.requestAnimationFrame(tick);
  }
  function scroll() {
    var scrollY = window.scrollY || window.pageYOffset || 0;
    clipTop = Math.max(0, Math.min(height, contentTop - scrollY));
    clipBottom = Math.max(0, Math.min(height, contentBottom - scrollY));
    sync();
  }
  function resize() {
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    mobile = !!(coarse && coarse.matches) || width <= 900;
    ratio = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    if (context) context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (wrapper && wrapper.isConnected) {
      var rect = wrapper.getBoundingClientRect();
      var scrollY = window.scrollY || window.pageYOffset || 0;
      contentTop = rect.top + scrollY;
      contentBottom = rect.bottom + scrollY;
    } else {
      contentTop = Infinity;
      contentBottom = -Infinity;
    }
    var limit = mobile ? 45 : 100;
    if (particles.length > limit) particles.length = limit;
    scroll();
  }
  function spawn(kind, scatter) {
    var current = counts();
    var rainLimit = mobile ? 24 : 48;
    var petalLimit = mobile ? 32 : 74;
    if (current.total >= (mobile ? 45 : 100) ||
        (kind === 'rain' ? current.rain >= rainLimit : current.petals >= petalLimit)) return;
    var y = scatter ? random(clipTop, clipBottom) : clipTop - 24;
    var depth = random(.2, 1);
    if (kind === 'rain') {
      var fine = settings.rain === 'drizzle';
      particles.push({
        kind: kind, x: random(-30, width + 30), y: y, age: 0,
        vx: fine ? random(-22, -8) : random(-7, 7),
        vy: fine ? random(350, 610) : random(260, 420),
        length: fine ? random(7, 15) : random(4, 8),
        thickness: fine ? random(.45, .7) : random(.8, 1.2),
        alpha: fine ? random(.18, .33) : random(.24, .4)
      });
      rainSpawned++;
    } else {
      var blizzard = settings.petals === 'blizzard';
      var fromSide = blizzard && !scatter && Math.random() < .45;
      var white = Math.random() < .7;
      var palette = white ? whiteColors : pinkColors;
      particles.push({
        kind: kind, x: fromSide ? -24 : random(-30, width + 20),
        y: fromSide ? random(clipTop, clipBottom * .8 + clipTop * .2) : y,
        age: 0, depth: depth, size: 4 + depth * (blizzard ? 11 : 9),
        vx: (blizzard ? 55 : 11) + depth * (blizzard ? 100 : 19),
        vy: 12 + depth * (blizzard ? 34 : 23),
        phase: random(0, Math.PI * 2), spin: random(-.8, .8),
        angle: random(-Math.PI, Math.PI), aspect: random(.7, 1),
        alpha: .54 + depth * .38, color: palette[Math.floor(random(0, palette.length))],
        blizzard: blizzard
      });
      petalsSpawned++;
    }
    peakCount = Math.max(peakCount, particles.length);
  }
  function seed() {
    if (seeded || clipBottom - clipTop < 70) return;
    seeded = true;
    var rainCount = Math.ceil(rainRate() * .35);
    var petalCount = Math.ceil(petalRate() * (settings.petals === 'blizzard' ? 1.5 : 2));
    for (var i = 0; i < rainCount; i++) spawn('rain', true);
    for (var j = 0; j < petalCount; j++) spawn('petal', true);
  }
  function drawPetal(particle) {
    var flip = .2 + .8 * Math.abs(Math.cos(time * (1.1 + particle.depth) + particle.phase));
    context.save();
    context.translate(particle.x, particle.y);
    context.rotate(particle.angle + Math.sin(time * .75 + particle.phase) * .3);
    context.scale(particle.size * particle.aspect * flip, particle.size);
    context.globalAlpha = particle.alpha;
    context.beginPath();
    context.moveTo(0, -.3);
    context.bezierCurveTo(-.14, -.65, -.5, -.46, -.48, -.08);
    context.bezierCurveTo(-.5, .22, -.17, .5, 0, .64);
    context.bezierCurveTo(.24, .42, .58, .1, .48, -.2);
    context.bezierCurveTo(.41, -.48, .18, -.55, 0, -.3);
    context.closePath();
    context.fillStyle = particle.color;
    context.fill();
    context.strokeStyle = 'rgba(179,123,143,.36)';
    context.lineWidth = .05;
    context.stroke();
    context.beginPath();
    context.moveTo(0, .47);
    context.quadraticCurveTo(-.04, .12, .02, -.15);
    context.strokeStyle = 'rgba(191,142,155,.2)';
    context.lineWidth = .035;
    context.stroke();
    context.restore();
  }
  function draw(dt) {
    clear();
    seed();
    time += dt;
    var gust = .55 + .45 * Math.sin(time * .47);
    rainBudget += rainRate() * dt;
    petalBudget += petalRate() * dt * (settings.petals === 'blizzard' ? .45 + gust * 1.1 : 1);
    while (rainBudget >= 1) { spawn('rain', false); rainBudget--; }
    while (petalBudget >= 1) { spawn('petal', false); petalBudget--; }
    context.save();
    context.beginPath();
    context.rect(0, clipTop, width, Math.max(0, clipBottom - clipTop));
    context.clip();
    for (var i = particles.length - 1; i >= 0; i--) {
      var particle = particles[i];
      particle.age += dt;
      if (particle.kind === 'rain') {
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        context.beginPath();
        context.moveTo(particle.x, particle.y);
        context.lineTo(particle.x - particle.vx / particle.vy * particle.length, particle.y - particle.length);
        context.globalAlpha = particle.alpha;
        context.strokeStyle = '#c5d9e3';
        context.lineWidth = particle.thickness;
        context.lineCap = 'round';
        context.stroke();
      } else {
        var sway = Math.sin(time * (1.2 + particle.depth) + particle.phase);
        particle.x += (particle.vx * (particle.blizzard ? .55 + gust * .85 : 1) + sway * 12) * dt;
        particle.y += (particle.vy + Math.cos(time * .9 + particle.phase) * (particle.blizzard ? 15 : 7)) * dt;
        particle.angle += particle.spin * dt;
        drawPetal(particle);
      }
      if (particle.y > clipBottom + 30 || particle.x > width + 35 || particle.x < -45 || particle.age > 30) particles.splice(i, 1);
    }
    context.restore();
    frames++;
  }
  function tick(now) {
    frame = 0;
    if (!canRun()) { stop(); return; }
    var interval = 1000 / fps();
    if (nextDrawAt === null || now + .2 >= nextDrawAt) {
      var dt = lastDrawAt === null ? interval / 1000 : Math.min(.08, Math.max(0, (now - lastDrawAt) / 1000));
      draw(dt);
      lastDrawAt = now;
      nextDrawAt = now + interval - (nextDrawAt === null ? 0 : Math.max(0, now - nextDrawAt) % interval);
      if (now >= reportAt) { reportAt = now + 1000; report(); }
    }
    frame = window.requestAnimationFrame(tick);
  }
  function update(next) {
    var previous = settings;
    settings = Object.assign({}, settings, next);
    if (previous.rain !== settings.rain || rainRate() === 0) {
      particles = particles.filter(function (particle) { return particle.kind !== 'rain'; });
      rainBudget = 0;
    }
    if (previous.petals !== settings.petals || petalRate() === 0) {
      particles = particles.filter(function (particle) { return particle.kind !== 'petal'; });
      petalBudget = 0;
    }
    if (settings.enabled === false) particles = [];
    if (previous.rain !== settings.rain || previous.petals !== settings.petals || previous.enabled !== settings.enabled) seeded = false;
    if (previous.fps !== settings.fps) lastDrawAt = nextDrawAt = null;
    sync();
    report();
  }
  function onVisibility() { sync(); }
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('scroll', scroll, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  var observer = null;
  if (window.ResizeObserver && wrapper) {
    observer = new ResizeObserver(resize);
    observer.observe(wrapper);
  }
  resize();
  return {
    update: update,
    pause: function (value) { paused = !!value; sync(); report(); },
    debug: debug,
    destroy: function () {
      if (destroyed) return;
      destroyed = true;
      stop();
      if (observer) observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', scroll);
      document.removeEventListener('visibilitychange', onVisibility);
      particles = [];
      canvas.remove();
    }
  };
}

function mountWeatherPanel(root, options) {
  if (!options.visible || !root) {
    return { update: function () {}, destroy: function () {}, debug: function () { return { mounted: false }; } };
  }

  var settings = Object.assign({}, options.settings);
  var reducedMotion = !!options.reducedMotion;
  var open = false;
  var pinned = false;
  var closeTimer = 0;
  var destroyed = false;
  var dock = document.createElement('aside');
  dock.className = 'lg2-weather-dock';
  dock.setAttribute('aria-label', '外观、天气与动画');
  dock.dataset.open = 'false';
  dock.innerHTML = '<button type="button" class="lg2-weather-tab" aria-label="外观、天气与动画" aria-controls="lg2-weather-panel" aria-expanded="false">' +
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 16a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 7a4.5 4.5 0 0 1 0 9H7Z"/><path d="m9 19-.7 1.5M14 19l-.7 1.5M19 19l-.7 1.5"/></svg>' +
    '<span class="lg2-weather-tab-label">天气</span></button>' +
    '<section id="lg2-weather-panel" class="lg2-weather-panel" aria-labelledby="lg2-weather-title" hidden inert>' +
    '<div class="lg2-weather-heading"><div><span class="lg2-weather-eyebrow">随心调节</span><h2 id="lg2-weather-title">外观、天气与动画</h2></div>' +
    '<button type="button" class="lg2-weather-close" aria-label="收起天气面板"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button></div>' +
    '<label class="lg2-weather-select-row lg2-weather-theme"><span>外观</span><select name="theme"><option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>' +
    '<label class="lg2-weather-switch"><span>动画效果</span><input name="enabled" type="checkbox" role="switch"><span class="lg2-weather-switch-track" aria-hidden="true"></span></label>' +
    '<p class="lg2-weather-motion-note" role="status" hidden>已遵循系统的减弱动态设置，动画暂停。</p>' +
    '<fieldset class="lg2-weather-fields"><legend class="lg2-weather-sr-only">动画设置</legend>' +
    '<label class="lg2-weather-select-row"><span>帧率</span><select name="fps" aria-describedby="lg2-weather-fps-note"><option value="auto">自动</option><option value="24">24 FPS</option><option value="30">30 FPS</option><option value="40">40 FPS</option><option value="60">60 FPS</option></select></label>' +
    '<p id="lg2-weather-fps-note" class="lg2-weather-hint">水波、花瓣与天气共用<br>手机最高 30 FPS</p>' +
    '<div class="lg2-weather-group"><label class="lg2-weather-select-row"><span>雨</span><select name="rain"><option value="off">不下雨</option><option value="drops">小水滴</option><option value="drizzle">细雨</option></select></label>' +
    '<label class="lg2-weather-range-label" for="lg2-weather-rain-density"><span>雨滴频率</span><output for="lg2-weather-rain-density" data-density="rainDensity"></output></label><input id="lg2-weather-rain-density" name="rainDensity" type="range" min="0" max="100" step="1"></div>' +
    '<div class="lg2-weather-group"><label class="lg2-weather-select-row"><span>樱花</span><select name="petals"><option value="off">无</option><option value="fall">落樱</option><option value="blizzard">樱吹雪</option></select></label>' +
    '<label class="lg2-weather-range-label" for="lg2-weather-petal-density"><span>落樱频率</span><output for="lg2-weather-petal-density" data-density="petalDensity"></output></label><input id="lg2-weather-petal-density" name="petalDensity" type="range" min="0" max="100" step="1"></div>' +
    '<details class="lg2-weather-cadence"><summary>水面节奏</summary>' +
    [['rainInterval', '雨滴'], ['petalInterval', '落樱']].map(function (entry) {
      return '<div class="lg2-weather-interval"><div class="lg2-weather-interval-heading"><span>' + entry[1] + '</span>' +
        '<label class="lg2-weather-auto"><input type="checkbox" data-interval="' + entry[0] + '" data-interval-part="auto">自动</label></div>' +
        '<div class="lg2-weather-interval-bounds">' + [['min', '最短'], ['max', '最长']].map(function (bound) {
          return '<label><span>' + bound[1] + '（秒）</span><input type="number" min="0.8" max="300" step="0.1" aria-label="' + entry[1] + bound[1] + '间隔（秒）" data-interval="' + entry[0] + '" data-interval-part="' + bound[0] + '"></label>';
        }).join('') + '</div></div>';
    }).join('') +
    '<p class="lg2-weather-hint">首页水面基础间隔；雨滴和落樱频率仍由上方滑块调节。</p></details>' +
    '</fieldset><button type="button" class="lg2-weather-reset">恢复站点默认</button></section>';

  var tab = dock.querySelector('.lg2-weather-tab');
  var panel = dock.querySelector('.lg2-weather-panel');
  var closeButton = dock.querySelector('.lg2-weather-close');
  var resetButton = dock.querySelector('.lg2-weather-reset');
  var fields = dock.querySelector('fieldset');
  var motionNote = dock.querySelector('.lg2-weather-motion-note');
  var controls = {};
  dock.querySelectorAll('[name]').forEach(function (control) { controls[control.name] = control; });
  var intervalControls = { rainInterval: {}, petalInterval: {} };
  dock.querySelectorAll('[data-interval]').forEach(function (control) {
    intervalControls[control.dataset.interval][control.dataset.intervalPart] = control;
  });

  function clearCloseTimer() {
    if (closeTimer) window.clearTimeout(closeTimer);
    closeTimer = 0;
  }

  function setOpen(value) {
    if (destroyed) return;
    clearCloseTimer();
    open = !!value;
    dock.dataset.open = String(open);
    tab.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    panel.inert = !open;
  }

  function close(restoreFocus) {
    pinned = false;
    if (restoreFocus && panel.contains(document.activeElement)) tab.focus();
    setOpen(false);
  }

  function scheduleClose() {
    clearCloseTimer();
    if (pinned) return;
    closeTimer = window.setTimeout(function () {
      closeTimer = 0;
      if (!dock.matches(':hover') && !dock.contains(document.activeElement)) setOpen(false);
    }, 160);
  }

  function onPointerEnter(event) {
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') setOpen(true);
  }

  function onPointerLeave(event) {
    if (event.pointerType !== 'touch') scheduleClose();
  }

  function onTabClick() {
    if (pinned) close(true);
    else { pinned = true; setOpen(true); }
  }

  function onFocusIn() { setOpen(true); }
  function onFocusOut() { scheduleClose(); }
  function onCloseClick() { close(true); }
  function onDocumentPointerDown(event) { if (open && !dock.contains(event.target)) close(false); }
  function onKeyDown(event) {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    close(true);
  }

  function render() {
    controls.enabled.checked = !!settings.enabled;
    ['theme', 'fps', 'rain', 'petals', 'rainDensity', 'petalDensity'].forEach(function (key) {
      controls[key].value = String(settings[key]);
    });
    fields.disabled = !settings.enabled || reducedMotion;
    controls.rainDensity.disabled = settings.rain === 'off';
    controls.petalDensity.disabled = settings.petals === 'off';
    motionNote.hidden = !reducedMotion;
    ['rainDensity', 'petalDensity'].forEach(function (key) {
      var value = Math.max(0, Math.min(100, Number(settings[key]) || 0));
      dock.querySelector('[data-density="' + key + '"]').textContent = value === 0 ? '暂停' : value < 34 ? '稀疏' : value < 67 ? '适中' : '密集';
      controls[key].setAttribute('aria-valuetext', value + '%');
    });
    var mobile = window.innerWidth <= 900 || window.matchMedia('(pointer: coarse)').matches;
    var automaticRanges = mobile ? { rainInterval: [4.2, 6.5], petalInterval: [11, 17] } :
      { rainInterval: [2.8, 4.6], petalInterval: [8, 14] };
    ['rainInterval', 'petalInterval'].forEach(function (key) {
      var inputs = intervalControls[key];
      var automatic = !Array.isArray(settings[key]);
      var range = automatic ? automaticRanges[key] : settings[key];
      inputs.auto.checked = automatic;
      ['min', 'max'].forEach(function (bound, index) {
        inputs[bound].value = String(range[index]);
        inputs[bound].disabled = automatic;
        inputs[bound].setCustomValidity('');
      });
    });
  }

  function onControl(event) {
    var target = event.target;
    var intervalKey = target.dataset.interval;
    var inputs = intervalControls[intervalKey];
    if (inputs) {
      if (event.type !== 'change') return;
      inputs.min.setCustomValidity('');
      inputs.max.setCustomValidity('');
      var intervalValue = inputs.auto.checked ? 'auto' : [inputs.min.valueAsNumber, inputs.max.valueAsNumber];
      if (intervalValue !== 'auto') {
        var invalid = !Number.isFinite(intervalValue[0]) || intervalValue[0] < .8 || intervalValue[0] > 300 ? inputs.min :
          !Number.isFinite(intervalValue[1]) || intervalValue[1] < .8 || intervalValue[1] > 300 ? inputs.max : null;
        var message = '请输入 0.8 到 300 秒之间的间隔。';
        if (!invalid && intervalValue[0] > intervalValue[1]) {
          invalid = target === inputs.max ? inputs.max : inputs.min;
          message = '最短间隔不能大于最长间隔。';
        }
        if (invalid) {
          invalid.setCustomValidity(message);
          invalid.reportValidity();
          return;
        }
      }
      var intervalPatch = {};
      intervalPatch[intervalKey] = intervalValue;
      settings[intervalKey] = intervalValue;
      render();
      options.onChange(intervalPatch);
      return;
    }
    if (!target.name || controls[target.name] !== target) return;
    if (target.type !== 'range' && event.type !== 'change') return;
    if (target.type === 'range' && event.type !== 'input') return;
    var value = target.type === 'checkbox' ? target.checked : target.type === 'range' || target.name === 'fps' && target.value !== 'auto' ? Number(target.value) : target.value;
    var patch = {};
    patch[target.name] = value;
    settings[target.name] = value;
    render();
    options.onChange(patch);
  }

  function onReset() { options.onReset(); }

  dock.addEventListener('pointerenter', onPointerEnter);
  dock.addEventListener('pointerleave', onPointerLeave);
  dock.addEventListener('focusin', onFocusIn);
  dock.addEventListener('focusout', onFocusOut);
  dock.addEventListener('keydown', onKeyDown);
  dock.addEventListener('input', onControl);
  dock.addEventListener('change', onControl);
  tab.addEventListener('click', onTabClick);
  closeButton.addEventListener('click', onCloseClick);
  resetButton.addEventListener('click', onReset);
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  render();
  root.appendChild(dock);

  return {
    update: function (nextSettings, nextReducedMotion) {
      if (destroyed) return;
      settings = Object.assign({}, nextSettings);
      reducedMotion = !!nextReducedMotion;
      render();
    },
    destroy: function () {
      if (destroyed) return;
      destroyed = true;
      clearCloseTimer();
      document.removeEventListener('pointerdown', onDocumentPointerDown, true);
      dock.remove();
    },
    debug: function () { return { mounted: !destroyed && dock.isConnected, open: open, pinned: pinned, reducedMotion: reducedMotion }; }
  };
}

  function makeContentGlassMap(width, height, radius, openTop) {
    // Bend all edges of the notice and menu. Cards join their image at a flat top edge.
    radius = Math.min(radius, width / 2, height / 2);
    const edge = Math.min(30, radius * .95, Math.min(width, height) * .14);
    const topExtension = openTop ? radius + edge : 0;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    const map = context.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const px = x + .5 - width / 2;
        const py = y + .5 - (height - topExtension) / 2;
        const qx = Math.abs(px) - (width / 2 - radius);
        const qy = Math.abs(py) - ((height + topExtension) / 2 - radius);
        const index = (y * width + x) * 4;
        if (qx <= 0 && qy <= 0) {
          map.data[index] = map.data[index + 1] = map.data[index + 2] = 128;
          map.data[index + 3] = 255;
          continue;
        }
        const ax = Math.max(qx, 0);
        const ay = Math.max(qy, 0);
        const length = Math.hypot(ax, ay);
        const distance = length + Math.min(Math.max(qx, qy), 0) - radius;
        const t = distance > 0 ? 0 : Math.max(0, 1 + distance / edge);
        const bend = t * t * (3 - 2 * t);
        const nx = length ? ax / length : Number(qx > qy);
        const ny = length ? ay / length : Number(qy >= qx);
        map.data[index] = Math.round(127.5 + 127.5 * Math.sign(px) * nx * bend);
        map.data[index + 1] = Math.round(127.5 + 127.5 * Math.sign(py) * ny * bend);
        map.data[index + 2] = 128;
        map.data[index + 3] = 255;
      }
    }
    context.putImageData(map, 0, 0);
    return { uri: canvas.toDataURL(), scales: [-1.2, -1.12, -1.04].map(scale => scale * edge) };
  }

  function mountContentGlass(root, home, cleanupFns) {
    const notice = '#container-slot div:has(> #announcement-content)';
    const card = '#container-inner [data-aos="zoom-in"]:has(> header.group > main)';
    const nav = '#nav > div > ul, #sidebar-drawer';
    const selector = home ? `${notice}, ${card}, ${nav}` : nav;
    const structural = '#container-slot, #container-inner, #sticky-nav, #sidebar-drawer, #announcement-content, header.group, main, ul';
    const surfaces = new Map();
    const filters = new Map();
    const svg = document.createElementNS(SVG_NS, 'svg');
    const defs = document.createElementNS(SVG_NS, 'defs');
    const style = document.createElement('style');
    let frame = 0;
    let nextId = 0;
    let findSurfaces = true;

    svg.id = 'lg4-content-glass-optics';
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none';
    svg.append(defs);
    document.body.append(svg);
    document.head.append(style);

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    const intersection = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const surface = surfaces.get(entry.target);
        if (surface) surface.inView = entry.isIntersecting;
      }
      schedule();
    }, { rootMargin: '80px' });
    const resize = new ResizeObserver(schedule);
    const classChanges = new MutationObserver(schedule);

    function removeSurface(element, { kind, target }) {
      intersection.unobserve(element);
      resize.unobserve(target);
      element.classList.remove(`lg4-${kind}`);
      target.classList.remove('lg4-content-target', 'lg4-visible');
      delete target.dataset.lg4Filter;
      surfaces.delete(element);
    }

    function reconcileSurfaces() {
      const current = new Map([...root.querySelectorAll(selector)].map(element => {
        const kind = element.matches(nav) ? 'menu' : element.matches(notice) ? 'notice' : 'card';
        const target = kind === 'card' ? element.querySelector(':scope > header.group > main') : element;
        return [element, { kind, target, inView: false }];
      }));
      for (const [element, surface] of surfaces) {
        if (current.get(element)?.target !== surface.target) removeSurface(element, surface);
      }
      classChanges.disconnect();
      for (const [element, surface] of current) {
        classChanges.observe(element, { attributes: true, attributeFilter: ['class'] });
        if (surface.target !== element) classChanges.observe(surface.target, { attributes: true, attributeFilter: ['class'] });
        if (surfaces.has(element)) continue;
        resize.observe(surface.target);
        intersection.observe(element);
        surfaces.set(element, surface);
      }
    }

    const tree = new MutationObserver(records => {
      if (!records.some(({ addedNodes, removedNodes }) => [...addedNodes, ...removedNodes].some(node =>
        node.nodeType === 1 && (node.matches(structural) || node.querySelector(structural))))) return;
      findSurfaces = true;
      schedule();
    });

    function update() {
      frame = 0;
      if (findSurfaces) {
        findSurfaces = false;
        reconcileSurfaces();
      }
      const rgb = supportsChromiumSvgBackdrop();
      const used = new Set();
      for (const [element, { kind, target, inView }] of surfaces) {
        // React replaces menu classes when it opens or closes.
        if (!element.classList.contains(`lg4-${kind}`)) element.classList.add(`lg4-${kind}`);
        if (!target.classList.contains('lg4-content-target')) target.classList.add('lg4-content-target');
        const visible = inView && (kind !== 'menu' || !target.matches('.invisible, .pointer-events-none'));
        if (target.classList.contains('lg4-visible') !== visible) target.classList.toggle('lg4-visible', visible);
        let filter;
        if (rgb && visible) {
          const width = target.clientWidth;
          const height = target.clientHeight;
          const computed = getComputedStyle(target, '::before');
          const openTop = kind === 'card';
          const radius = parseFloat(openTop ? computed.borderBottomLeftRadius : computed.borderTopLeftRadius);
          if (width && height && radius > 0 && width * height <= 1_000_000) {
            const key = `${width}-${height}-${radius}-${openTop}`;
            filter = filters.get(key);
            if (!filter) {
              const map = makeContentGlassMap(width, height, radius, openTop);
              if (map) {
                filter = createSvgFilterDef(`lg4-content-${nextId++}`, map.uri, map.scales, { width, height });
                defs.append(filter);
                filters.set(key, filter);
              }
            }
            if (filter) used.add(key);
          }
        }
        if (filter && target.dataset.lg4Filter !== filter.id) target.dataset.lg4Filter = filter.id;
        if (!filter && target.dataset.lg4Filter) delete target.dataset.lg4Filter;
      }
      for (const [key, filter] of filters) {
        if (used.has(key)) continue;
        filter.remove();
        filters.delete(key);
      }
      // Keep fragment references in the same document as the SVG, even with CDN styles.
      const rules = [...filters.values()].map(({ id }) => `[data-lg4-filter="${id}"]::before{backdrop-filter:url(#${id}) !important}`).join('\n');
      if (style.textContent !== rules) style.textContent = rules;
    }

    tree.observe(root, { childList: true, subtree: true });
    schedule();
    cleanupFns.push(() => {
      cancelAnimationFrame(frame);
      tree.disconnect();
      classChanges.disconnect();
      for (const [element, surface] of surfaces) removeSurface(element, surface);
      intersection.disconnect();
      resize.disconnect();
      svg.remove();
      style.remove();
      filters.clear();
    });
    return { sync: schedule, debug: () => ({
      notices: [...surfaces.values()].filter(({ kind }) => kind === 'notice').length,
      cards: [...surfaces.values()].filter(({ kind }) => kind === 'card').length,
      menus: [...surfaces.values()].filter(({ kind }) => kind === 'menu').length,
      filters: filters.size
    }) };
  }


  function weatherPatch(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    var patch = {};
    if (['system', 'light', 'dark'].includes(value.theme)) patch.theme = value.theme;
    if (typeof value.enabled === 'boolean') patch.enabled = value.enabled;
    if (value.fps === 'auto' || [24, 30, 40, 60].includes(value.fps)) patch.fps = value.fps;
    if (['off', 'drops', 'drizzle'].includes(value.rain)) patch.rain = value.rain;
    if (['off', 'fall', 'blizzard'].includes(value.petals)) patch.petals = value.petals;
    ['rainDensity', 'petalDensity'].forEach(function (key) {
      if (typeof value[key] === 'number' && isFinite(value[key])) patch[key] = Math.max(0, Math.min(100, Math.round(value[key])));
    });
    ['rainInterval', 'petalInterval'].forEach(function (key) {
      var interval = value[key];
      if (interval === 'auto') patch[key] = 'auto';
      else {
        if (typeof interval === 'number') interval = [interval, interval];
        if (Array.isArray(interval) && interval.length === 2 && interval.every(function (n) {
          return typeof n === 'number' && isFinite(n) && n >= .8 && n <= 300;
        }) && interval[0] <= interval[1]) patch[key] = interval.slice();
      }
    });
    return patch;
  }

  function weatherDefaults() {
    var config = notionConfig() || {}, value = config.MATERY_ANIMATION_DEFAULTS;
    try { if (typeof value === 'string') value = JSON.parse(value); } catch (_) { value = null; }
    return Object.assign({ theme: 'system', enabled: true, fps: 'auto', rain: 'drops', petals: 'fall', rainDensity: 35, petalDensity: 35, rainInterval: 'auto', petalInterval: 'auto' }, weatherPatch(value));
  }

  function weatherOverrides() {
    try { return weatherPatch(JSON.parse(window.localStorage.getItem('matery-weather-v1'))); }
    catch (_) { return {}; }
  }

  function mount(root, header, article) {
    if (!root) return;
    var cleanupFns = [];
    root.classList.add('lg2-enabled');
    root.classList.toggle('lg2-home', !!header);
    root.classList.toggle('lg32-article', !!article);
    latestState.isHomeHero = !!header;
    if (header) header.dataset.lg2Mounted = '1';

    var nav = root.querySelector('#sticky-nav');
    var navPill = nav ? nav.querySelector(':scope > div:first-child') : null;
    var cta = header ? header.querySelector('.glassmorphism') : null;
    var tools = root.querySelector('.bottom-40.right-2.fixed');

    var origToolsAria = tools ? tools.getAttribute('aria-hidden') : null;
    var origToolsInert = !!(tools && tools.inert);

    if (tools) tools.classList.add('lg2-glass-tools');
    if (cta) cta.classList.add('lg2-glass-cta');

    // Enhance keyboard operability for non-native clickable elements
    enhanceKeyboardButton(cta, cleanupFns);
    if (tools) {
      var toolButtons = tools.querySelectorAll(':scope > div');
      for (var t = 0; t < toolButtons.length; t++) {
        var btnWrap = toolButtons[t];
        var iconTarget = btnWrap.querySelector(':scope > i');
        enhanceKeyboardButton(iconTarget || btnWrap, cleanupFns);
        attachGlassInteraction(btnWrap, 'squircle', cleanupFns);
      }
    }
    attachGlassInteraction(navPill, 'nav', cleanupFns);
    attachGlassInteraction(cta, 'pill', cleanupFns);

    // Same-document filters keep fragment URLs independent of the CDN origin.
    var svgNode = null;
    var styleNode = null;
    var lastGlassSize = '';
    var glassTargets = { nav: navPill, pill: cta, squircle: tools && tools.querySelector(':scope > div') };
    var contentGlassApi = mountContentGlass(root, !!header, cleanupFns);

    function measureGlass() {
      var maps = {};
      Object.keys(glassTargets).forEach(function (name) {
        var el = glassTargets[name];
        if (!el || !el.offsetWidth || !el.offsetHeight) return;
        maps[name] = { width: el.offsetWidth, height: el.offsetHeight, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) };
      });
      return maps;
    }

    function syncGlassMode() {
      var reduced = isReduced();
      root.classList.toggle('lg2-reduced-motion', reduced);
      latestState.reducedMotion = reduced;

      if (supportsChromiumSvgBackdrop()) {
        var maps = measureGlass();
        var glassSize = JSON.stringify(maps);
        if (!svgNode || !svgNode.parentNode || glassSize !== lastGlassSize) {
          svgNode = buildRefractionSvgDefs(maps);
          lastGlassSize = glassSize;
        }
        if (!styleNode || !styleNode.parentNode) styleNode = buildInlineRefractStyle();
        root.classList.add('lg2-svg-refract');
        root.classList.remove('lg2-css-glass');
        latestState.refractionMode = 'chromium-svg-rgb-glass-surface';
        latestState.inlineRefractStylePresent = !!(styleNode && styleNode.parentNode);
      } else {
        if (svgNode && svgNode.parentNode) {
          svgNode.parentNode.removeChild(svgNode);
          svgNode = null;
        }
        if (styleNode && styleNode.parentNode) {
          styleNode.parentNode.removeChild(styleNode);
          styleNode = null;
        }
        lastGlassSize = '';
        latestState.glassMaps = null;
        root.classList.remove('lg2-svg-refract');
        root.classList.add('lg2-css-glass');
        latestState.refractionMode = 'css-optical-fallback';
        latestState.inlineRefractStylePresent = false;
      }
      contentGlassApi.sync();
    }
    syncGlassMode();
    // CSS and JS arrive independently. Observe actual lens boxes after styles load.
    if (typeof ResizeObserver === 'function') {
      var glassObserver = new ResizeObserver(syncGlassMode);
      Object.keys(glassTargets).forEach(function (name) {
        if (glassTargets[name]) glassObserver.observe(glassTargets[name], { box: 'border-box' });
      });
      cleanupFns.push(function () { glassObserver.disconnect(); });
    }

    // Right-side 3 floating buttons visibility (strictly hidden at top, shown when scrolled)
    function setToolsHidden(hidden) {
      latestState.toolsHidden = hidden;
      if (!tools) return;
      if (hidden) {
        tools.classList.add('lg2-tools-hidden');
        tools.setAttribute('aria-hidden', 'true');
        tools.inert = true;
      } else {
        tools.classList.remove('lg2-tools-hidden');
        if (origToolsAria === null) tools.removeAttribute('aria-hidden');
        else tools.setAttribute('aria-hidden', origToolsAria);
        tools.inert = origToolsInert;
      }
    }

    function syncScroll() {
      var scrollY = window.scrollY || document.documentElement.scrollTop || 0;
      var threshold = header ? Math.max(32, Math.round(window.innerHeight * 0.14)) : 16;
      var scrolled = scrollY > threshold;
      root.classList.toggle('lg2-scrolled', scrolled);
      var articleHero = !header && root.querySelector('div#header');
      root.classList.toggle('lg2-article-hero', !!articleHero && articleHero.getBoundingClientRect().bottom > 40);
      // On home page (with #header): hide at scroll top, show after scrolling down, hide again at top
      setToolsHidden(header ? !scrolled : false);
    }

    var scrollRaf = 0;
    function onScroll() {
      if (!scrollRaf) {
        scrollRaf = window.requestAnimationFrame(function () {
          scrollRaf = 0;
          syncScroll();
        });
      }
    }

    var waterApi = header ? mountOverheadWater(header, cleanupFns) : null;
    var defaults = weatherDefaults(), overrides = weatherOverrides();
    var settings = Object.assign({}, defaults, overrides);
    var mqlTheme = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    var syncingTheme = false;

    function applyTheme() {
      var dark = settings.theme === 'dark' || settings.theme === 'system' && !!(mqlTheme && mqlTheme.matches);
      var html = document.documentElement;
      var button = root.querySelector('#darkModeButton');
      // Use the theme's own control to keep its React state and icon in sync.
      if (button && button.classList.contains('fa-sun') !== dark) {
        syncingTheme = true;
        try { button.click(); } finally { syncingTheme = false; }
      }
      if (html.classList.contains('dark') !== dark) html.classList.toggle('dark', dark);
      if (html.classList.contains('light') === dark) html.classList.toggle('light', !dark);
      try {
        if (settings.theme === 'system') window.localStorage.removeItem('darkMode');
        else if (window.localStorage.getItem('darkMode') !== String(dark)) window.localStorage.setItem('darkMode', String(dark));
      } catch (_) {}
    }

    function onNativeThemeClick(event) {
      if (syncingTheme) return;
      var button = root.querySelector('#darkModeButton');
      if (!button || !button.parentElement.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      changeWeather({ theme: document.documentElement.classList.contains('dark') ? 'light' : 'dark' });
    }

    var themeObserver = new MutationObserver(applyTheme);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('click', onNativeThemeClick, true);
    if (mqlTheme) {
      if (mqlTheme.addEventListener) mqlTheme.addEventListener('change', applyTheme);
      else if (mqlTheme.addListener) mqlTheme.addListener(applyTheme);
    }
    cleanupFns.push(function () {
      themeObserver.disconnect();
      document.removeEventListener('click', onNativeThemeClick, true);
      if (mqlTheme) {
        if (mqlTheme.removeEventListener) mqlTheme.removeEventListener('change', applyTheme);
        else if (mqlTheme.removeListener) mqlTheme.removeListener(applyTheme);
      }
    });
    applyTheme();

    var backgroundApi = header || article ? mountContentBackground(root, cleanupFns) : null;
    var atmosphereApi = header ? mountWeatherAtmosphere(root, { settings: settings }) : null;
    var panelApi = null;

    function applyWeather() {
      applyTheme();
      if (waterApi) waterApi.setWeather(settings);
      if (atmosphereApi) { atmosphereApi.update(settings); atmosphereApi.pause(isReduced()); }
      if (panelApi) panelApi.update(settings, isReduced());
    }
    function changeWeather(patch) {
      overrides = Object.assign(overrides, weatherPatch(patch));
      settings = Object.assign({}, defaults, overrides);
      try { window.localStorage.setItem('matery-weather-v1', JSON.stringify(overrides)); } catch (_) {}
      applyWeather();
    }
    function resetWeather() {
      overrides = {};
      defaults = weatherDefaults();
      settings = Object.assign({}, defaults);
      try { window.localStorage.removeItem('matery-weather-v1'); } catch (_) {}
      applyWeather();
    }
    var panelSetting = notionConfig()?.MATERY_ANIMATION_PANEL_ENABLE;
    if (header) panelApi = mountWeatherPanel(root, {
      settings: settings, onChange: changeWeather, onReset: resetWeather, reducedMotion: isReduced(),
      visible: panelSetting !== false && String(panelSetting).trim().toLowerCase() !== 'false' && panelSetting !== 0
    });
    if (atmosphereApi) cleanupFns.push(function () { atmosphereApi.destroy(); });
    if (panelApi) cleanupFns.push(function () { panelApi.destroy(); });
    applyWeather();
    syncScroll();

    function onResize() {
      syncGlassMode();
      syncScroll();
      if (waterApi) waterApi.resize();
    }

    function onReducedChange(ev) {
      osReduced = !!(ev && ev.matches);
      syncGlassMode();
      if (waterApi) waterApi.syncReduced();
      if (atmosphereApi) atmosphereApi.pause(isReduced());
      if (panelApi) panelApi.update(settings, isReduced());
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    if (mqlReduced) {
      if (mqlReduced.addEventListener) mqlReduced.addEventListener('change', onReducedChange);
      else if (mqlReduced.addListener) mqlReduced.addListener(onReducedChange);
    }

    latestState.mounted = true;

    // Expose non-intrusive diagnostic & QA API
    window.__materyLiquidGlassV2Api = {
      getState: function () { if (waterApi) waterApi.syncStats(); return Object.assign({}, latestState); },
      setForceFallback: function (flag) {
        forcedFallback = !!flag;
        syncGlassMode();
        return latestState.refractionMode;
      },
      setReducedMotion: function (flag) {
        forcedReduced = flag === null ? null : !!flag;
        syncGlassMode();
        if (waterApi) waterApi.syncReduced();
        if (atmosphereApi) atmosphereApi.pause(isReduced());
        if (panelApi) panelApi.update(settings, isReduced());
        return isReduced();
      },
      weatherDebug: function () { return {
        settings: Object.assign({}, settings), defaults: Object.assign({}, defaults), overrides: Object.assign({}, overrides),
        theme: { mode: settings.theme, resolved: document.documentElement.classList.contains('dark') ? 'dark' : 'light', systemDark: !!(mqlTheme && mqlTheme.matches) },
        reducedMotion: isReduced(), panel: panelApi ? panelApi.debug() : null,
        atmosphere: atmosphereApi ? atmosphereApi.debug() : null, background: backgroundApi ? backgroundApi.debug() : null
      }; },
      contentGlassDebug: contentGlassApi.debug,
      setWeather: function (patch) { changeWeather(patch); return Object.assign({}, settings); },
      resetWeather: resetWeather,
      waterDebug: function () { return waterApi ? waterApi.debugState() : null; },
      setWaterFps: function (value) { return waterApi ? waterApi.setWaterFps(value) : false; },
      setAuto: function (flag) { if (waterApi) waterApi.setAuto(flag); },
      spawnDemoDrop: function (x, y) { if (waterApi) waterApi.spawnDrop(x, y); },
      spawnDemoPetal: function (x, y) { if (waterApi) waterApi.spawnPetal(x, y); },
      remount: function () { reconcile(true); },
      destroy: function () { destroyAll(); }
    };

    activeCleanup = function () {
      if (scrollRaf) { window.cancelAnimationFrame(scrollRaf); scrollRaf = 0; }
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (mqlReduced) {
        if (mqlReduced.removeEventListener) mqlReduced.removeEventListener('change', onReducedChange);
        else if (mqlReduced.removeListener) mqlReduced.removeListener(onReducedChange);
      }
      for (var j = cleanupFns.length - 1; j >= 0; j--) {
        try { cleanupFns[j](); } catch (e) {}
      }
      if (svgNode && svgNode.parentNode) svgNode.parentNode.removeChild(svgNode);
      if (styleNode && styleNode.parentNode) styleNode.parentNode.removeChild(styleNode);
      if (tools) {
        tools.classList.remove('lg2-glass-tools', 'lg2-tools-hidden');
        if (origToolsAria === null) tools.removeAttribute('aria-hidden');
        else tools.setAttribute('aria-hidden', origToolsAria);
        tools.inert = origToolsInert;
      }
      if (cta) cta.classList.remove('lg2-glass-cta');
      if (header) delete header.dataset.lg2Mounted;
      root.classList.remove('lg2-enabled', 'lg2-home', 'lg32-article', 'lg2-scrolled', 'lg2-article-hero', 'lg2-svg-refract', 'lg2-css-glass', 'lg2-reduced-motion');
      latestState.mounted = false;
      latestState.isHomeHero = false;
      latestState.inlineRefractStylePresent = false;
      latestState.glassMaps = null;
      latestState.waterPaused = true;
      latestState.activeRafCount = 0;
      latestState.activeTimerCount = 0;
      latestState.recentTicksPerSec = 0;
    };
  }

  function destroyAll() {
    if (rootObserver) {
      rootObserver.disconnect();
      rootObserver = null;
      latestState.observerConnected = false;
    }
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    currentRoot = null;
    currentHeader = null;
    currentNav = null;
    currentTools = null;
    currentArticle = null;
    currentWrapper = null;
    window.__materyLiquidGlassV2 = false;
  }

  function isRelevantNode(node) {
    if (!node || node.nodeType !== 1) return false;
    var selector = '#theme-matery, header#header, #notion-article, #sticky-nav, main#wrapper, .bottom-40.right-2.fixed';
    return node.matches(selector) || !!node.querySelector(selector);
  }

  function reconcile(force) {
    var root = document.querySelector('#theme-matery');
    // Strictly select Home Hero header#header; NEVER match article PostHero div#header!
    var header = root ? root.querySelector('header#header') : null;
    var nav = root ? root.querySelector('#sticky-nav') : null;
    var tools = root ? root.querySelector('.bottom-40.right-2.fixed') : null;
    var article = !header && root?.querySelector('div#header') ? root.querySelector('#inner-wrapper #notion-article') : null;
    var wrapper = root?.querySelector('main#wrapper') || null;
    if (!force && root === currentRoot && header === currentHeader && nav === currentNav && tools === currentTools &&
        article === currentArticle && wrapper === currentWrapper) return;
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    currentRoot = root;
    currentHeader = header;
    currentNav = nav;
    currentTools = tools;
    currentArticle = article;
    currentWrapper = wrapper;
    if (root) mount(root, header, article);
  }

  function start() {
    reconcile(false);
    rootObserver = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var a = 0; a < added.length; a++) {
          if (isRelevantNode(added[a])) { reconcile(false); return; }
        }
        var removed = mutations[i].removedNodes;
        for (var r = 0; r < removed.length; r++) {
          if (isRelevantNode(removed[r])) { reconcile(false); return; }
        }
      }
    });
    rootObserver.observe(document.documentElement, { childList: true, subtree: true });
    latestState.observerConnected = true;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();

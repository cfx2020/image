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
/* Matery v2.3.0 — IB heightfield refraction and GlassSurface optics.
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
  var activeCleanup = null;
  var rootObserver = null;
  var latestState = {
    version: '2.3.0',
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
  function makeGlassMapDataUri(w, h, radius, mapBlur) {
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
      '<rect x="' + inset + '" y="' + inset + '" width="' + (w - inset * 2) + '" height="' + (h - inset * 2) + '" rx="' + radius + '" fill="hsl(0 0% 68% / .88)" style="filter:blur(' + mapBlur + 'px)"/>' +
      '</svg>';
    return 'data:image/svg+xml,' + encodeURIComponent(map);
  }

  function createSvgFilterDef(id, mapUri, scales) {
    function el(tag, attrs) {
      var node = document.createElementNS(SVG_NS, tag);
      for (var k in attrs) node.setAttribute(k, String(attrs[k]));
      return node;
    }
    var f = el('filter', { id: id, x: '0%', y: '0%', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' });
    f.appendChild(el('feImage', { href: mapUri, width: '100%', height: '100%', preserveAspectRatio: 'none', result: 'map' }));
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

  function buildRefractionSvgDefs(navRect, ctaRect, toolRect) {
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
    var maps = {};
    [['nav', navRect, 1152, 54, 999, [-92, -84, -76], 9],
     ['pill', ctaRect, 168, 52, 999, [-80, -73, -66], 8],
     ['squircle', toolRect, 44, 44, 15, [-34, -30, -26], 4.5]].forEach(function (item) {
      var rect = item[1];
      var w = Math.max(1, Math.round(rect && rect.width || item[2]));
      var h = Math.max(1, Math.round(rect && rect.height || item[3]));
      defs.appendChild(createSvgFilterDef('lg2-refract-' + item[0], makeGlassMapDataUri(w, h, item[4], item[6]), item[5]));
      maps[item[0]] = { width: w, height: h, radius: item[4], scales: item[5], mapBlurPx: item[6] };
    });
    maps.totalPixels = Object.keys(maps).reduce(function (n, k) { return n + maps[k].width * maps[k].height; }, 0);
    maps.outputBlurPx = .35;
    latestState.glassMaps = maps;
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
    st.textContent =
      '#theme-matery.lg2-enabled.lg2-svg-refract #sticky-nav > div:first-child{' +
        '-webkit-backdrop-filter:url(#lg2-refract-nav);' +
        'backdrop-filter:url(#lg2-refract-nav);' +
      '}' +
      '#theme-matery.lg2-enabled.lg2-svg-refract header#header .glassmorphism{' +
        '-webkit-backdrop-filter:url(#lg2-refract-pill);' +
        'backdrop-filter:url(#lg2-refract-pill);' +
      '}' +
      '#theme-matery.lg2-enabled.lg2-svg-refract .bottom-40.right-2.fixed > div{' +
        '-webkit-backdrop-filter:url(#lg2-refract-squircle);' +
        'backdrop-filter:url(#lg2-refract-squircle);' +
      '}';
    (document.head || document.documentElement).appendChild(st);
    return st;
  }

  /* --------------------------------------------------------------------------
     Interactive Liquid Glass Sheen & Spring Press Binding
     - Updates CSS variables ONLY while pointer interacts with that element
     - Zero background loops
     -------------------------------------------------------------------------- */
  function attachGlassInteraction(el, cleanupFns) {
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
     - Low-pixel canvas + event-driven 24/20 FPS cap + full idle/offscreen stop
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
  var imageElement = null, sourceImage = null, sourceUrl = '', imageReady = false, imageGeneration = 0;
  var failedReason = '', destroyed = false, inView = false;
  var rafId = 0, frameTimer = 0, inTick = false, autoEvents = true;
  var spawnClocks = {
    rain: { timer: 0, dueAt: 0, remaining: rand(650, 1200), delay: 0, count: 0, skipped: 0, lastSpawnAt: null, recentSpawns: [] },
    petal: { timer: 0, dueAt: 0, remaining: rand(2200, 3800), delay: 0, count: 0, skipped: 0, lastSpawnAt: null, recentSpawns: [] }
  };
  var lastTs = 0, accumulator = 0, simTime = 0, calm = true;
  var pending = [], waves = [], falling = [], floaters = [];
  var pointerPending = null, pointerLast = null, pointerSamples = 0;
  var finePointer = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
  var fixedSteps = 0, drawCount = 0, textureUploads = 0, tickCount = 0, totalTickMs = 0, maxTickMs = 0, recentTicks = [];
  var energy = 0, velocityEnergy = 0, lastImpact = null;
  var sourceObserver = null, io = null, ro = null;
  var MAX_HEIGHT = 8, STEP = 1 / 60;
  var cover = [0, 0, 1, 1];
  var mobile = isMobileViewport();
  var FRAME_MS = 1000 / (mobile ? 20 : 24);

  function rand(a, b) { return a + Math.random() * (b - a); }
  function canRun() { return !destroyed && inView && !document.hidden && !isReduced(); }
  function cadenceRange(kind) { return kind === 'rain' ? (mobile ? [4200, 6500] : [2800, 4600]) : (mobile ? [11000, 17000] : [8000, 14000]); }
  function cadenceSnapshot() {
    var result = { mode: mobile ? 'mobile' : 'desktop', enabled: autoEvents, unit: 'milliseconds', pauseBehavior: 'remaining-wait-preserved' };
    ['rain', 'petal'].forEach(function (kind) {
      var clock = spawnClocks[kind];
      result[kind] = {
        intervalMs: cadenceRange(kind), initialDelayMs: kind === 'rain' ? [650, 1200] : [2200, 3800],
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
    latestState.petalLayer = 'resolution-independent-svg';
    latestState.petalSizeCss = '6–13px';
    latestState.waterPointerSamples = pointerSamples;
    latestState.waterPaused = !(rafId || frameTimer);
    latestState.activeRafCount = rafId ? 1 : 0;
    latestState.activeTimerCount = (frameTimer ? 1 : 0) + (spawnClocks.rain.timer ? 1 : 0) + (spawnClocks.petal.timer ? 1 : 0);
    latestState.waterCadence = cadenceSnapshot();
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

  function setupGL() {
    if (gl || destroyed || isReduced()) return;
    try {
      gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('WebGL unavailable');
      var vs = shader(gl.VERTEX_SHADER, 'attribute vec2 aPosition; varying vec2 vUv; void main(){vUv=aPosition*.5+.5;gl_Position=vec4(aPosition,0.,1.);}');
      var fs = shader(gl.FRAGMENT_SHADER, [
        'precision highp float; varying vec2 vUv;',
        'uniform sampler2D uBackground; uniform sampler2D uHeight;',
        'uniform vec2 uGrid; uniform vec2 uSize; uniform vec4 uCover;',
        'float heightAt(vec2 p){vec2 e=texture2D(uHeight,clamp(p,vec2(0.),vec2(1.))).rg;return ((e.r*65280.+e.g*255.)/65535.-.5)*8.;}',
        'void main(){',
        'vec2 p=vec2(vUv.x,1.-vUv.y);vec2 d=1./uGrid;',
        'float c=heightAt(p),l=heightAt(p-vec2(d.x,0.)),r=heightAt(p+vec2(d.x,0.)),u=heightAt(p-vec2(0.,d.y)),b=heightAt(p+vec2(0.,d.y));',
        'vec2 raw=vec2(r-l,b-u);float lap=l+r+u+b-4.*c;',
        'float mask=smoothstep(.0015,.012,length(raw)+abs(lap)*.35);',
        'if(mask<.001){gl_FragColor=vec4(0.);return;}',
        'vec2 g=raw/(1.+1.6*length(raw));',
        'vec2 offset=30.*g;',
        'vec2 imageUv=((p*uSize+offset)-uCover.xy)/uCover.zw;',
        'vec3 color=texture2D(uBackground,vec2(imageUv.x,1.-imageUv.y)).rgb;',
        'float light=dot(g,vec2(.36,.93))*.86-lap*.667;',
        'color=mix(color,light>0.?vec3(.894,.941,1.):vec3(.039,.086,.18),clamp(abs(light),0.,light>0.?.5:.38));',
        'gl_FragColor=vec4(color,mask);}'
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
      function texture(unit) {
        var tex = gl.createTexture(); gl.activeTexture(unit); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return tex;
      }
      backgroundTexture = texture(gl.TEXTURE0); heightTexture = texture(gl.TEXTURE1);
      gl.uniform1i(uniforms.uBackground, 0); gl.uniform1i(uniforms.uHeight, 1);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
      allocateHeightTexture();
      if (sourceImage) uploadBackground(sourceImage);
      failedReason = '';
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
    if (!gl || !heightBytes) return;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, heightTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SW, SH, 0, gl.RGBA, gl.UNSIGNED_BYTE, heightBytes);
  }

  function uploadBackground(image) {
    if (!gl || destroyed) return;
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
    var key = String.fromCharCode(95, 95);
    var configured = window[key + 'NEXT_DATA' + key];
    configured = configured && configured.props && configured.props.pageProps && configured.props.pageProps.NOTION_CONFIG;
    var raw = configured && configured.HOME_BANNER_IMAGE;
    var next = typeof raw === 'string' && raw.trim() ? raw.trim() : imageElement && (imageElement.currentSrc || imageElement.src);
    if (!next || next === sourceUrl) { updateCover(); return; }
    sourceUrl = next; imageReady = false; sourceImage = null; canvas.style.visibility = 'hidden'; clearWater();
    var generation = ++imageGeneration;
    var image = new Image(); image.crossOrigin = 'anonymous'; image.decoding = 'async';
    image.onload = function () {
      if (destroyed || generation !== imageGeneration) return;
      sourceImage = image;
      if (!gl && !isReduced()) setupGL();
      if (gl) uploadBackground(image);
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
    mobile = isMobileViewport(); FRAME_MS = 1000 / (mobile ? 20 : 24);
    if (W === width && H === height && h1) { updateCover(); return; }
    falling.length = floaters.length = 0;
    pointerPending = pointerLast = null;
    particleLayer.textContent = '';
    W = width; H = height;
    var scale = Math.min(1, Math.sqrt((mobile ? 300000 : 720000) / (W * H)));
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    SW = Math.max(64, Math.min(520, Math.round(W / 4.5)));
    cell = W / SW; SH = Math.max(32, Math.round(H / cell));
    h1 = new Float32Array(SW * SH); h2 = new Float32Array(SW * SH); damping = new Float32Array(SW * SH); heightBytes = new Uint8Array(SW * SH * 4);
    var band = Math.max(8, Math.round(SW * .035));
    for (var y = 0; y < SH; y++) for (var x = 0; x < SW; x++) {
      var i = y * SW + x, edge = Math.min(x, y, SW - 1 - x, SH - 1 - y), t = edge >= band ? 0 : 1 - edge / band;
      damping[i] = .992 * (1 - .30 * t * t);
      heightBytes[i * 4] = 128; heightBytes[i * 4 + 1] = 0; heightBytes[i * 4 + 3] = 255;
    }
    pending.length = 0; waves.length = 0; calm = true; energy = velocityEnergy = 0; accumulator = 0;
    if (gl) { gl.viewport(0, 0, canvas.width, canvas.height); allocateHeightTexture(); gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT); }
    updateCover(); syncStats();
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
    if (energy < 4e-9 && velocityEnergy < 2e-9 && !pending.length) { calm = true; h1.fill(0); h2.fill(0); waves.length = 0; }
  }

  function renderWater() {
    if (!gl || !imageReady || destroyed) return;
    gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT);
    if (calm) { drawCount++; return; }
    var heights = h1, bytes = heightBytes, length = heights.length;
    for (var i = 0; i < length; i++) {
      var value = heights[i] / MAX_HEIGHT + .5, k = i * 4;
      var encoded = value <= 0 ? 0 : value >= 1 ? 65535 : (value * 65535 + .5) | 0;
      bytes[k] = encoded >>> 8; bytes[k + 1] = encoded & 255;
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, heightTexture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SW, SH, gl.RGBA, gl.UNSIGNED_BYTE, heightBytes); textureUploads++;
    gl.useProgram(program); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.uGrid, SW, SH); gl.uniform2f(uniforms.uSize, W, H); gl.uniform4f(uniforms.uCover, cover[0], cover[1], cover[2], cover[3]);
    var minX = W, minY = H, maxX = 0, maxY = 0, propagation = cell * Math.sqrt(.30) / STEP;
    waves.forEach(function (wave) { var r = wave.age * propagation + Math.max(60, cell * 8); minX = Math.min(minX, wave.x0 - r); maxX = Math.max(maxX, wave.x1 + r); minY = Math.min(minY, wave.y0 - r); maxY = Math.max(maxY, wave.y1 + r); });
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
  var petalColors = ['#e5a9b8', '#ebbbc5', '#f0c9ce', '#dfa6b5', '#eac0c7'];

  function petalNode(size, aspect, shape) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    node.setAttribute('viewBox', '0 0 32 40'); node.setAttribute('width', size); node.setAttribute('height', size * aspect);
    node.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none;transform-origin:center;opacity:0;';
    node.innerHTML = '<path d="' + petalShapes[shape] + '" fill="' + petalColors[Math.floor(rand(0, petalColors.length))] + '"/><path d="M17 34C13 25 14 16 18 9C14 19 15 27 17 34Z" fill="#fff8f5" opacity=".18"/>';
    return node;
  }

  function positionPetal(p, x, y, scale, tilt) {
    p.node.style.transform = 'translate3d(' + (x - p.size * .5).toFixed(2) + 'px,' + (y - p.size * p.aspect * .5).toFixed(2) + 'px,0) rotate(' + p.rotation.toFixed(2) + 'deg) scale(' + (scale * p.flip).toFixed(3) + ',' + (scale * tilt).toFixed(3) + ')';
  }

  function spawnPetal(x, y) {
    if (!canRun() || falling.length >= 4 || floaters.length >= 4) return false;
    var p = typeof x === 'number' && typeof y === 'number' ? { x: x, y: y } : landing();
    var size = rand(6, 12), aspect = rand(.90, 1.32), shape = Math.floor(rand(0, petalShapes.length));
    var node = petalNode(size, aspect, shape);
    particleLayer.appendChild(node);
    falling.push({ type: 'petal', node: node, x: p.x, y: p.y, z: 1, vz: .10, age: 0, size: size, aspect: aspect, flip: Math.random() < .5 ? -1 : 1, restTilt: rand(.62, .95), rotation: rand(-180, 180), spin: rand(-42, 42), phase: rand(0, Math.PI * 2), strength: rand(.12, .26) });
    kick();
    return true;
  }

  function spawnDrop(x, y) {
    if (!canRun() || falling.length >= 4) return false;
    var p = typeof x === 'number' && typeof y === 'number' ? { x: x, y: y } : landing();
    var node = document.createElement('div');
    var width = rand(.7, 1.1), duration = rand(.62, .80), vx = rand(-10, 16);
    node.style.cssText = 'position:absolute;left:0;top:0;width:' + width.toFixed(2) + 'px;height:32px;background:linear-gradient(to bottom,rgba(205,224,244,0),rgba(215,233,250,.17) 62%,rgba(242,250,255,.5));pointer-events:none;transform-origin:50% 100%;opacity:0;';
    particleLayer.appendChild(node);
    falling.push({ type: 'drop', node: node, x: p.x, y: p.y, x0: p.x - vx * duration, y0: p.y - H * rand(.32, .48), duration: duration, age: 0, width: width, strength: rand(.8, 1.5) });
    kick();
    return true;
  }

  function updateParticles(dt) {
    for (var i = falling.length - 1; i >= 0; i--) {
      var p = falling[i]; p.age += dt;
      if (p.type === 'drop') {
        var progress = p.age / p.duration;
        if (progress >= 1) {
          impact(p.x, p.y, p.strength, 'drop'); p.node.remove(); falling.splice(i, 1); continue;
        }
        var fall = p.y - p.y0, ease = progress * (.3 + .7 * progress);
        var dropX = p.x0 + (p.x - p.x0) * progress, dropY = p.y0 + fall * ease;
        var vy = fall * (.3 + 1.4 * progress) / p.duration, vx = (p.x - p.x0) / p.duration;
        var length = Math.max(10, Math.min(36, vy * .035));
        p.node.style.transform = 'translate3d(' + (dropX - p.width * .5).toFixed(2) + 'px,' + (dropY - 32).toFixed(2) + 'px,0) rotate(' + (-Math.atan2(vx, vy) * 180 / Math.PI).toFixed(2) + 'deg) scaleY(' + (length / 32).toFixed(3) + ')';
        p.node.style.opacity = String(Math.min(1, progress * 5));
        continue;
      }
      p.vz = Math.min(.68, p.vz + .46 * dt); p.z -= p.vz * dt;
      if (p.z <= 0) {
        p.z = 0;
        impact(p.x, p.y, p.strength, 'petal');
        falling.splice(i, 1);
        p.age = 0; p.life = rand(9, 13); p.vx = rand(-.7, 1.1); p.vy = rand(-.3, .65); p.spin = rand(-2, 2);
        positionPetal(p, p.x, p.y, 1, p.restTilt);
        floaters.push(p); if (floaters.length > 4) floaters.shift().node.remove();
        continue;
      }
      p.rotation += p.spin * dt;
      var px = p.x + Math.sin(p.age * 2.1 + p.phase) * 10 * p.z;
      var py = p.y + Math.cos(p.age * 1.65 + p.phase) * 5 * p.z;
      var scale = 1 + p.z * .08, tilt = .32 + Math.abs(Math.cos(p.age * 2 + p.phase)) * .65;
      positionPetal(p, px, py, scale, tilt);
      p.node.style.opacity = String(Math.min(.92, p.age * 2));
    }
    for (var f = floaters.length - 1; f >= 0; f--) {
      var q = floaters[f]; q.age += dt;
      if (q.age > q.life) { q.node.remove(); floaters.splice(f, 1); continue; }
      var gx = 0, gy = 0, ix = Math.floor(q.x / W * SW), iy = Math.floor(q.y / H * SH), index = iy * SW + ix;
      if (!calm && ix > 0 && ix < SW - 1 && iy > 0 && iy < SH - 1) { gx = h1[index + 1] - h1[index - 1]; gy = h1[index + SW] - h1[index - SW]; }
      q.x += q.vx * dt + gx * dt * 8; q.y += q.vy * dt + gy * dt * 8; q.rotation += dt * q.spin;
      positionPetal(q, q.x, q.y, 1, q.restTilt);
      q.node.style.opacity = String(Math.min(.88, (q.life - q.age) / 2));
    }
  }

  function stop(clear) {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (frameTimer) { clearTimeout(frameTimer); frameTimer = 0; }
    pauseSpawns();
    pointerPending = pointerLast = null;
    lastTs = 0; accumulator = 0;
    if (clear) {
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
    if (!falling.length && !floaters.length) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (frameTimer) { clearTimeout(frameTimer); frameTimer = 0; }
      lastTs = 0;
    }
  }

  function pauseSpawns() {
    var now = performance.now();
    ['rain', 'petal'].forEach(function (kind) {
      var clock = spawnClocks[kind];
      if (!clock.timer) return;
      clock.remaining = Math.max(0, clock.dueAt - now);
      clearTimeout(clock.timer); clock.timer = 0; clock.dueAt = 0;
    });
  }

  function scheduleSpawn(kind) {
    var clock = spawnClocks[kind];
    if (!canRun() || !autoEvents || clock.timer) return;
    clock.delay = clock.remaining;
    clock.dueAt = performance.now() + clock.delay;
    clock.timer = setTimeout(function () {
      clock.timer = 0; clock.dueAt = 0;
      var range = cadenceRange(kind);
      clock.remaining = rand(range[0], range[1]);
      if (!canRun() || !autoEvents) { syncStats(); return; }
      if (kind === 'rain' ? spawnDrop() : spawnPetal()) {
        clock.count++; clock.lastSpawnAt = performance.now(); clock.recentSpawns.push(clock.lastSpawnAt);
        if (clock.recentSpawns.length > 12) clock.recentSpawns.shift();
      } else clock.skipped++;
      scheduleSpawn(kind); syncStats();
    }, clock.delay);
  }

  function scheduleSpawns() {
    scheduleSpawn('rain'); scheduleSpawn('petal');
    syncStats();
  }

  function active() { return !calm || pending.length || falling.length || floaters.length || pointerPending; }
  function kick() {
    if (!canRun() || inTick || rafId || frameTimer || !active()) return;
    rafId = requestAnimationFrame(tick); syncStats();
  }
  function scheduleFrame() {
    if (!canRun() || !active()) { lastTs = 0; syncStats(); return; }
    if (rafId || frameTimer) return;
    frameTimer = setTimeout(function () { frameTimer = 0; if (canRun()) rafId = requestAnimationFrame(tick); syncStats(); }, calm && !falling.length && !pointerPending ? Math.max(83, FRAME_MS) : FRAME_MS - 8);
    syncStats();
  }
  function tick(ts) {
    rafId = 0;
    if (!canRun()) { syncStats(); return; }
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
    if (hadWaves || !calm) renderWater();
    var elapsed = performance.now() - start;
    tickCount++; totalTickMs += elapsed; maxTickMs = Math.max(maxTickMs, elapsed); recentTicks.push(performance.now());
    inTick = false; scheduleFrame();
  }

  function resume() {
    if (!canRun()) { stop(false); return; }
    if (!gl) setupGL();
    scheduleSpawns(); kick(); syncStats();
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
  function onContextLost(event) { event.preventDefault(); imageReady = false; failedReason = 'WebGL context lost; original DOM cover retained'; canvas.style.visibility = 'hidden'; clearWater(); syncStats(); }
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
    spawnDrop: spawnDrop,
    spawnPetal: spawnPetal,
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
      return {
        textureReady: imageReady, sourceUrl: sourceUrl, width: W, height: H,
        grid: [SW, SH], render: [canvas.width, canvas.height], cover: cover.slice(),
        maxHeight: maximumHeight, maxGradient: maximumGradient,
        maxDisplacementPx: 30 * maximumGradient / (1 + 1.6 * maximumGradient),
        impact: lastImpact, drawCount: drawCount, simulationSteps: fixedSteps,
        calm: calm, pendingImpacts: pending.length, autoEvents: autoEvents, cadence: cadenceSnapshot(),
        petals: falling.concat(floaters).filter(function (p) { return p.type === 'petal'; }).map(function (p) { return { x: p.x, y: p.y, width: p.size, height: p.size * p.aspect, falling: p.z > 0 }; }),
        pointerSamples: pointerSamples, pointerPending: !!pointerPending,
        activeRafCount: rafId ? 1 : 0, activeTimerCount: (frameTimer ? 1 : 0) + (spawnClocks.rain.timer ? 1 : 0) + (spawnClocks.petal.timer ? 1 : 0)
      };
    }
  };
}


  function mount(root, header) {
    if (!root) return;
    var cleanupFns = [];
    root.classList.add('lg2-enabled');
    root.classList.toggle('lg2-home', !!header);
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
        attachGlassInteraction(btnWrap, cleanupFns);
      }
    }
    attachGlassInteraction(navPill, cleanupFns);
    attachGlassInteraction(cta, cleanupFns);

    // Same-document filters keep fragment URLs independent of the CDN origin.
    var svgNode = null;
    var styleNode = null;
    var lastGlassSize = '';
    var resizeGlassTimer = 0;

    function measureGlassSize() {
      var firstTool = tools ? tools.querySelector(':scope > div') : null;
      return [navPill, cta, firstTool].map(function (el) {
        return el ? el.offsetWidth + 'x' + el.offsetHeight : '';
      }).join('/');
    }

    function syncGlassMode(rebuildMaps) {
      var reduced = isReduced();
      root.classList.toggle('lg2-reduced-motion', reduced);
      latestState.reducedMotion = reduced;

      if (supportsChromiumSvgBackdrop()) {
        var glassSize = measureGlassSize();
        var needBuild = !svgNode || !svgNode.parentNode || (rebuildMaps && glassSize !== lastGlassSize);
        if (needBuild) {
          var firstTool = tools ? tools.querySelector(':scope > div') : null;
          function layoutSize(el) {
            return el ? { width: el.offsetWidth, height: el.offsetHeight } : null;
          }
          svgNode = buildRefractionSvgDefs(
            layoutSize(navPill),
            layoutSize(cta),
            layoutSize(firstTool)
          );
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
    }
    syncGlassMode(true);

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
    syncScroll();

    function onResize() {
      syncGlassMode(false);
      syncScroll();
      if (waterApi) waterApi.resize();
      if (resizeGlassTimer) window.clearTimeout(resizeGlassTimer);
      resizeGlassTimer = window.setTimeout(function () {
        resizeGlassTimer = 0;
        if (latestState.mounted) syncGlassMode(true);
      }, 180);
    }

    function onReducedChange(ev) {
      osReduced = !!(ev && ev.matches);
      syncGlassMode();
      if (waterApi) waterApi.syncReduced();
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
      getState: function () { return Object.assign({}, latestState); },
      setForceFallback: function (flag) {
        forcedFallback = !!flag;
        syncGlassMode();
        return latestState.refractionMode;
      },
      setReducedMotion: function (flag) {
        forcedReduced = flag === null ? null : !!flag;
        syncGlassMode();
        if (waterApi) waterApi.syncReduced();
        return isReduced();
      },
      waterDebug: function () { return waterApi ? waterApi.debugState() : null; },
      setAuto: function (flag) { if (waterApi) waterApi.setAuto(flag); },
      spawnDemoDrop: function (x, y) { if (waterApi) waterApi.spawnDrop(x, y); },
      spawnDemoPetal: function (x, y) { if (waterApi) waterApi.spawnPetal(x, y); },
      remount: function () { reconcile(true); },
      destroy: function () { destroyAll(); }
    };

    activeCleanup = function () {
      if (scrollRaf) { window.cancelAnimationFrame(scrollRaf); scrollRaf = 0; }
      if (resizeGlassTimer) { window.clearTimeout(resizeGlassTimer); resizeGlassTimer = 0; }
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
      root.classList.remove('lg2-enabled', 'lg2-home', 'lg2-scrolled', 'lg2-article-hero', 'lg2-svg-refract', 'lg2-css-glass', 'lg2-reduced-motion');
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
    window.__materyLiquidGlassV2 = false;
  }

  function isRelevantNode(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.matches && node.matches('#theme-matery, header#header, #sticky-nav, .bottom-40.right-2.fixed')) return true;
    return !!(node.querySelector && node.querySelector('#theme-matery, header#header, #sticky-nav, .bottom-40.right-2.fixed'));
  }

  function reconcile(force) {
    var root = document.querySelector('#theme-matery');
    // Strictly select Home Hero header#header; NEVER match article PostHero div#header!
    var header = root ? root.querySelector('header#header') : null;
    var nav = root ? root.querySelector('#sticky-nav') : null;
    var tools = root ? root.querySelector('.bottom-40.right-2.fixed') : null;
    if (!force && root === currentRoot && header === currentHeader && nav === currentNav && tools === currentTools) return;
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    currentRoot = root;
    currentHeader = header;
    currentNav = nav;
    currentTools = tools;
    if (root) mount(root, header);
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

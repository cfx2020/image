(function () {
'use strict';
if (typeof window === 'undefined' || typeof document === 'undefined') return;
if (window.__materyLiquidGlassV2) return;
window.__materyLiquidGlassV2 = true;
var SVG_NS = 'http://www.w3.org/2000/svg';
var mqlReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
var mqlCoarse = window.matchMedia ? window.matchMedia('(pointer: coarse)') : null;
var osReduced = !!(mqlReduced && mqlReduced.matches);
var forcedReduced = null;
var forcedFallback = !!window.__MATERY_LG2_FORCE_FALLBACK__;
var currentRoot = null;
var currentHeader = null;
var currentNav = null;
var currentTools = null;
var activeCleanup = null;
var rootObserver = null;
var latestState = {
mounted: false,
isHomeHero: false,
refractionMode: 'none',
inlineRefractStylePresent: false,
sdfMaps: null,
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
function makeBevelMapDataUri(w, h, shape, bevelPx) {
var c = document.createElement('canvas');
c.width = w;
c.height = h;
var ctx = c.getContext('2d');
if (!ctx) return '';
var img = ctx.createImageData(w, h);
var d = img.data;
var hw = w * 0.5;
var hh = h * 0.5;
var r = shape === 'squircle' ? Math.min(hw, hh) * 0.64 : Math.min(hw, hh);
var bx = Math.max(0.001, hw - r);
var by = Math.max(0.001, hh - r);
var exp = shape === 'squircle' ? 4.4 : 2.0;
function sdf(px, py) {
var x = Math.abs(px - hw);
var y = Math.abs(py - hh);
if (shape === 'squircle') {
var ax = Math.max(0, x - bx);
var ay = Math.max(0, y - by);
var lp = Math.pow(Math.pow(ax, exp) + Math.pow(ay, exp), 1 / exp);
var inside = Math.min(Math.max(x - hw, y - hh), 0);
return (ax > 0 || ay > 0) ? (lp - r) : inside;
}
var qx = Math.max(0, x - (hw - hh));
var dist = Math.sqrt(qx * qx + y * y) - hh;
return dist;
}
for (var y = 0; y < h; y++) {
for (var x = 0; x < w; x++) {
var idx = (y * w + x) * 4;
var sd = sdf(x + 0.5, y + 0.5);
var inward = -sd;
var rx = 128;
var gy = 128;
if (inward > -1 && inward < bevelPx) {
var u = Math.max(0, Math.min(1, inward / bevelPx));
var mag = Math.pow(1 - u, 1.85);
var gx = sdf(x + 1.5, y + 0.5) - sdf(x - 0.5, y + 0.5);
var gyy = sdf(x + 0.5, y + 1.5) - sdf(x + 0.5, y - 0.5);
var len = Math.sqrt(gx * gx + gyy * gyy) || 1;
var nx = gx / len;
var ny = gyy / len;
rx = Math.max(0, Math.min(255, Math.round(128 - nx * mag * 120)));
gy = Math.max(0, Math.min(255, Math.round(128 - ny * mag * 120)));
}
d[idx] = rx;
d[idx + 1] = gy;
d[idx + 2] = 128;
d[idx + 3] = 255;
}
}
ctx.putImageData(img, 0, 0);
try {
return c.toDataURL('image/png');
} catch (e) {
return '';
}
}
function createSvgFilterDef(id, mapUri, blurStd, scaleR, scaleG, scaleB) {
var f = document.createElementNS(SVG_NS, 'filter');
f.setAttribute('id', id);
f.setAttribute('x', '0%');
f.setAttribute('y', '0%');
f.setAttribute('width', '100%');
f.setAttribute('height', '100%');
f.setAttribute('color-interpolation-filters', 'sRGB');
function el(tag, attrs) {
var node = document.createElementNS(SVG_NS, tag);
for (var k in attrs) {
if (Object.prototype.hasOwnProperty.call(attrs, k)) {
node.setAttribute(k, String(attrs[k]));
}
}
return node;
}
f.appendChild(el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: blurStd, result: 'soft' }));
f.appendChild(el('feImage', {
href: mapUri,
preserveAspectRatio: 'none',
x: '0%',
y: '0%',
width: '100%',
height: '100%',
result: 'dmap'
}));
f.appendChild(el('feDisplacementMap', {
in: 'soft', in2: 'dmap', scale: scaleR, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dispR'
}));
f.appendChild(el('feColorMatrix', {
in: 'dispR', type: 'matrix',
values: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
result: 'chR'
}));
f.appendChild(el('feDisplacementMap', {
in: 'soft', in2: 'dmap', scale: scaleG, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dispG'
}));
f.appendChild(el('feColorMatrix', {
in: 'dispG', type: 'matrix',
values: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
result: 'chG'
}));
f.appendChild(el('feDisplacementMap', {
in: 'soft', in2: 'dmap', scale: scaleB, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dispB'
}));
f.appendChild(el('feColorMatrix', {
in: 'dispB', type: 'matrix',
values: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
result: 'chB'
}));
f.appendChild(el('feBlend', { in: 'chR', in2: 'chG', mode: 'screen', result: 'rg' }));
f.appendChild(el('feBlend', { in: 'rg', in2: 'chB', mode: 'screen', result: 'rgb' }));
return f;
}
function buildRefractionSvgDefs(navRect, ctaRect, toolRect) {
var existing = document.getElementById('lg2-svg-defs');
if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
var navH = 36;
var navAspect = (navRect && navRect.width > 0 && navRect.height > 0) ? (navRect.width / navRect.height) : 18;
var navW = Math.max(96, Math.min(768, Math.round(navH * navAspect)));
var navBevel = Math.max(8, Math.round(navH * 0.34));
var pillH = 44;
var pillAspect = (ctaRect && ctaRect.width > 0 && ctaRect.height > 0) ? (ctaRect.width / ctaRect.height) : 3.2;
var pillW = Math.max(88, Math.min(240, Math.round(pillH * pillAspect)));
var pillBevel = Math.max(10, Math.round(pillH * 0.34));
var sqSize = 72;
var sqBevel = 19;
var navUri = makeBevelMapDataUri(navW, navH, 'capsule', navBevel);
var pillUri = makeBevelMapDataUri(pillW, pillH, 'capsule', pillBevel);
var squircleUri = makeBevelMapDataUri(sqSize, sqSize, 'squircle', sqBevel);
if (!navUri || !pillUri || !squircleUri) return null;
latestState.sdfMaps = {
nav: navW + 'x' + navH + ' (aspect ' + (navW / navH).toFixed(2) + ', bevel ' + navBevel + 'px)',
pill: pillW + 'x' + pillH + ' (aspect ' + (pillW / pillH).toFixed(2) + ', bevel ' + pillBevel + 'px)',
squircle: sqSize + 'x' + sqSize + ' (bevel ' + sqBevel + 'px)',
totalPixels: navW * navH + pillW * pillH + sqSize * sqSize
};
var svg = document.createElementNS(SVG_NS, 'svg');
svg.setAttribute('id', 'lg2-svg-defs');
svg.setAttribute('width', '0');
svg.setAttribute('height', '0');
svg.setAttribute('aria-hidden', 'true');
svg.setAttribute('focusable', 'false');
svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;opacity:0;z-index:-1;';
var defs = document.createElementNS(SVG_NS, 'defs');
defs.appendChild(createSvgFilterDef('lg2-refract-nav', navUri, 1.7, 10.5, 13.0, 15.5));
defs.appendChild(createSvgFilterDef('lg2-refract-pill', pillUri, 1.35, 14.5, 17.5, 20.5));
defs.appendChild(createSvgFilterDef('lg2-refract-squircle', squircleUri, 1.2, 15.5, 18.8, 22.0));
svg.appendChild(defs);
document.body.appendChild(svg);
return svg;
}
function buildInlineRefractStyle() {
var existing = document.getElementById('lg2-refract-style');
if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
var st = document.createElement('style');
st.id = 'lg2-refract-style';
st.textContent =
'#theme-matery.lg2-enabled.lg2-svg-refract #sticky-nav > div:first-child{' +
'-webkit-backdrop-filter:url(#lg2-refract-nav) saturate(155%) contrast(1.03);' +
'backdrop-filter:url(#lg2-refract-nav) saturate(155%) contrast(1.03);' +
'}' +
'#theme-matery.lg2-enabled.lg2-svg-refract header#header .glassmorphism{' +
'-webkit-backdrop-filter:url(#lg2-refract-pill) saturate(162%) contrast(1.05);' +
'backdrop-filter:url(#lg2-refract-pill) saturate(162%) contrast(1.05);' +
'}' +
'#theme-matery.lg2-enabled.lg2-svg-refract .bottom-40.right-2.fixed > div{' +
'-webkit-backdrop-filter:url(#lg2-refract-squircle) saturate(165%) contrast(1.05);' +
'backdrop-filter:url(#lg2-refract-squircle) saturate(165%) contrast(1.05);' +
'}';
(document.head || document.documentElement).appendChild(st);
return st;
}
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
function mountOverheadWater(header, cleanupFns) {
var stage = document.createElement('div');
stage.className = 'lg2-water-stage';
stage.setAttribute('aria-hidden', 'true');
stage.innerHTML =
'<canvas class="lg2-water-canvas"></canvas>' +
'<div class="lg2-water-scrim"></div>';
header.appendChild(stage);
var canvas = stage.querySelector('canvas');
var ctx = canvas ? canvas.getContext('2d', { alpha: true }) : null;
if (!ctx) {
cleanupFns.push(function () {
if (stage.parentNode) stage.parentNode.removeChild(stage);
});
return null;
}
var W = 1, H = 1, sx = 1, sy = 1;
var inView = true;
var destroyed = false;
var rafId = 0;
var frameTimer = 0;
var spawnTimer = 0;
var introTimers = [];
var lastTs = 0;
var FRAME_MS = 1000 / 26;
var totalTickMs = 0;
var tickCount = 0;
var maxTickMs = 0;
var tickTimestamps = [];
var falling = [];
var ripples = [];
var floaters = [];
var PETAL_COLORS_LIGHT = [
{ fill: 'rgba(255, 226, 234, 0.94)', rim: 'rgba(244, 167, 185, 0.78)', vein: 'rgba(229, 134, 160, 0.45)' },
{ fill: 'rgba(254, 212, 224, 0.92)', rim: 'rgba(236, 146, 172, 0.76)', vein: 'rgba(218, 120, 148, 0.42)' },
{ fill: 'rgba(255, 241, 245, 0.95)', rim: 'rgba(244, 167, 185, 0.70)', vein: 'rgba(232, 148, 172, 0.38)' }
];
var PETAL_COLORS_DARK = [
{ fill: 'rgba(254, 214, 226, 0.84)', rim: 'rgba(255, 238, 244, 0.56)', vein: 'rgba(214, 132, 160, 0.40)' },
{ fill: 'rgba(244, 182, 200, 0.80)', rim: 'rgba(254, 223, 225, 0.52)', vein: 'rgba(198, 114, 144, 0.38)' }
];
function isDark() {
return document.documentElement.classList.contains('dark');
}
function rand(a, b) {
return a + Math.random() * (b - a);
}
function resize() {
var rect = header.getBoundingClientRect();
W = Math.max(1, rect.width);
H = Math.max(1, rect.height);
var mobile = isMobileViewport();
var maxPixels = mobile ? 96000 : 256000;
var scale = Math.min(1, Math.sqrt(maxPixels / (W * H)));
var cw = Math.max(1, Math.round(W * scale));
var ch = Math.max(1, Math.round(H * scale));
canvas.width = cw;
canvas.height = ch;
sx = cw / W;
sy = ch / H;
latestState.canvasWidth = cw;
latestState.canvasHeight = ch;
}
function syncStats() {
latestState.activeRipples = ripples.length;
latestState.fallingCount = falling.length;
latestState.floatingPetals = floaters.length;
latestState.waterPaused = !(rafId || frameTimer);
latestState.activeRafCount = rafId ? 1 : 0;
latestState.activeTimerCount = (frameTimer ? 1 : 0) + (spawnTimer ? 1 : 0) + introTimers.length;
latestState.tickCount = tickCount;
latestState.avgTickMs = tickCount ? Number((totalTickMs / tickCount).toFixed(3)) : 0;
latestState.maxTickMs = Number(maxTickMs.toFixed(3));
var now = performance.now();
while (tickTimestamps.length && now - tickTimestamps[0] > 1000) tickTimestamps.shift();
latestState.recentTicksPerSec = latestState.waterPaused ? 0 : tickTimestamps.length;
}
function stopLoop(clearScene) {
for (var t = 0; t < introTimers.length; t++) window.clearTimeout(introTimers[t]);
introTimers.length = 0;
if (spawnTimer) { window.clearTimeout(spawnTimer); spawnTimer = 0; }
if (frameTimer) { window.clearTimeout(frameTimer); frameTimer = 0; }
if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
lastTs = 0;
if (clearScene) {
falling.length = 0;
ripples.length = 0;
floaters.length = 0;
ctx.setTransform(1, 0, 0, 1, 0, 0);
ctx.clearRect(0, 0, canvas.width, canvas.height);
}
syncStats();
}
function canRun() {
return !destroyed && !isReduced() && !document.hidden && inView;
}
function kickLoop() {
if (!canRun() || rafId || frameTimer) return;
rafId = window.requestAnimationFrame(tick);
syncStats();
}
function scheduleNextFrame() {
if (!canRun() || rafId || frameTimer) return;
frameTimer = window.setTimeout(function () {
frameTimer = 0;
if (canRun() && !rafId) {
rafId = window.requestAnimationFrame(tick);
}
}, FRAME_MS);
}
function pickLandingPoint(avoidCenter) {
for (var tries = 0; tries < 6; tries++) {
var x = rand(W * 0.08, W * 0.92);
var y = rand(H * 0.14, H * 0.88);
if (!avoidCenter) return { x: x, y: y };
var dx = (x - W * 0.5) / (W * 0.20);
var dy = (y - H * 0.48) / (H * 0.16);
if (dx * dx + dy * dy > 1.05 || tries === 5) return { x: x, y: y };
}
return { x: W * 0.25, y: H * 0.35 };
}
function createRipple(x, y, kind) {
if (ripples.length >= 6) ripples.shift();
var isPetal = kind === 'petal';
var isClick = kind === 'click';
ripples.push({
x: x,
y: y,
age: 0,
life: isPetal ? 2.55 : (isClick ? 2.9 : 2.65),
speed: isPetal ? 36 : (isClick ? 56 : 52),
amp: isPetal ? 0.54 : (isClick ? 0.96 : 0.88),
rings: isPetal ? 2 : 3,
splash: !isPetal,
crownSeed: Math.random() * Math.PI * 2
});
kickLoop();
}
function spawnDrop(x, y) {
if (falling.length >= 3) return;
var pt = (typeof x === 'number' && typeof y === 'number') ? { x: x, y: y } : pickLandingPoint(true);
falling.push({
type: 'drop',
x: pt.x,
y: pt.y,
z: 1.0,
vz: 1.05,
g: 4.8,
size: rand(3.2, 4.4)
});
kickLoop();
}
function spawnPetal(x, y) {
if (falling.length >= 3) return;
var pt = (typeof x === 'number' && typeof y === 'number') ? { x: x, y: y } : pickLandingPoint(true);
falling.push({
type: 'petal',
x: pt.x,
y: pt.y,
z: 1.0,
vz: 0.28,
g: 0.42,
age: 0,
swayAmp: rand(12, 22),
swayFreq: rand(2.6, 3.8),
swayPhase: rand(0, Math.PI * 2),
rot: rand(0, Math.PI * 2),
spin: rand(-1.3, 1.3),
size: rand(6.2, 8.6),
colorIdx: Math.floor(Math.random() * 3)
});
kickLoop();
}
function spawnFloater(x, y, rot, size, colorIdx) {
if (floaters.length >= 4) floaters.shift();
floaters.push({
x: x,
y: y,
vx: rand(2.6, 5.4),
vy: rand(1.1, 2.8),
rot: rot,
spin: rand(-0.14, 0.14),
size: size,
colorIdx: colorIdx,
age: 0,
life: rand(13.5, 18.5)
});
}
function scheduleSpawn(delayMs) {
if (!canRun() || spawnTimer) return;
var wait = typeof delayMs === 'number' ? delayMs : rand(2500, 4600);
spawnTimer = window.setTimeout(function () {
spawnTimer = 0;
if (!canRun()) return;
var pickPetal = floaters.length < 4 && Math.random() < 0.44;
if (pickPetal) spawnPetal();
else spawnDrop();
scheduleSpawn();
}, wait);
}
function drawSakuraPetal(x, y, size, rot, tiltScale, alpha, colorIdx, floating) {
var palette = isDark() ? PETAL_COLORS_DARK : PETAL_COLORS_LIGHT;
var col = palette[colorIdx % palette.length];
ctx.save();
ctx.translate(x, y);
ctx.rotate(rot);
ctx.scale(1, Math.max(0.38, tiltScale));
ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
if (floating) {
ctx.beginPath();
ctx.arc(0, 0, size * 1.18, 0, Math.PI * 2);
ctx.strokeStyle = isDark() ? 'rgba(255, 240, 246, 0.22)' : 'rgba(255, 255, 255, 0.50)';
ctx.lineWidth = 1.0;
ctx.stroke();
}
var s = size;
ctx.beginPath();
ctx.moveTo(0, s * 0.92);
ctx.bezierCurveTo(-s * 0.95, s * 0.35, -s * 0.92, -s * 0.72, -s * 0.20, -s * 0.92);
ctx.lineTo(0, -s * 0.56);
ctx.lineTo(s * 0.20, -s * 0.92);
ctx.bezierCurveTo(s * 0.92, -s * 0.72, s * 0.95, s * 0.35, 0, s * 0.92);
ctx.closePath();
ctx.fillStyle = col.fill;
ctx.fill();
ctx.lineWidth = 0.75;
ctx.strokeStyle = col.rim;
ctx.stroke();
ctx.beginPath();
ctx.moveTo(0, s * 0.65);
ctx.lineTo(0, -s * 0.35);
ctx.strokeStyle = col.vein;
ctx.lineWidth = 0.65;
ctx.stroke();
ctx.restore();
}
function tick(ts) {
rafId = 0;
if (!canRun()) {
syncStats();
return;
}
if (lastTs && ts - lastTs < FRAME_MS * 0.85) {
scheduleNextFrame();
return;
}
var tickStart = performance.now();
var dt = lastTs ? Math.min(0.08, (ts - lastTs) / 1000) : 0.036;
lastTs = ts;
var dark = isDark();
ctx.setTransform(sx, 0, 0, sy, 0, 0);
ctx.clearRect(0, 0, W, H);
for (var i = ripples.length - 1; i >= 0; i--) {
var rp = ripples[i];
rp.age += dt;
if (rp.age >= rp.life) {
ripples.splice(i, 1);
continue;
}
var progress = rp.age / rp.life;
if (rp.splash && rp.age < 0.22) {
var sp = rp.age / 0.22;
var spAlpha = (1 - sp) * 0.78;
ctx.save();
ctx.fillStyle = dark
? 'rgba(255, 246, 250, ' + spAlpha.toFixed(3) + ')'
: 'rgba(255, 255, 255, ' + spAlpha.toFixed(3) + ')';
ctx.beginPath();
ctx.arc(rp.x, rp.y, (1 - sp * 0.65) * 2.4, 0, Math.PI * 2);
ctx.fill();
for (var b = 0; b < 4; b++) {
var ang = rp.crownSeed + b * (Math.PI * 0.5);
var dist = 3.5 + sp * 11;
ctx.beginPath();
ctx.arc(rp.x + Math.cos(ang) * dist, rp.y + Math.sin(ang) * dist, Math.max(0.7, (1 - sp) * 1.4), 0, Math.PI * 2);
ctx.fill();
}
ctx.restore();
}
for (var k = 0; k < rp.rings; k++) {
var lag = k * 0.17;
var t = rp.age - lag;
if (t <= 0) continue;
var rad = 3.5 + rp.speed * Math.pow(t, 0.88);
var ringScale = k === 0 ? 1.0 : (k === 1 ? 0.64 : 0.38);
var env = Math.exp(-1.15 * t) / Math.sqrt(1 + rad / 26);
var fadeOut = Math.max(0, 1 - Math.pow(progress, 2.2));
var alpha = rp.amp * ringScale * env * fadeOut;
if (alpha < 0.015) continue;
var lw = Math.max(0.65, (1.75 - k * 0.38) * (1 - progress * 0.42));
ctx.beginPath();
ctx.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
ctx.lineWidth = lw * 1.5;
ctx.strokeStyle = dark
? 'rgba(186, 214, 255, ' + (alpha * 0.22).toFixed(3) + ')'
: 'rgba(255, 255, 255, ' + (alpha * 0.34).toFixed(3) + ')';
ctx.stroke();
ctx.beginPath();
ctx.arc(rp.x, rp.y, rad, -2.35, -0.45);
ctx.lineWidth = lw * 1.15;
ctx.strokeStyle = dark
? 'rgba(254, 232, 240, ' + Math.min(0.85, alpha * 0.82).toFixed(3) + ')'
: 'rgba(255, 255, 255, ' + Math.min(0.92, alpha * 0.96).toFixed(3) + ')';
ctx.stroke();
ctx.beginPath();
ctx.arc(rp.x, rp.y, Math.max(1, rad - lw * 0.7), 0.75, 2.65);
ctx.lineWidth = lw;
ctx.strokeStyle = dark
? 'rgba(10, 14, 30, ' + Math.min(0.55, alpha * 0.56).toFixed(3) + ')'
: 'rgba(64, 108, 156, ' + Math.min(0.46, alpha * 0.46).toFixed(3) + ')';
ctx.stroke();
}
}
for (var f = floaters.length - 1; f >= 0; f--) {
var fl = floaters[f];
fl.age += dt;
if (fl.age >= fl.life) {
floaters.splice(f, 1);
continue;
}
for (var rIdx = 0; rIdx < ripples.length; rIdx++) {
var wave = ripples[rIdx];
var waveR = 3.5 + wave.speed * Math.pow(Math.max(0.01, wave.age), 0.88);
var dx = fl.x - wave.x;
var dy = fl.y - wave.y;
var dist = Math.sqrt(dx * dx + dy * dy);
if (Math.abs(dist - waveR) < 10 && dist > 1) {
var push = (1 - wave.age / wave.life) * 8.5 * dt;
fl.x += (dx / dist) * push;
fl.y += (dy / dist) * push;
fl.rot += 0.25 * dt;
}
}
fl.x += fl.vx * dt;
fl.y += fl.vy * dt + Math.sin(fl.age * 0.9 + f) * 0.8 * dt;
fl.rot += fl.spin * dt;
var flAlpha = 1;
if (fl.age > fl.life - 2.4) flAlpha = Math.max(0, (fl.life - fl.age) / 2.4);
if (fl.x > W + 24 || fl.y > H + 24) {
floaters.splice(f, 1);
continue;
}
ctx.save();
ctx.fillStyle = dark ? 'rgba(8, 10, 22, ' + (0.28 * flAlpha).toFixed(3) + ')' : 'rgba(54, 90, 128, ' + (0.16 * flAlpha).toFixed(3) + ')';
ctx.beginPath();
ctx.ellipse(fl.x + 2.2, fl.y + 2.8, fl.size * 0.85, fl.size * 0.65, fl.rot, 0, Math.PI * 2);
ctx.fill();
ctx.restore();
drawSakuraPetal(fl.x, fl.y, fl.size, fl.rot, 0.95, flAlpha, fl.colorIdx, true);
}
for (var n = falling.length - 1; n >= 0; n--) {
var it = falling[n];
it.vz += it.g * dt;
it.z -= it.vz * dt;
if (it.type === 'drop') {
if (it.z <= 0) {
createRipple(it.x, it.y, 'drop');
falling.splice(n, 1);
continue;
}
var dScale = 1 + it.z * 0.85;
var shadowOff = it.z * 14;
var visAlpha = Math.min(0.88, (1.15 - it.z * 0.65));
ctx.beginPath();
ctx.arc(it.x + shadowOff * 0.55, it.y + shadowOff * 0.72, it.size * (0.7 + it.z * 0.5), 0, Math.PI * 2);
ctx.fillStyle = dark
? 'rgba(8, 12, 26, ' + (0.18 * (1 - it.z * 0.5)).toFixed(3) + ')'
: 'rgba(56, 94, 136, ' + (0.14 * (1 - it.z * 0.5)).toFixed(3) + ')';
ctx.fill();
var dr = it.size * dScale;
var grad = ctx.createRadialGradient(it.x - dr * 0.3, it.y - dr * 0.3, dr * 0.1, it.x, it.y, dr);
grad.addColorStop(0, 'rgba(255, 255, 255, ' + (visAlpha * 0.95).toFixed(3) + ')');
grad.addColorStop(0.55, 'rgba(218, 240, 255, ' + (visAlpha * 0.45).toFixed(3) + ')');
grad.addColorStop(1, 'rgba(180, 218, 252, 0)');
ctx.beginPath();
ctx.arc(it.x, it.y, dr, 0, Math.PI * 2);
ctx.fillStyle = grad;
ctx.fill();
} else {
it.age += dt;
it.rot += it.spin * dt;
if (it.z <= 0) {
createRipple(it.x, it.y, 'petal');
spawnFloater(it.x, it.y, it.rot, it.size, it.colorIdx);
falling.splice(n, 1);
continue;
}
var sway = Math.sin(it.age * it.swayFreq + it.swayPhase) * it.swayAmp * it.z;
var px = it.x + sway;
var py = it.y + Math.cos(it.age * it.swayFreq * 0.7 + it.swayPhase) * (it.swayAmp * 0.45) * it.z;
var pScale = 1 + it.z * 0.55;
var pShadowOff = it.z * 18;
var pAlpha = Math.min(0.95, 1.15 - it.z * 0.45);
ctx.save();
ctx.fillStyle = dark
? 'rgba(8, 10, 22, ' + (0.20 * (1 - it.z * 0.5)).toFixed(3) + ')'
: 'rgba(56, 92, 130, ' + (0.14 * (1 - it.z * 0.5)).toFixed(3) + ')';
ctx.beginPath();
ctx.ellipse(
it.x + sway * 0.35 + pShadowOff * 0.45,
it.y + pShadowOff * 0.65,
it.size * 0.85,
it.size * 0.58,
it.rot,
0,
Math.PI * 2
);
ctx.fill();
ctx.restore();
drawSakuraPetal(px, py, it.size * pScale, it.rot, 0.65 + 0.35 * Math.abs(Math.cos(it.age * 2.2)), pAlpha, it.colorIdx, false);
}
}
var elapsed = performance.now() - tickStart;
tickCount += 1;
totalTickMs += elapsed;
if (elapsed > maxTickMs) maxTickMs = elapsed;
tickTimestamps.push(performance.now());
if (falling.length || ripples.length || floaters.length) {
scheduleNextFrame();
} else {
lastTs = 0;
}
syncStats();
}
function onHeaderClick(ev) {
if (!canRun()) return;
if (ev.target && ev.target.closest && ev.target.closest('a,button,.glassmorphism,.lg2-glass-cta,input,textarea,select')) {
return;
}
var rect = header.getBoundingClientRect();
createRipple(ev.clientX - rect.left, ev.clientY - rect.top, 'click');
}
header.addEventListener('click', onHeaderClick, { passive: true });
resize();
var io = null;
if (window.IntersectionObserver) {
io = new window.IntersectionObserver(function (entries) {
var visible = !!(entries[0] && entries[0].isIntersecting);
if (visible === inView) return;
inView = visible;
if (inView && canRun()) {
scheduleSpawn(700);
if (falling.length || ripples.length || floaters.length) kickLoop();
} else {
stopLoop(false);
}
}, { threshold: 0.02 });
io.observe(header);
}
var ro = null;
if (window.ResizeObserver) {
ro = new window.ResizeObserver(resize);
ro.observe(header);
}
function onVisibility() {
if (document.hidden) {
stopLoop(false);
} else if (canRun()) {
scheduleSpawn(800);
if (falling.length || ripples.length || floaters.length) kickLoop();
}
}
document.addEventListener('visibilitychange', onVisibility);
if (canRun()) {
var t1 = window.setTimeout(function () {
var idx = introTimers.indexOf(t1);
if (idx >= 0) introTimers.splice(idx, 1);
if (canRun()) spawnDrop();
}, 450);
var t2 = window.setTimeout(function () {
var idx = introTimers.indexOf(t2);
if (idx >= 0) introTimers.splice(idx, 1);
if (canRun()) spawnPetal();
}, 1350);
introTimers.push(t1, t2);
scheduleSpawn(3200);
}
cleanupFns.push(function () {
destroyed = true;
stopLoop(true);
if (io) io.disconnect();
if (ro) ro.disconnect();
header.removeEventListener('click', onHeaderClick);
document.removeEventListener('visibilitychange', onVisibility);
if (stage.parentNode) stage.parentNode.removeChild(stage);
});
return {
resize: resize,
spawnDrop: spawnDrop,
spawnPetal: spawnPetal,
syncReduced: function () {
if (isReduced()) stopLoop(true);
else if (canRun()) {
scheduleSpawn(600);
spawnDrop();
}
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
var svgNode = null;
var styleNode = null;
var lastNavAspect = 0;
var resizeSdfTimer = 0;
function measureAspect(el) {
if (!el) return 0;
var r = el.getBoundingClientRect();
return (r.width > 0 && r.height > 0) ? (r.width / r.height) : 0;
}
function syncGlassMode(rebuildSdf) {
var reduced = isReduced();
root.classList.toggle('lg2-reduced-motion', reduced);
latestState.reducedMotion = reduced;
if (supportsChromiumSvgBackdrop()) {
var navAspect = measureAspect(navPill);
var needBuild = !svgNode || !svgNode.parentNode || (rebuildSdf && navAspect > 0 && Math.abs(navAspect - lastNavAspect) > 0.18);
if (needBuild) {
var firstTool = tools ? tools.querySelector(':scope > div') : null;
svgNode = buildRefractionSvgDefs(
navPill ? navPill.getBoundingClientRect() : null,
cta ? cta.getBoundingClientRect() : null,
firstTool ? firstTool.getBoundingClientRect() : null
);
lastNavAspect = navAspect;
}
if (!styleNode || !styleNode.parentNode) styleNode = buildInlineRefractStyle();
root.classList.add('lg2-svg-refract');
root.classList.remove('lg2-css-glass');
latestState.refractionMode = 'chromium-svg-displacement-rgb';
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
lastNavAspect = 0;
latestState.sdfMaps = null;
root.classList.remove('lg2-svg-refract');
root.classList.add('lg2-css-glass');
latestState.refractionMode = 'css-optical-fallback';
latestState.inlineRefractStylePresent = false;
}
}
syncGlassMode(true);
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
if (resizeSdfTimer) window.clearTimeout(resizeSdfTimer);
resizeSdfTimer = window.setTimeout(function () {
resizeSdfTimer = 0;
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
spawnDemoDrop: function (x, y) { if (waterApi) waterApi.spawnDrop(x, y); },
spawnDemoPetal: function (x, y) { if (waterApi) waterApi.spawnPetal(x, y); },
remount: function () { reconcile(true); },
destroy: function () { destroyAll(); }
};
activeCleanup = function () {
if (scrollRaf) { window.cancelAnimationFrame(scrollRaf); scrollRaf = 0; }
if (resizeSdfTimer) { window.clearTimeout(resizeSdfTimer); resizeSdfTimer = 0; }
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
root.classList.remove('lg2-enabled', 'lg2-home', 'lg2-scrolled', 'lg2-svg-refract', 'lg2-css-glass', 'lg2-reduced-motion');
latestState.mounted = false;
latestState.isHomeHero = false;
latestState.inlineRefractStylePresent = false;
latestState.sdfMaps = null;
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

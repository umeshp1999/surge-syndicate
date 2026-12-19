// SURGE DJ console print, resolution-independent (task 121).
//
// The plate/cap print is NOT a picture any more: print/print_sdf.webp holds four signed-distance channels (bone, red, grey, dim ink)
// of every legend, scale mark, dot and logo; the fragment shader turns the distance into coverage with a one-pixel edge, so a legend
// is as sharp at x4 as at x1. The anodised metal under it is a tiny seamless brushed grain (grain.png, 32 mm tile) that also
// perturbs the normal, so the metal keeps real detail up close. The jog thorn relief is one 3072 px height map (R8) shaded
// as a real bump (height in metres), plus an analytic red ring.
import * as THREE from 'three';

const BASE = new URL('./print/', import.meta.url);
const PARS = /* glsl */ `
uniform sampler2D sdfTex, grainTex;
uniform vec3 inkBone, inkRed, inkGrey, inkDim;
uniform vec2 grainRep;
uniform float sdfBias, grainAmp;
float surgeGrain(vec2 uv) { return texture2D(grainTex, uv * grainRep).r; }
vec3 surgePrint(vec2 uv) {
  vec4 s = texture2D(sdfTex, uv, sdfBias);
  vec4 aa = fwidth(s) * 0.5 + 0.0015;
  vec4 c = 1.0 - smoothstep(0.5 - aa, 0.5 + aa, s);               // ink where the distance is below the 0.5 edge
  float g = texture2D(grainTex, uv * grainRep).r;
  vec3 col = vec3(g);
  col = mix(col, inkDim, c.a);
  col = mix(col, inkGrey, c.b);
  col = mix(col, inkBone, c.r);
  col = mix(col, inkRed, c.g);
  return col;
}
`;

const BUMP = /* glsl */ `
vec3 surgeBump(vec3 surfPos, vec3 surfNorm, float h, float faceDirection) {      // h in metres: a real slope, whatever the zoom
  vec3 sx = dFdx(surfPos), sy = dFdy(surfPos);
  vec3 R1 = cross(sy, surfNorm), R2 = cross(surfNorm, sx);
  float fDet = dot(sx, R1) * faceDirection;
  vec3 grad = sign(fDet) * (dFdx(h) * R1 + dFdy(h) * R2);
  return normalize(abs(fDet) * surfNorm - grad);
}
`;

const JOG_PARS = /* glsl */ `
uniform sampler2D jogHeight;
uniform float jogRelief;      // metres of height at 1.0
float surgeJogH(vec2 uv) { return texture2D(jogHeight, uv).r; }
`;

const lin = (rgb) => new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
const swap = (src, what, to) => { if (!src.includes(what)) throw new Error(`print-material: chunk ${what} not found`); return src.replace(what, to); };

async function gray(url) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const px = g.getImageData(0, 0, bmp.width, bmp.height).data, out = new Uint8Array(bmp.width * bmp.height);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4];
  const width = bmp.width, height = bmp.height;
  bmp.close?.();
  return { data: out, width, height };
}

/** Load the atlas, grain and jog height, and swap the shaders of the plate, cap and jog materials in `root`. Returns what it did (for tests). */
export async function applyPrint(root, renderer, { jogRelief = 0.00057 } = {}) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const [meta, sdfBmp, grainImg, jogImg] = await Promise.all([
    fetch(new URL('print_sdf.json', BASE)).then((r) => r.json()),
    fetch(new URL('print_sdf.webp', BASE)).then((r) => r.blob()).then((b) => createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })),
    new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = new URL('grain.png', BASE).href; }),
    gray(new URL('jog_height.png', BASE)),
  ]);
  const sdf = new THREE.Texture(sdfBmp);
  Object.assign(sdf, { flipY: false, colorSpace: THREE.NoColorSpace, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: aniso, needsUpdate: true });
  const grain = new THREE.Texture(grainImg);
  Object.assign(grain, { flipY: false, colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: aniso, needsUpdate: true });
  const jog = new THREE.DataTexture(jogImg.data, jogImg.width, jogImg.height, THREE.RedFormat, THREE.UnsignedByteType);
  Object.assign(jog, { flipY: false, colorSpace: THREE.NoColorSpace, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: aniso, needsUpdate: true });

  const tiny = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);     // keeps USE_MAP (vMapUv) alive; never sampled
  tiny.needsUpdate = true;
  const uniforms = {
    sdfTex: { value: sdf }, grainTex: { value: grain }, grainRep: { value: new THREE.Vector2(meta.plate_mm[0] / meta.grain_mm, meta.plate_mm[1] / meta.grain_mm) },
    inkBone: { value: lin(meta.colors.bone) }, inkRed: { value: lin(meta.colors.red) }, inkGrey: { value: lin(meta.colors.grey) }, inkDim: { value: lin(meta.colors.dim) },
    sdfBias: { value: -0.35 }, grainAmp: { value: 0.000012 },
  };
  const done = { plate: 0, cap: 0, jog: 0 };
  root.traverse((o) => {
    const m = o.material;
    if (!m || !m.isMeshStandardMaterial) return;
    if (m.name === 'plate_anodised' || m.name === 'cap_print') {
      m.map?.dispose(); m.map = tiny;
      m.emissiveMap = null;
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.fragmentShader = swap(sh.fragmentShader, '#include <common>', `#include <common>\n${BUMP}${PARS}`);
        sh.fragmentShader = swap(sh.fragmentShader, '#include <map_fragment>', 'vec3 printLin = surgePrint(vMapUv); diffuseColor.rgb *= printLin;');
        sh.fragmentShader = swap(sh.fragmentShader, '#include <emissivemap_fragment>', 'totalEmissiveRadiance *= printLin;');
        sh.fragmentShader = swap(sh.fragmentShader, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n  normal = surgeBump(-vViewPosition, normal, (surgeGrain(vMapUv) * 255.0) * grainAmp, faceDirection);`);
      };
      m.customProgramCacheKey = () => 'surge-print-plate';
      m.needsUpdate = true;
      done[m.name === 'cap_print' ? 'cap' : 'plate']++;
    } else if (m.name === 'jog_thorn') {
      m.map?.dispose(); m.normalMap?.dispose(); m.map = tiny; m.normalMap = null;
      m.onBeforeCompile = (sh) => {
        sh.uniforms.jogHeight = { value: jog };
        sh.uniforms.jogRelief = { value: jogRelief };
        sh.fragmentShader = swap(sh.fragmentShader, '#include <common>', `#include <common>\n${BUMP}${JOG_PARS}`);
        sh.fragmentShader = swap(sh.fragmentShader, '#include <map_fragment>', `
          float jh = surgeJogH(vMapUv);
          vec3 jogSrgb = vec3(26.0, 26.0, 29.0) / 255.0 + jh * vec3(168.0, 168.0, 174.0) / 255.0;
          float rr = length(vMapUv - 0.5) * 2.0, rw = fwidth(rr) + 1e-4;
          float ring = smoothstep(0.958 - rw, 0.958 + rw, rr) * (1.0 - smoothstep(0.978 - rw, 0.978 + rw, rr));
          jogSrgb = mix(jogSrgb, vec3(227.0, 20.0, 31.0) / 255.0, ring);
          diffuseColor.rgb *= sRGBTransferEOTF(vec4(jogSrgb, 1.0)).rgb;`);
        sh.fragmentShader = swap(sh.fragmentShader, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n  normal = surgeBump(-vViewPosition, normal, jh * jogRelief, faceDirection);`);
      };
      m.customProgramCacheKey = () => 'surge-print-jog';
      m.needsUpdate = true;
      done.jog++;
    }
  });
  return { meta, textures: { sdf, grain, jog }, uniforms, done };
}

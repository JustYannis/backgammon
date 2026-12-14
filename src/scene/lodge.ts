// Die Berghütte: Rundholzwände, Steinkamin mit lebendigem Feuer, Fenster mit Bergen und Schneefall,
// Sessel, Regal, Brennholz, Tisch und Deko. Alles aus Code erzeugt (keine Modell-Dateien).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  woodSet, logSet, logEndTexture, stoneWallSet, floorSet, rugTexture, plaidTexture, skyTexture,
  paintingTexture, frostTexture, glowTexture, booksTexture, dotTexture, blobTexture, feltSet,
} from './textures.ts';

export const TABLE_Y = -0.36;
export const FLOOR_Y = -24;

function rnd(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// ------------------------------------------------------------------ Feuer-Shader
const FLAME_VS = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const FLAME_FS = /* glsl */ `
uniform float uTime; uniform float uSeed; uniform float uInt;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
void main(){
  vec2 uv = vUv;
  float y = uv.y;
  float n = fbm(vec2(uv.x*3.0 + uSeed, y*2.2 - uTime*2.1 + uSeed*3.1));
  float n2 = fbm(vec2(uv.x*6.0 - uSeed, y*4.0 - uTime*3.3));
  float x = (uv.x - 0.5) * 2.0;
  x += (n - 0.5) * 1.1 * y + (n2 - 0.5) * 0.25;
  float width = mix(0.82, 0.02, pow(y, 0.75));
  float shape = 1.0 - smoothstep(width * 0.35, width, abs(x));
  shape *= smoothstep(0.0, 0.1, y);
  float f = clamp(shape * (n * 1.5 + 0.45 - y * 0.85), 0.0, 1.0);
  vec3 col = mix(vec3(0.55, 0.06, 0.0), vec3(1.0, 0.42, 0.05), smoothstep(0.05, 0.45, f));
  col = mix(col, vec3(1.0, 0.86, 0.45), smoothstep(0.55, 0.9, f));
  gl_FragColor = vec4(col * f * uInt, 1.0);
}`;

function flameMaterial(seed: number, int = 1.4) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSeed: { value: seed }, uInt: { value: int } },
    vertexShader: FLAME_VS,
    fragmentShader: FLAME_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export interface Lodge {
  fireLight: THREE.PointLight;
  tableProps: THREE.Object3D[];
  update(dt: number, t: number, cam: THREE.Camera): void;
}

export function buildLodge(s: THREE.Scene, mobile: boolean): Lodge {
  const r = rnd(5);
  const flameMats: THREE.ShaderMaterial[] = [];
  const billboards: THREE.Object3D[] = [];
  const glows: { o: THREE.Sprite; base: number; ph: number }[] = [];
  const tableProps: THREE.Object3D[] = [];
  const shadowOn = (o: THREE.Object3D, cast = true, recv = true) =>
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = cast;
        c.receiveShadow = recv;
      }
    });
  const blob = blobTexture();
  const contact = (x: number, z: number, w: number, d: number, y = FLOOR_Y + 0.06, op = 0.7) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: op }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    s.add(m);
  };
  const glowSprite = (x: number, y: number, z: number, size: number, op: number, tex = glowTexture()) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: op, fog: false }));
    sp.position.set(x, y, z);
    sp.scale.set(size, size, 1);
    s.add(sp);
    glows.push({ o: sp, base: op, ph: r() * 10 });
    return sp;
  };

  // ------------------------------------------------ Materialien
  const W = woodSet(3);
  const darkWood = (rep: [number, number], color = 0x5a3822, rough = 0.6) => {
    const m = W.map.clone(), n = W.normal.clone();
    m.needsUpdate = n.needsUpdate = true;
    m.repeat.set(...rep);
    n.repeat.set(...rep);
    return new THREE.MeshStandardMaterial({ color, map: m, normalMap: n, normalScale: new THREE.Vector2(0.4, 0.4), roughness: rough });
  };

  // ------------------------------------------------ Boden
  const F = floorSet();
  F.map.repeat.set(100 / 18, 150 / 36);
  F.normal.repeat.copy(F.map.repeat);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 150),
    new THREE.MeshStandardMaterial({ color: 0x8a6446, map: F.map, normalMap: F.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.62 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR_Y, -5);
  floor.receiveShadow = true;
  s.add(floor);

  // Teppich (leicht dick, mit Fransen)
  const rugMat = new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1 });
  const rug = new THREE.Mesh(new RoundedBoxGeometry(40, 0.35, 58, 2, 0.15), [rugMat, rugMat, rugMat, rugMat, rugMat, rugMat]);
  rug.position.set(0, FLOOR_Y + 0.17, 2);
  rug.rotation.y = Math.PI / 2;
  rug.receiveShadow = true;
  s.add(rug);
  const fringeMat = new THREE.MeshStandardMaterial({ color: 0xe8d8b6, roughness: 1 });
  const fringeGeo: THREE.BufferGeometry[] = [];
  // Fransen an den kurzen Kanten (x = ±29)
  for (const side of [-1, 1]) for (let i = 0; i < 40; i++) {
    const g = new THREE.BoxGeometry(1.4, 0.08, 0.2);
    g.translate(side * 29.6, 0, -19.2 + i * 0.985);
    fringeGeo.push(g);
  }
  const fringe = new THREE.Mesh(mergeGeometries(fringeGeo), fringeMat);
  fringe.position.set(0, FLOOR_Y + 0.05, 2);
  s.add(fringe);

  // ------------------------------------------------ Wände aus Rundholz
  const LS = logSet(4);
  const logEnds = [logEndTexture(2), logEndTexture(6), logEndTexture(8)].map((t) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
  const logCols = [0x8a5c3a, 0x966644, 0x7c5234, 0x9e6e4a];
  const logMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const logMat = (len: number, col: number) => {
    const k = Math.round(len) + ':' + col;
    let m = logMatCache.get(k);
    if (!m) {
      const map = LS.map.clone(), nor = LS.normal.clone();
      map.needsUpdate = nor.needsUpdate = true;
      map.repeat.set(2, len / 26);
      nor.repeat.copy(map.repeat);
      m = new THREE.MeshStandardMaterial({ color: col, map, normalMap: nor, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.82 });
      logMatCache.set(k, m);
    }
    return m;
  };
  const logR = 2.1;
  const winX0 = 4, winX1 = 26, winY0 = -6, winY1 = 16;
  const SEG = mobile ? 14 : 22;
  const wallLog = (len: number, x: number, y: number, z: number, alongZ = false) => {
    const rr = logR * (0.94 + r() * 0.1);
    const g = new THREE.CylinderGeometry(rr, rr, len, SEG, 1);
    const end = logEnds[Math.floor(r() * 3)];
    const m = new THREE.Mesh(g, [logMat(len, logCols[Math.floor(r() * logCols.length)]), end, end]);
    if (alongZ) m.rotation.set(Math.PI / 2, r() * 6, 0);
    else m.rotation.set(r() * 6, 0, Math.PI / 2);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    s.add(m);
  };
  for (let y = FLOOR_Y + logR, k = 0; y < 62; y += logR * 1.86, k++) {
    const z = -40;
    if (y + logR > winY0 - 1 && y - logR < winY1 + 1) {
      wallLog(winX0 - 2 + 52, (-52 + winX0 - 2) / 2, y, z);
      wallLog(52 - winX1 - 2, (winX1 + 2 + 52) / 2, y, z);
    } else wallLog(104, 0, y, z);
    wallLog(118, -46, y + logR * 0.93, -2, true);
    wallLog(118, 46, y + logR * 0.93, -2, true);
  }
  // Fugen (Lehm) hinter den Stämmen
  const chink = new THREE.MeshStandardMaterial({ color: 0x6b5843, roughness: 1 });
  const backShape = new THREE.Shape();
  backShape.moveTo(-55, -25);
  backShape.lineTo(55, -25);
  backShape.lineTo(55, 65);
  backShape.lineTo(-55, 65);
  backShape.closePath();
  const winHole = new THREE.Path();
  winHole.moveTo(winX0, winY0);
  winHole.lineTo(winX1, winY0);
  winHole.lineTo(winX1, winY1);
  winHole.lineTo(winX0, winY1);
  winHole.closePath();
  backShape.holes.push(winHole);
  const back = new THREE.Mesh(new THREE.ShapeGeometry(backShape), chink);
  back.position.set(0, 0, -41.2);
  s.add(back);
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(130, 90), chink);
    side.rotation.y = -sx * Math.PI / 2;
    side.position.set(sx * 47.2, 20, -2);
    s.add(side);
  }

  // ------------------------------------------------ Fenster und draußen
  const wx = (winX0 + winX1) / 2, wy = (winY0 + winY1) / 2, ww = winX1 - winX0, wh = winY1 - winY0;
  const frameMat = darkWood([1, 1], 0x6a4428, 0.5);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rad = 0.25, parent: THREE.Object3D = s) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(rad, w / 2.01, h / 2.01, d / 2.01)), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  // Laibung + Rahmen
  box(ww + 4, 2, 4.4, wx, winY0 - 1, -39, frameMat);
  box(ww + 4, 2, 4.4, wx, winY1 + 1, -39, frameMat);
  box(2, wh + 4, 4.4, winX0 - 1, wy, -39, frameMat);
  box(2, wh + 4, 4.4, winX1 + 1, wy, -39, frameMat);
  // Sprossen
  box(0.7, wh, 0.9, wx, wy, -39.6, frameMat, 0.15);
  box(ww, 0.7, 0.9, wx, wy + 3, -39.6, frameMat, 0.15);
  // Fensterbank
  box(ww + 7, 1.1, 5.6, wx, winY0 - 2.3, -37.2, frameMat, 0.3);
  // Himmel mit Bergen, Mond mit Schein
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(220, 110), new THREE.MeshBasicMaterial({ map: skyTexture(), fog: false }));
  sky.position.set(wx, 14, -130);
  s.add(sky);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), new THREE.MeshBasicMaterial({ color: 0xfff6dc, fog: false }));
  moon.position.set(wx + 7, 24, -120);
  s.add(moon);
  glowSprite(wx + 7, 24, -119, 26, 0.55, glowTexture('rgba(220,235,255,0.9)', 'rgba(120,160,255,0)'));
  // Schneefeld mit sanften Hügeln
  const sgeo = new THREE.PlaneGeometry(200, 100, 40, 20);
  const sp = sgeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), y = sp.getY(i);
    sp.setZ(i, Math.sin(x * 0.07) * 2 + Math.sin(x * 0.19 + y * 0.1) * 1.2 + Math.max(0, -y - 10) * 0.25);
  }
  sgeo.computeVertexNormals();
  const snowGround = new THREE.Mesh(sgeo, new THREE.MeshLambertMaterial({ color: 0xcadcf2, emissive: 0x31466e, fog: false }));
  snowGround.rotation.x = -Math.PI / 2;
  snowGround.position.set(wx, -12, -95);
  s.add(snowGround);
  // Tannen: mehrere Etagen mit Schneeauflage, zu einem Mesh zusammengefasst
  const treeParts: THREE.BufferGeometry[] = [];
  const colorize = (g: THREE.BufferGeometry, top: THREE.Color, bot: THREE.Color, h: number) => {
    const p = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const k = THREE.MathUtils.clamp(p.getY(i) / h + 0.5, 0, 1);
      c.copy(bot).lerp(top, k);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  const pineDark = new THREE.Color(0x0e1f2c), pineLight = new THREE.Color(0x2b4a5a);
  const snowDark = new THREE.Color(0x9fb6d6), snowLight = new THREE.Color(0xeef5ff);
  const trees: [number, number, number][] = [];
  for (let i = 0; i < 22; i++) trees.push([wx - 45 + i * 4.3 + r() * 3, -50 - r() * 40, 9 + r() * 12]);
  trees.push([wx - 7, -47, 16], [wx + 8, -46, 13]);
  for (const [x, z, h] of trees) {
    const tiers = 4;
    for (let k = 0; k < tiers; k++) {
      const th = h * 0.42 * (1 - k * 0.12);
      const rad = h * 0.3 * (1 - k * 0.22);
      const yb = -12 + h * 0.12 + k * h * 0.2;
      const g = new THREE.ConeGeometry(rad, th, 10, 1, true);
      colorize(g, pineLight, pineDark, th);
      g.translate(x, yb + th / 2, z);
      treeParts.push(g);
      const sn = new THREE.ConeGeometry(rad * 0.82, th * 0.45, 10, 1, true);
      colorize(sn, snowLight, snowDark, th * 0.45);
      sn.translate(x, yb + th * 0.78, z);
      treeParts.push(sn);
    }
    const trunk = new THREE.CylinderGeometry(h * 0.04, h * 0.05, h * 0.2, 6);
    colorize(trunk, new THREE.Color(0x2a1d16), new THREE.Color(0x150e0b), h * 0.2);
    trunk.translate(x, -12 + h * 0.1, z);
    treeParts.push(trunk);
  }
  const forest = new THREE.Mesh(mergeGeometries(treeParts.map((g) => g.toNonIndexed())), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  s.add(forest);
  // Glas mit Frost in den Ecken
  const frost = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ map: frostTexture(), transparent: true, opacity: 0.85, depthWrite: false, color: 0xdfefff }));
  frost.position.set(wx, wy, -39.3);
  s.add(frost);
  // Vorhänge (gewellt) mit Stange
  const curtainTex = plaidTexture('#8e2b2b', '#5a1616', '#2f3d2a', 12);
  curtainTex.wrapS = curtainTex.wrapT = THREE.RepeatWrapping;
  curtainTex.repeat.set(1.5, 4);
  const curtainMat = new THREE.MeshStandardMaterial({ map: curtainTex, roughness: 0.95, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const cw = 6.5, chh = wh + 9;
    const g = new THREE.PlaneGeometry(cw, chh, 32, 12);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const gather = 0.55 + 0.45 * ((y + chh / 2) / chh); // unten etwas zusammengerafft
      p.setX(i, x * gather);
      p.setZ(i, Math.sin(x * 2.3 + side) * 0.45);
    }
    g.computeVertexNormals();
    const c = new THREE.Mesh(g, curtainMat);
    c.position.set(side < 0 ? winX0 - 2.6 : winX1 + 2.6, winY1 + 4 - chh / 2, -36.4);
    c.castShadow = true;
    s.add(c);
  }
  const brass = new THREE.MeshStandardMaterial({ color: 0xb38a4a, metalness: 0.85, roughness: 0.32 });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, ww + 16, 12), brass);
  rod.rotation.z = Math.PI / 2;
  rod.position.set(wx, winY1 + 4.2, -36.2);
  s.add(rod);
  for (const sx of [-1, 1]) {
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), brass);
    knob.position.set(wx + sx * (ww / 2 + 8.2), winY1 + 4.2, -36.2);
    s.add(knob);
  }
  // Schneefall vor dem Fenster (draußen)
  const N = mobile ? 260 : 460;
  const pos = new Float32Array(N * 3);
  const snowVel = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = winX0 - 8 + Math.random() * (ww + 16);
    pos[i * 3 + 1] = -12 + Math.random() * 36;
    pos[i * 3 + 2] = -42 - Math.random() * 22;
    snowVel[i] = 2 + Math.random() * 3;
  }
  const snowG = new THREE.BufferGeometry();
  snowG.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const snow = new THREE.Points(snowG, new THREE.PointsMaterial({ size: 0.5, map: dotTexture(), transparent: true, depthWrite: false, color: 0xffffff, fog: false }));
  s.add(snow);

  // ------------------------------------------------ Steinkamin
  const fx = -24, fz = -36;
  const HB = -13; // Boden der (erhöhten) Feuerstelle
  const ST = stoneWallSet(9, mobile ? 512 : 1024, mobile ? 512 : 1024);
  ST.map.repeat.set(1 / 18, 1 / 18);
  ST.normal.repeat.copy(ST.map.repeat);
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8d0c4, map: ST.map, normalMap: ST.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.92 });
  const fpShape = new THREE.Shape();
  const lowW = 30, chW = 18, lowTop = HB + 15.5;
  fpShape.moveTo(fx - lowW / 2, FLOOR_Y);
  fpShape.lineTo(fx + lowW / 2, FLOOR_Y);
  fpShape.lineTo(fx + lowW / 2, lowTop);
  fpShape.lineTo(fx + chW / 2, lowTop + 5);
  fpShape.lineTo(fx + chW / 2, 64);
  fpShape.lineTo(fx - chW / 2, 64);
  fpShape.lineTo(fx - chW / 2, lowTop + 5);
  fpShape.lineTo(fx - lowW / 2, lowTop);
  fpShape.closePath();
  const hole = new THREE.Path();
  const hw = 6.6, hTop = HB + 8.5;
  hole.moveTo(fx - hw, HB);
  hole.lineTo(fx + hw, HB);
  hole.lineTo(fx + hw, hTop);
  hole.absarc(fx, hTop, hw, 0, Math.PI, false);
  hole.lineTo(fx - hw, HB);
  fpShape.holes.push(hole);
  const fpGeo = new THREE.ExtrudeGeometry(fpShape, { depth: 5, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.45, bevelSegments: 3, curveSegments: 24 });
  const fp = new THREE.Mesh(fpGeo, stoneMat);
  fp.position.z = fz - 3;
  fp.receiveShadow = true;
  s.add(fp);
  // Bogensteine (Keilsteine) um die Öffnung
  const archMat = new THREE.MeshStandardMaterial({ color: 0xa59a8a, map: ST.map, normalMap: ST.normal, roughness: 0.9 });
  const keyN = 11;
  for (let i = 0; i < keyN; i++) {
    const a = (i / (keyN - 1)) * Math.PI;
    const rr = hw + 1.1;
    const k = new THREE.Mesh(new RoundedBoxGeometry(1.9, 2.3 + (i === (keyN - 1) / 2 ? 0.6 : 0), 1.2, 2, 0.3), archMat);
    k.position.set(fx + Math.cos(a) * rr, hTop + Math.sin(a) * rr, fz + 2.65);
    k.rotation.z = a - Math.PI / 2;
    s.add(k);
  }
  // Feuerraum (dunkel, verrußt) mit Glut am Boden
  const sootMat = new THREE.MeshStandardMaterial({ color: 0x2a1f1a, map: ST.map, roughness: 1 });
  const fbBack = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 16), sootMat);
  fbBack.position.set(fx, HB + 8, fz - 2.4);
  s.add(fbBack);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(5, 16), sootMat);
    w.rotation.y = -sx * Math.PI / 2;
    w.position.set(fx + sx * hw, HB + 8, fz);
    s.add(w);
  }
  const fbFloor = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 5.2), new THREE.MeshStandardMaterial({ color: 0x1c1310, roughness: 1, emissive: 0x501300, emissiveIntensity: 0.8 }));
  fbFloor.rotation.x = -Math.PI / 2;
  fbFloor.position.set(fx, HB + 0.02, fz);
  s.add(fbFloor);
  // Hitzeschein an der Rückwand
  const backGlow = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 9), new THREE.MeshBasicMaterial({ map: glowTexture('rgba(255,120,30,0.8)', 'rgba(255,60,0,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  backGlow.position.set(fx, HB + 3, fz - 2.3);
  s.add(backGlow);
  glows.push({ o: backGlow as unknown as THREE.Sprite, base: 1, ph: 1 });
  // Kaminsims aus massivem Balken
  const mantelMat = darkWood([2, 0.3], 0x6b4226, 0.55);
  box(lowW + 4, 2.4, 7, fx, lowTop + 0.2, fz + 1.8, mantelMat, 0.4);
  for (const sx of [-1, 1]) box(1.6, 2.2, 3.2, fx + sx * 13, lowTop - 2, fz + 3.6, mantelMat, 0.3);
  // erhöhte Feuerplatte und Bodenplatte davor
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x8f877c, map: ST.map, normalMap: ST.normal, roughness: 0.75 });
  box(17.5, 1.3, 7.5, fx, HB - 0.55, fz + 3.4, slabMat, 0.3);
  box(36, 1.2, 14, fx, FLOOR_Y + 0.6, fz + 6.5, slabMat, 0.35);
  // Rost und Holzscheite
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d1b1a, metalness: 0.7, roughness: 0.55 });
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4, 6), iron);
    b.rotation.x = Math.PI / 2;
    b.position.set(fx - 3.2 + i * 1.28, HB + 0.9, fz + 0.2);
    s.add(b);
  }
  for (const sx of [-1, 1]) {
    const andiron = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.8, 8), iron);
    andiron.position.set(fx + sx * 4.2, HB + 0.9, fz + 2);
    s.add(andiron);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), brass);
    ball.position.set(fx + sx * 4.2, HB + 2, fz + 2);
    s.add(ball);
  }
  const fireLogMat = new THREE.MeshStandardMaterial({ color: 0x3a2416, map: LS.map, normalMap: LS.normal, roughness: 1, emissive: 0x2a0800, emissiveIntensity: 1 });
  const charEnd = new THREE.MeshStandardMaterial({ color: 0x1c0f08, emissive: 0x7a2a05, emissiveIntensity: 0.8, roughness: 1 });
  for (const [a, x, y, z] of [[0.35, -1.6, 1.3, 0.6], [-0.4, 1.8, 1.3, 0.4], [0.05, 0, 2.5, 0.5]] as [number, number, number, number][]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 9, 14), [fireLogMat, charEnd, charEnd]);
    l.rotation.set(0, a, Math.PI / 2);
    l.position.set(fx + x * 0.5, HB + y, fz + z);
    s.add(l);
  }
  // Flammen: gekreuzte Ebenen mit Noise-Shader
  for (let i = 0; i < 6; i++) {
    const m = flameMaterial(r() * 50, 1.25 + r() * 0.4);
    flameMats.push(m);
    const w = 3.6 + r() * 2.4, h = 6 + r() * 3;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    f.position.set(fx - 3 + i * 1.2 + (r() - 0.5), HB + 1.6 + h / 2, fz + 0.2 + (r() - 0.5) * 1.2);
    f.rotation.y = (r() - 0.5) * 1.2 + (i % 2 ? 0.7 : -0.7);
    s.add(f);
  }
  // Funken
  const SN = mobile ? 24 : 48;
  const sparkPos = new Float32Array(SN * 3), sparkCol = new Float32Array(SN * 3);
  const sparkLife = new Float32Array(SN), sparkV = new Float32Array(SN * 3);
  const resetSpark = (i: number, life = Math.random()) => {
    sparkPos.set([fx + (Math.random() - 0.5) * 6, HB + 2 + Math.random() * 2, fz + 0.5 + (Math.random() - 0.5) * 2], i * 3);
    sparkV.set([(Math.random() - 0.5) * 0.8, 2.5 + Math.random() * 3.5, (Math.random() - 0.2) * 0.6], i * 3);
    sparkLife[i] = life;
  };
  for (let i = 0; i < SN; i++) resetSpark(i);
  const sparkG = new THREE.BufferGeometry();
  sparkG.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkG.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
  const sparks = new THREE.Points(sparkG, new THREE.PointsMaterial({ size: 0.32, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  s.add(sparks);
  // Feuerschein vor dem Kamin
  glowSprite(fx, HB + 4, fz + 3, 22, 0.32, glowTexture('rgba(255,150,60,0.9)', 'rgba(255,80,20,0)'));

  // Feuerwerkzeug (Ständer mit Schürhaken)
  const tools = new THREE.Group();
  const toolPole = (x: number, h: number) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, h, 8), iron);
    p.position.set(x, h / 2 + 1, 0);
    tools.add(p);
    const kn = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), brass);
    kn.position.set(x, h + 1.2, 0);
    tools.add(kn);
  };
  const tb = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.5, 16), iron);
  tb.position.y = 0.25;
  tools.add(tb);
  toolPole(-0.35, 8.5);
  toolPole(0.35, 7.5);
  toolPole(0, 9);
  tools.position.set(fx + 15.5, FLOOR_Y + 1.2, fz + 7);
  shadowOn(tools);
  s.add(tools);

  // Kerzen und Deko auf dem Sims
  const wax = new THREE.MeshStandardMaterial({ color: 0xf1e4cc, roughness: 0.55, emissive: 0x3a2008, emissiveIntensity: 0.3 });
  const simsY = lowTop + 1.4;
  const candle = (x: number, y: number, z: number, h: number, rad = 0.55) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.05, h, 16), wax);
    c.position.set(x, y + h / 2, z);
    c.castShadow = true;
    s.add(c);
    const holder = new THREE.Mesh(new THREE.CylinderGeometry(rad * 1.7, rad * 1.9, 0.3, 18), brass);
    holder.position.set(x, y + 0.15, z);
    s.add(holder);
    const m = flameMaterial(r() * 50, 1.6);
    flameMats.push(m);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.5), m);
    f.position.set(x, y + h + 0.65, z);
    s.add(f);
    billboards.push(f);
    glowSprite(x, y + h + 0.6, z + 0.1, 4.5, 0.45);
  };
  candle(fx - 12.5, simsY, fz + 2, 3.2);
  candle(fx - 10.2, simsY, fz + 2.6, 2.2);
  candle(fx + 12.4, simsY, fz + 2.2, 3.8);
  // Uhr auf dem Sims
  const clock = new THREE.Group();
  const clockBody = new THREE.Mesh(new RoundedBoxGeometry(4.2, 5, 1.6, 3, 0.5), darkWood([0.3, 0.3], 0x4a2c18, 0.4));
  clockBody.position.y = 2.5;
  clock.add(clockBody);
  const face = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32), new THREE.MeshStandardMaterial({ color: 0xf4ead4, roughness: 0.5 }));
  face.position.set(0, 3.1, 0.81);
  clock.add(face);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.12, 8, 32), brass);
  ring.position.set(0, 3.1, 0.82);
  clock.add(ring);
  for (const [len, a] of [[0.95, 0.6], [0.7, 2.4]] as [number, number][]) {
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.1, len, 0.05), iron);
    hand.geometry.translate(0, len / 2, 0);
    hand.position.set(0, 3.1, 0.86);
    hand.rotation.z = -a;
    clock.add(hand);
  }
  clock.position.set(fx + 1, simsY, fz + 1.8);
  shadowOn(clock);
  s.add(clock);
  // Geweih über dem Kamin
  const antlerMat = new THREE.MeshStandardMaterial({ color: 0xe3d2b4, roughness: 0.6 });
  const plaque = box(5, 3.4, 0.8, fx, lowTop + 13, fz + 2.6, darkWood([0.3, 0.3], 0x4a2c18, 0.45), 0.4);
  void plaque;
  for (const sx of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(fx + sx * 1, lowTop + 13, fz + 3.2),
      new THREE.Vector3(fx + sx * 3.5, lowTop + 15, fz + 3.8),
      new THREE.Vector3(fx + sx * 5.5, lowTop + 18.5, fz + 3.6),
      new THREE.Vector3(fx + sx * 6.2, lowTop + 22, fz + 3.2),
    ]);
    const a = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.32, 8), antlerMat);
    s.add(a);
    for (const [t, len, ang] of [[0.45, 2.6, 0.5], [0.7, 2.2, 0.2]] as [number, number, number][]) {
      const p0 = curve.getPoint(t);
      const tine = new THREE.Mesh(new THREE.ConeGeometry(0.22, len, 8), antlerMat);
      tine.position.copy(p0).add(new THREE.Vector3(-sx * 0.2, len / 2, 0.2));
      tine.rotation.z = sx * ang;
      s.add(tine);
    }
  }

  // ------------------------------------------------ Brennholz-Stapel
  const stack = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x7a5236, map: LS.map, normalMap: LS.normal, roughness: 0.95 });
  let row = 0;
  for (const n of [4, 3, 3, 2]) {
    for (let i = 0; i < n; i++) {
      const rr = 0.85 + r() * 0.2;
      const end = logEnds[Math.floor(r() * 3)];
      const l = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 7, 14), [barkMat, end, end]);
      l.rotation.x = Math.PI / 2;
      l.position.set((i - (n - 1) / 2) * 1.85 + (row % 2) * 0.2, 0.9 + row * 1.6, (r() - 0.5) * 0.8);
      stack.add(l);
    }
    row++;
  }
  stack.position.set(fx + 21, FLOOR_Y, fz + 3.6);
  stack.rotation.y = 0.12;
  shadowOn(stack);
  s.add(stack);
  contact(fx + 21, fz + 3.6, 11, 10);

  // ------------------------------------------------ Sessel mit Karostoff
  const plaid = plaidTexture('#2e4a43', '#1b2f2a', '#8a3a2a', 5);
  plaid.wrapS = plaid.wrapT = THREE.RepeatWrapping;
  plaid.repeat.set(2, 2);
  const fabric = new THREE.MeshStandardMaterial({ map: plaid, roughness: 0.95 });
  const chair = new THREE.Group();
  box(14, 4.5, 13, 0, 5.2, 0.5, fabric, 1.3, chair); // Sitzsockel
  box(12, 2.2, 11, 0, 8.2, 1.2, fabric, 1, chair); // Kissen
  box(14, 15, 3.4, 0, 12, -5.4, fabric, 1.4, chair); // Lehne
  for (const sx of [-1, 1]) {
    box(2.8, 7.5, 13.4, sx * 6.9, 8, 0.3, fabric, 1.2, chair); // Armlehnen
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.3, 3, 10), darkWood([0.2, 0.2], 0x3a2214, 0.45));
      leg.position.set(sx * 6, 1.5, sz * 5);
      chair.add(leg);
    }
  }
  // Decke über der Armlehne
  const throwTex = plaidTexture('#d9c49a', '#9b3a2a', '#4a3a2a', 7);
  const thr = new THREE.Mesh(new THREE.PlaneGeometry(6, 14, 8, 12), new THREE.MeshStandardMaterial({ map: throwTex, roughness: 1, side: THREE.DoubleSide }));
  const tp = thr.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i);
    tp.setZ(i, Math.sin(tp.getX(i) * 1.5) * 0.25 + (y < -3 ? (-3 - y) * 0.15 : 0));
  }
  thr.geometry.computeVertexNormals();
  thr.rotation.set(-Math.PI / 2 + 0.25, 0, Math.PI / 2);
  thr.position.set(6.9, 12, 1.5);
  chair.add(thr);
  const pillow = box(5, 4.4, 1.8, -2.8, 11.6, -3.2, new THREE.MeshStandardMaterial({ color: 0xb98d55, roughness: 1 }), 0.85, chair);
  pillow.rotation.z = 0.2;
  chair.position.set(-37, FLOOR_Y, -14);
  chair.rotation.y = Math.PI / 3.2;
  shadowOn(chair);
  s.add(chair);
  contact(-37, -14, 22, 22);

  // ------------------------------------------------ Bücherregal rechts vom Fenster
  const shelf = new THREE.Group();
  const shelfMat = darkWood([0.5, 1.5], 0x5e3c24, 0.55);
  const SW = 13, SH = 30, SD = 4.5;
  box(0.9, SH, SD, -SW / 2, SH / 2, 0, shelfMat, 0.15, shelf);
  box(0.9, SH, SD, SW / 2, SH / 2, 0, shelfMat, 0.15, shelf);
  box(SW + 0.9, 0.9, SD + 0.4, 0, SH, 0.2, shelfMat, 0.2, shelf);
  const backPanel = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), darkWood([1, 2], 0x3a2416, 0.8));
  backPanel.position.set(0, SH / 2, -SD / 2 + 0.05);
  shelf.add(backPanel);
  const bookTex = booksTexture();
  for (let k = 0; k < 4; k++) {
    const y = 1 + k * 7.2;
    box(SW, 0.6, SD, 0, y, 0, shelfMat, 0.1, shelf);
    if (k === 3) continue;
    const bt = bookTex.clone();
    bt.needsUpdate = true;
    bt.wrapS = THREE.RepeatWrapping;
    bt.offset.x = k * 0.31;
    bt.repeat.x = k === 1 ? 0.6 : 1;
    const bw = k === 1 ? SW * 0.6 : SW - 1.2;
    const books = new THREE.Mesh(new THREE.BoxGeometry(bw, 5.6, SD - 0.8), [
      new THREE.MeshStandardMaterial({ color: 0x3a2a20 }), new THREE.MeshStandardMaterial({ color: 0x3a2a20 }),
      new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }), new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }),
      new THREE.MeshStandardMaterial({ map: bt, roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: 0x3a2a20 }),
    ]);
    books.position.set(k === 1 ? -SW * 0.18 : 0, y + 3.1, 0.1);
    shelf.add(books);
  }
  // Glas mit Zapfen und kleiner Globus auf den Brettern
  const jar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 3, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1 }));
  jar.position.set(SW * 0.3, 1 + 7.2 + 1.8, 0.2);
  shelf.add(jar);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 16), new THREE.MeshStandardMaterial({ color: 0x3f6f8a, roughness: 0.4 }));
  globe.position.set(-2, 3 * 7.2 + 3, 0.2);
  shelf.add(globe);
  const globeStand = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.1, 6, 24, Math.PI), brass);
  globeStand.position.copy(globe.position);
  globeStand.rotation.z = Math.PI / 2;
  shelf.add(globeStand);
  shelf.position.set(37.5, FLOOR_Y, -36.6);
  shadowOn(shelf);
  s.add(shelf);
  contact(37.5, -36, 16, 7);

  // gekreuzte Ski mit Stöcken über dem Regal
  const skiMat = new THREE.MeshStandardMaterial({ color: 0xb8432f, roughness: 0.35, metalness: 0.05 });
  const skiShape = new THREE.Shape();
  skiShape.moveTo(-0.55, -13);
  skiShape.lineTo(0.55, -13);
  skiShape.lineTo(0.6, 11);
  skiShape.quadraticCurveTo(0.6, 13.5, 0, 14);
  skiShape.quadraticCurveTo(-0.6, 13.5, -0.6, 11);
  skiShape.closePath();
  const skiGeo = new THREE.ExtrudeGeometry(skiShape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
  for (const a of [0.42, -0.42]) {
    const ski = new THREE.Mesh(skiGeo, skiMat);
    ski.position.set(37.5, 22, -37.4 + (a > 0 ? 0 : 0.5));
    ski.rotation.z = a;
    ski.position.y += 14;
    s.add(ski);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 22, 8), iron);
    pole.position.set(37.5 + a * 8, 35, -37.3);
    pole.rotation.z = -a * 0.6;
    s.add(pole);
  }
  const strap = box(3, 1, 1.2, 37.5, 36, -36.9, new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.8 }), 0.2);
  void strap;

  // ------------------------------------------------ Bild zwischen Kamin und Fenster
  const pf = new THREE.Group();
  box(10, 7.8, 0.8, 0, 0, 0, darkWood([0.4, 0.4], 0x4a2c18, 0.45), 0.25, pf);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 6.2), new THREE.MeshStandardMaterial({ map: paintingTexture(), roughness: 0.75 }));
  pic.position.z = 0.42;
  pf.add(pic);
  pf.position.set(-5, 20, -37.4);
  s.add(pf);

  // ------------------------------------------------ Laterne an der Wand (Licht neben dem Fenster)
  const sconce = new THREE.Group();
  const sb = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.4, 16), iron);
  sb.rotation.x = Math.PI / 2;
  sconce.add(sb);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8), iron);
  arm.rotation.x = Math.PI / 2;
  arm.position.z = 1.1;
  sconce.add(arm);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.1, 1.6, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xf3d9a6, emissive: 0xffb45a, emissiveIntensity: 1.4, side: THREE.DoubleSide, roughness: 0.8 }));
  shade.position.set(0, 0.8, 2.2);
  sconce.add(shade);
  sconce.position.set(-2, 6, -37.5);
  s.add(sconce);
  glowSprite(-2, 6.8, -35.2, 7, 0.5);

  // ------------------------------------------------ Tisch
  // Tischplatte aus verleimten Brettern (Maserung längs), lackiert
  const T = floorSet(33, false);
  const tMap = T.map, tNor = T.normal;
  for (const t of [tMap, tNor]) {
    t.center.set(0.5, 0.5);
    t.rotation = Math.PI / 2;
    t.repeat.set(1.25, 1.7);
  }
  const tableMat = new THREE.MeshStandardMaterial({ color: 0xa8774f, map: tMap, normalMap: tNor, normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.4 });
  const top = box(44, 1.4, 30, 0, TABLE_Y - 0.7, 0, tableMat, 0.45);
  top.castShadow = false;
  const apronMat = darkWood([1, 0.2], 0x6e4428, 0.55);
  box(39, 2.2, 0.9, 0, TABLE_Y - 2.4, -13.2, apronMat, 0.2);
  box(39, 2.2, 0.9, 0, TABLE_Y - 2.4, 13.2, apronMat, 0.2);
  box(0.9, 2.2, 26, -19, TABLE_Y - 2.4, 0, apronMat, 0.2);
  box(0.9, 2.2, 26, 19, TABLE_Y - 2.4, 0, apronMat, 0.2);
  // gedrechselte Beine
  const prof: THREE.Vector2[] = [];
  const LH = 22;
  const legR = (t: number) => 0.95 - 0.25 * t + 0.32 * Math.exp(-Math.pow((t - 0.12) * 14, 2)) + 0.28 * Math.exp(-Math.pow((t - 0.55) * 16, 2)) + 0.15 * Math.exp(-Math.pow((t - 0.95) * 18, 2));
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    prof.push(new THREE.Vector2(legR(t), t * LH));
  }
  const legGeo = new THREE.LatheGeometry(prof, mobile ? 12 : 20);
  for (const x of [-18.6, 18.6]) for (const z of [-12.6, 12.6]) {
    const l = new THREE.Mesh(legGeo, apronMat);
    l.position.set(x, FLOOR_Y, z);
    l.castShadow = true;
    s.add(l);
  }
  contact(0, 0, 54, 40, FLOOR_Y + 0.4, 0.8);

  // ------------------------------------------------ Deko auf dem Tisch (nur im Menü)
  // Tasse mit Kakao und Dampf
  const mug = new THREE.Group();
  const mugProf = [new THREE.Vector2(0, 0), new THREE.Vector2(0.72, 0), new THREE.Vector2(0.8, 0.08), new THREE.Vector2(0.86, 1.0), new THREE.Vector2(0.9, 1.9), new THREE.Vector2(0.8, 1.9), new THREE.Vector2(0.76, 1.0), new THREE.Vector2(0.7, 0.2)];
  const mugMat = new THREE.MeshPhysicalMaterial({ color: 0xb8362c, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const cup = new THREE.Mesh(new THREE.LatheGeometry(mugProf, 28), mugMat);
  mug.add(cup);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.05, 6, 28), new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.4 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.9;
  mug.add(rim);
  const cocoa = new THREE.Mesh(new THREE.CircleGeometry(0.78, 28), new THREE.MeshStandardMaterial({ color: 0x4a2414, roughness: 0.3 }));
  cocoa.rotation.x = -Math.PI / 2;
  cocoa.position.y = 1.62;
  mug.add(cocoa);
  for (let i = 0; i < 3; i++) {
    const mm = new THREE.Mesh(new RoundedBoxGeometry(0.38, 0.3, 0.38, 2, 0.1), new THREE.MeshStandardMaterial({ color: 0xfaf4ec, roughness: 0.9 }));
    mm.position.set(-0.3 + i * 0.28, 1.72, (i - 1) * 0.25);
    mm.rotation.y = i;
    mug.add(mm);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.13, 10, 20, Math.PI * 1.2), mugMat);
  handle.position.set(0.9, 1, 0);
  handle.rotation.z = -Math.PI * 0.6;
  mug.add(handle);
  const steam: THREE.Sprite[] = [];
  const steamTex = glowTexture('rgba(255,255,255,0.5)', 'rgba(255,255,255,0)');
  for (let i = 0; i < 4; i++) {
    const st = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0 }));
    st.userData.ph = i / 4;
    mug.add(st);
    steam.push(st);
  }
  mug.position.set(-12.6, TABLE_Y, -1.2);
  shadowOn(mug, true, false);
  s.add(mug);
  tableProps.push(mug);

  // Laterne mit Kerze
  const lantern = new THREE.Group();
  const lbase = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.4, 20), iron);
  lbase.position.y = 0.2;
  lantern.add(lbase);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.6, 24, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xfff1d6, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, side: THREE.DoubleSide, depthWrite: false }));
  glass.position.y = 1.7;
  lantern.add(glass);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), iron);
    bar.position.set(Math.cos(a) * 1, 1.7, Math.sin(a) * 1);
    lantern.add(bar);
  }
  const ltop = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(1.2, 0), new THREE.Vector2(1.05, 0.25), new THREE.Vector2(0.45, 0.9), new THREE.Vector2(0.25, 1.05), new THREE.Vector2(0, 1.1)], 20), iron);
  ltop.position.y = 3;
  lantern.add(ltop);
  const lring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 16), iron);
  lring.position.y = 4.4;
  lantern.add(lring);
  const lc = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.1, 14), wax);
  lc.position.y = 0.95;
  lantern.add(lc);
  const lfm = flameMaterial(7, 1.7);
  flameMats.push(lfm);
  const lf = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 1.1), lfm);
  lf.position.y = 2;
  lantern.add(lf);
  billboards.push(lf);
  const lglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55 }));
  lglow.position.y = 2;
  lglow.scale.set(5, 5, 1);
  lantern.add(lglow);
  glows.push({ o: lglow, base: 0.55, ph: 3 });
  lantern.position.set(11.8, TABLE_Y, -6.9);
  shadowOn(lantern, true, false);
  s.add(lantern);
  tableProps.push(lantern);

  // Kiefernzapfen aus Schuppen
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.85 });
  const scale = new THREE.SphereGeometry(0.22, 8, 6);
  scale.scale(1, 0.45, 1.2);
  const pineCone = () => {
    const parts: THREE.BufferGeometry[] = [];
    const n = 44;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const a = i * 2.4;
      const rad = Math.sin(Math.PI * (0.15 + t * 0.85)) * 0.5 + 0.08;
      const g = scale.clone();
      g.rotateX(-0.5);
      g.translate(0, 0, rad);
      g.rotateY(a);
      g.translate(0, t * 1.6, 0);
      parts.push(g);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), coneMat);
    m.castShadow = true;
    return m;
  };
  for (const [x, z, a] of [[-11.6, 6.9, 0.5], [-12.9, 5.7, 2.1], [12.3, 6.6, 1.2]]) {
    const c = pineCone();
    c.rotation.set(0, a, Math.PI / 2);
    c.position.set(x + 0.8, TABLE_Y + 0.5, z);
    s.add(c);
    tableProps.push(c);
  }

  // Stapel Bücher mit Brille? -> nur Bücher
  const bookStack = new THREE.Group();
  const bookCols = [0x6e2a2a, 0x2f4f6f, 0x3f5a35];
  bookCols.forEach((c, i) => {
    const b = new THREE.Group();
    box(3.4, 0.55, 2.5, 0, 0, 0, new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }), 0.08, b);
    box(3.2, 0.45, 2.42, 0.1, 0, 0, new THREE.MeshStandardMaterial({ color: 0xeee4cc, roughness: 0.9 }), 0.02, b);
    b.position.y = 0.28 + i * 0.56;
    b.rotation.y = (i - 1) * 0.25;
    bookStack.add(b);
  });
  bookStack.position.set(12.4, TABLE_Y, 4);
  shadowOn(bookStack, true, false);
  s.add(bookStack);
  tableProps.push(bookStack);
  void feltSet;

  // ------------------------------------------------ Licht des Feuers
  const fire = new THREE.PointLight(0xff8a3a, 70, 0, 1.2);
  fire.position.set(fx, HB + 4, fz + 4);
  s.add(fire);

  // ------------------------------------------------ Animation
  const update = (dt: number, t: number, cam: THREE.Camera) => {
    for (const m of flameMats) m.uniforms.uTime.value = t;
    for (const b of billboards) {
      const wp = new THREE.Vector3();
      b.getWorldPosition(wp);
      const cp = cam.position;
      b.rotation.y = Math.atan2(cp.x - wp.x, cp.z - wp.z) - (b.parent && b.parent !== s ? b.parent.rotation.y : 0);
    }
    const flick = 0.85 + 0.09 * Math.sin(t * 11) + 0.06 * Math.sin(t * 23.7) + 0.04 * Math.sin(t * 37.1);
    fire.intensity = 70 * flick;
    for (const g of glows) {
      const k = 0.85 + 0.15 * Math.sin(t * 9 + g.ph) * Math.sin(t * 3.7 + g.ph * 2);
      (g.o.material as THREE.SpriteMaterial).opacity = g.base * k;
    }
    // Funken
    for (let i = 0; i < SN; i++) {
      sparkLife[i] += dt * 0.6;
      if (sparkLife[i] >= 1) resetSpark(i, 0);
      const j = i * 3;
      sparkV[j] += (Math.random() - 0.5) * dt * 3;
      sparkPos[j] += sparkV[j] * dt;
      sparkPos[j + 1] += sparkV[j + 1] * dt;
      sparkPos[j + 2] += sparkV[j + 2] * dt;
      const l = 1 - sparkLife[i];
      sparkCol.set([1.0 * l, 0.55 * l * l, 0.15 * l * l * l], j);
    }
    sparkG.attributes.position.needsUpdate = true;
    sparkG.attributes.color.needsUpdate = true;
    // Dampf
    for (const st of steam) {
      const k = (t * 0.25 + (st.userData.ph as number)) % 1;
      st.position.set(Math.sin(t * 0.8 + k * 6) * 0.25 * k, 2.2 + k * 3.2, 0);
      const sz = 0.9 + k * 1.8;
      st.scale.set(sz, sz, 1);
      (st.material as THREE.SpriteMaterial).opacity = 0.32 * Math.sin(Math.PI * k);
    }
    // Schnee
    const p = snowG.attributes.position as THREE.BufferAttribute;
    const arr = p.array as Float32Array;
    for (let i = 0; i < N; i++) {
      arr[i * 3 + 1] -= snowVel[i] * dt;
      arr[i * 3] += Math.sin(t * 0.8 + i) * dt * 0.6;
      if (arr[i * 3 + 1] < -12) arr[i * 3 + 1] = 24;
    }
    p.needsUpdate = true;
  };

  return { fireLight: fire, tableProps, update };
}

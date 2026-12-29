'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

/** خلفية خصل الشعر + كسر الزجاج للأزرار العايمة (من ملف التصميم) */
export function Backdrop() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const defs = useRef<SVGSVGElement>(null);
  const path = usePathname();

  useEffect(() => {
    let key = '';
    const paint = () => {
      const cv = canvas.current!;
      const night = document.documentElement.dataset.m === 'n';
      const w = innerWidth;
      const h = innerHeight;
      const k = [w, h, night].join();
      if (k === key) return;
      key = k;
      hair(cv, w, h, night);
    };
    let timer: ReturnType<typeof setTimeout>;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(paint, 150);
    };
    idle(paint);
    addEventListener('resize', later);
    const mo = new MutationObserver(later);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-m'] });
    return () => {
      removeEventListener('resize', later);
      mo.disconnect();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { brands: { brand: string }[] } };
    // الكسر الحقيقي: Chromium بس، ومش على جهاز ضعيف، ومش مع تقليل الشفافية
    const can = !!nav.userAgentData?.brands.some((b) => /Chromium/.test(b.brand)) && (nav.hardwareConcurrency ?? 8) > 4 && (nav.deviceMemory ?? 8) > 4 &&
      !matchMedia('(prefers-reduced-transparency: reduce)').matches;
    if (!can) return;
    const made = new Map<string, string>();
    let raf = 0;
    const run = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => idle(() => defs.current && document.querySelectorAll<HTMLElement>('.lq').forEach((el) => bend(el, defs.current!, made))));
    };
    const mo = new MutationObserver(run);
    mo.observe(document.body, { childList: true, subtree: true });
    addEventListener('resize', run);
    run();
    return () => {
      mo.disconnect();
      removeEventListener('resize', run);
      cancelAnimationFrame(raf);
    };
  }, [path]);

  return (
    <>
      <canvas ref={canvas} id="hair" aria-hidden="true" />
      <svg ref={defs} id="lens" aria-hidden="true" />
    </>
  );
}

/** شغل في وقت فراغ المتصفح عشان الصفحة تفضل تستجيب */
const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 800 }) : setTimeout(fn, 32));
let paintRun = 0;

function hair(cv: HTMLCanvasElement, w: number, h: number, N: boolean) {
  const run = ++paintRun;
  const d = Math.min(devicePixelRatio || 1, w < 600 ? 1 : 1.5);
  cv.width = w * d;
  cv.height = h * d;
  const c = cv.getContext('2d');
  if (!c) return;
  c.scale(d, d);
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const base = N ? '#1a100c' : '#e6d2bd';
  const Y = (u: number, t: number) => u * h * 1.7 - h * 0.62 + h * 0.34 * Math.sin(t * 2.7 + 0.5 + u * 0.9) + h * 0.1 * Math.sin(t * 5.2 + u * 2.2) + t * h * 0.18;
  const trace = (ctx: CanvasRenderingContext2D, u: number, j: number) => {
    ctx.beginPath();
    for (let q = 0; q <= 44; q++) {
      const t = q / 44;
      const x = w * 1.06 - t * w * 1.12;
      const y = Y(u, t) + j * Math.sin(t * 3 + j);
      if (q) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  };
  const shine = (u: number, b: number, alpha: number) => {
    const g = c.createLinearGradient(w, 0, 0, 0);
    const p1 = 0.27 + 0.07 * Math.sin(u * 4);
    const p2 = 0.76 + 0.05 * Math.sin(u * 5 + 2);
    const color = (l: number, k: number) => `hsla(${N ? 20 + k : 30 + k},${N ? 38 : 44}%,${l + b}%,${alpha})`;
    const lo = N ? 9 : 74;
    const md = N ? 17 : 81;
    const hi = N ? 40 : 93;
    for (const [p, l] of [[0, md], [p1 - 0.17, md], [p1, hi], [p1 + 0.17, md], [0.54, lo], [p2 - 0.12, md], [p2, (hi + md) / 2], [p2 + 0.14, md], [1, lo]] as const)
      g.addColorStop(Math.min(1, Math.max(0, p)), color(l, l / 14));
    return g;
  };
  c.lineCap = 'round';
  const small = document.createElement('canvas');
  small.width = Math.max(24, w / 26);
  small.height = Math.max(24, h / 26);
  const s = small.getContext('2d')!;
  s.scale(small.width / w, small.height / h);
  s.lineCap = 'round';
  s.fillStyle = base;
  s.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const u = i / 70;
    s.strokeStyle = shine(u, (N ? 5 : 3) * Math.sin(u * 17) + (N ? 2 : 1.5) * Math.sin(u * 41), 1);
    s.lineWidth = h / 22;
    trace(s, u, 0);
    s.stroke();
  }
  const mid = document.createElement('canvas');
  mid.width = w / 5;
  mid.height = h / 5;
  const m = mid.getContext('2d')!;
  m.imageSmoothingQuality = c.imageSmoothingQuality = 'high';
  m.drawImage(small, 0, 0, mid.width, mid.height);
  c.drawImage(mid, 0, 0, w, h);
  // الشعرات الرفيعة على دفعات صغيرة
  const total = w < 600 ? 500 : 1100;
  let i = 0;
  const strands = () => {
    if (run !== paintRun) return;
    for (const end = Math.min(total, i + 50); i < end; i++) {
      const u = rnd();
      const b = (rnd() - 0.45) * (N ? 22 : 15);
      c.strokeStyle = shine(u, b + (N ? 5 : 3) * Math.sin(u * 17), 0.12 + rnd() * 0.26);
      c.lineWidth = 0.5 + rnd() * 0.8;
      trace(c, u, (rnd() - 0.5) * h * 0.03);
      c.stroke();
    }
    if (i < total) idle(strands);
  };
  idle(strands);
}

function bend(el: HTMLElement, svg: SVGSVGElement, made: Map<string, string>) {
  const w = Math.round(el.offsetWidth);
  const h = Math.round(el.offsetHeight);
  if (!w || !h || w * h > 420000) return;
  const R = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2, w / 2);
  const key = [w, h, Math.round(R)].join('-');
  if (!made.has(key)) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d')!;
    const im = x.createImageData(w, h);
    const E = Math.min(26, h / 2);
    for (let j = 0, p = 0; j < h; j++)
      for (let i = 0; i < w; i++, p += 4) {
        const qx = Math.abs(i + 0.5 - w / 2) - (w / 2 - R);
        const qy = Math.abs(j + 0.5 - h / 2) - (h / 2 - R);
        const ax = Math.max(qx, 0);
        const ay = Math.max(qy, 0);
        const l = Math.hypot(ax, ay);
        const dist = R - l - Math.min(Math.max(qx, qy), 0);
        let nx = 0;
        let ny = 0;
        if (l > 0) { nx = ax / l; ny = ay / l; } else if (qx > qy) nx = 1; else ny = 1;
        const f = dist < E ? Math.pow(1 - Math.max(dist, 0) / E, 2) : 0;
        im.data[p] = 128 - Math.sign(i - w / 2) * nx * f * 127;
        im.data[p + 1] = 128 - Math.sign(j - h / 2) * ny * f * 127;
        im.data[p + 2] = 128;
        im.data[p + 3] = 255;
      }
    x.putImageData(im, 0, 0);
    const id = `lq${made.size}`;
    svg.insertAdjacentHTML('beforeend', `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="b"/><feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="b" in2="m" scale="62" xChannelSelector="R" yChannelSelector="G"/></filter>`);
    made.set(key, id);
  }
  el.style.backdropFilter = `url(#${made.get(key)}) saturate(1.35)`;
}

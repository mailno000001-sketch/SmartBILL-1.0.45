
function kelvinToRgb(kelvin: number): [number, number, number] {
  const t = kelvin / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
  }
  if (t <= 66) {
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
  } else {
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  }
  if (t >= 66) {
    b = 255;
  } else if (t <= 19) {
    b = 0;
  } else {
    b = 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  }
  const cl = (x: number) => Math.min(255, Math.max(0, x));
  return [cl(r) / 255, cl(g) / 255, cl(b) / 255];
}

function rgbToOklch(rgb: [number, number, number]): { C: number; H: number } {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const [lr, lg, lb] = rgb.map(lin) as [number, number, number];
  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;
  const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  let H = Math.atan2(B, A) * (180 / Math.PI);
  if (H < 0) H += 360;
  return { C: Math.sqrt(A * A + B * B), H };
}

export function sliderToKelvin(warmth: number): number {
  const w = Math.max(0, Math.min(100, warmth));
  return w <= 50 ? 10000 - (w / 50) * 3500 : 6500 - ((w - 50) / 50) * 3800;
}

export function warmthToOklch(warmth: number): { hue: number; chroma: number; kelvin: number } {
  const kelvin = sliderToKelvin(warmth);
  const { C, H } = rgbToOklch(kelvinToRgb(kelvin));
  const scale = kelvin <= 6500 ? 0.2 : 0.26;
  let chroma = C * scale;
  let hue = H;
  if (chroma < 0.006) {
    chroma = 0.003;
    hue = 70;
  }
  return { hue, chroma, kelvin: Math.round(kelvin) };
}

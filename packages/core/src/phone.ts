export const toLatinDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** موبايل مصري بصيغة 01xxxxxxxxx، أو null */
export function normalizeEgPhone(input: string): string | null {
  let s = toLatinDigits(input).replace(/[\s\-()‎‏]/g, '');
  if (s.startsWith('+20')) s = '0' + s.slice(3);
  else if (s.startsWith('0020')) s = '0' + s.slice(4);
  else if (s.startsWith('20') && s.length === 12) s = '0' + s.slice(2);
  return /^01[0125]\d{8}$/.test(s) ? s : null;
}

export const toWhatsappNumber = (local: string) => `20${local.slice(1)}`;

/** أسعار: أعداد صحيحة بالقرش */
export const formatMoney = (piasters: number) => {
  const sign = piasters < 0 ? '-' : '';
  const abs = Math.abs(piasters);
  const pounds = Math.floor(abs / 100).toLocaleString('en-US');
  return `${sign}${pounds}${abs % 100 ? '.' + String(abs % 100).padStart(2, '0') : ''} جنيه`;
};

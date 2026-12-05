import type { HsnGstRate } from '@/types';
import { validateGSTIN } from './validation';

export const GST_RATE_CONFIG = {
  GST_RATE_MAX: 100,        
  TCS_RATE_MAX: 1,          
  TDS_RATE_MAX: 10,         
  B2CL_THRESHOLD_PRE_2024_08: 250000,
  B2CL_THRESHOLD_FROM_2024_08: 100000,
  LATE_FEE: {
    NIL_PER_DAY_CGST: 10,
    NIL_CAP_CGST: 250,
    NON_NIL_PER_DAY_CGST: 25,
    NON_NIL_CAP_CGST_DEFAULT: 2500,
    NON_NIL_TIERS: [
      { maxPrevTurnover: 15000000, capCgst: 1000 },
      { maxPrevTurnover: 50000000, capCgst: 2500 },
      { maxPrevTurnover: Infinity, capCgst: 5000 },
    ],
  },
  GSTR1_LATE_FEE: {
    PER_DAY_CGST: 25,
    CAP_CGST_AATO_LE_5CR: 2000,
    CAP_CGST_AATO_GT_5CR: 5000,
  },
  INTEREST_RATE_LATE_ITC: 0.18,
  INTEREST_RATE_LATE_TAX: 0.18,
  CAPITAL_GOODS_USEFUL_LIFE_MONTHS: 60,
  RULE_37_DAYS: 180,
  WASTAGE_TOLERANCE_PERCENT: 5,
  RECON_TOLERANCE: { FLOOR: 1, RATE: 0.00001, CEIL: 100 },
  DEFAULT_REORDER_LEVEL: 5,
} as const;

export function b2clThresholdFor(invoiceDate: string): number {
  if (typeof invoiceDate !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(invoiceDate)) {
    return GST_RATE_CONFIG.B2CL_THRESHOLD_PRE_2024_08;
  }
  return invoiceDate >= '2024-08-01'
    ? GST_RATE_CONFIG.B2CL_THRESHOLD_FROM_2024_08
    : GST_RATE_CONFIG.B2CL_THRESHOLD_PRE_2024_08;
}

export function defaultGstFilingPeriod(at: Date = new Date()): { year: string; month: string } {
  let m = at.getMonth();
  let y = at.getFullYear();
  if (at.getDate() <= 20) {
    m = m - 1;
    if (m < 0) {
      m = 11;
      y = y - 1;
    }
  }
  return { year: String(y), month: String(m + 1).padStart(2, '0') };
}

export function fyRange(fy: string): [string, string] | null {
  const m = fy.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const startY = parseInt(m[1], 10);
  return [`${startY}-04-01`, `${startY + 1}-03-31`];
}

export const INDIAN_STATES: Record<string, string> = {
  '01': 'Jammu & Kashmir','02': 'Himachal Pradesh','03': 'Punjab','04': 'Chandigarh',
  '05': 'Uttarakhand','06': 'Haryana','07': 'Delhi','08': 'Rajasthan','09': 'Uttar Pradesh',
  '10': 'Bihar','11': 'Sikkim','12': 'Arunachal Pradesh','13': 'Nagaland','14': 'Manipur',
  '15': 'Mizoram','16': 'Tripura','17': 'Meghalaya','18': 'Assam','19': 'West Bengal',
  '20': 'Jharkhand','21': 'Odisha','22': 'Chhattisgarh','23': 'Madhya Pradesh','24': 'Gujarat',
  '26': 'DNH & Daman & Diu','27': 'Maharashtra',
  '29': 'Karnataka','30': 'Goa','31': 'Lakshadweep','32': 'Kerala','33': 'Tamil Nadu',
  '34': 'Puducherry','35': 'Andaman & Nicobar Islands','36': 'Telangana','37': 'Andhra Pradesh','38': 'Ladakh',
  '96': 'Other Territory',
  '97': 'Special Economic Zone (SEZ)',
  '99': 'Foreign Territory',
};

const HSN_GST_MAP: Record<string, HsnGstRate> = {
  '4804': { rate: 5, desc: 'Kraft paper, uncoated' }, '480411': { rate: 5, desc: 'Kraft liner board' },
  '480419': { rate: 5, desc: 'Other kraft paper' }, '480441': { rate: 5, desc: 'Corrugating medium' },
  '480451': { rate: 5, desc: 'Sack kraft paper' }, '4805': { rate: 5, desc: 'Other uncoated paper/board' },
  '480511': { rate: 5, desc: 'Fluting paper' }, '480512': { rate: 5, desc: 'Test liner' },
  '480524': { rate: 5, desc: 'Grey board' }, '4810': { rate: 5, desc: 'Duplex board (coated)' },
  '481011': { rate: 5, desc: 'Coated paper for writing' }, '481032': { rate: 5, desc: 'Duplex board coated' },
  '4811': { rate: 5, desc: 'Laminates, pouches, composite packaging' }, '481110': { rate: 5, desc: 'Creped paper' },
  '4819': { rate: 12, desc: 'Boxes/cartons (parent — use 6-digit: 481910 non-corrugated 12% OR 481920 corrugated 5%)' },
  '481910': { rate: 12, desc: 'Folding cartons (mono / non-corrugated)' },
  '48191010': { rate: 12, desc: 'Folding cartons — non-corrugated' },
  '48191090': { rate: 12, desc: 'Duplex boxes (non-corrugated)' },
  '481920': { rate: 5, desc: 'Corrugated boxes/cases' }, '48192010': { rate: 5, desc: 'Corrugated boxes — food' },
  '48192090': { rate: 5, desc: 'Corrugated boxes — other' }, '4820': { rate: 5, desc: 'Notebooks, registers' },
  '482010': { rate: 5, desc: 'Register/account books' }, '4821': { rate: 5, desc: 'Paper labels' },
  '482110': { rate: 5, desc: 'Paper jute labels' }, '48211010': { rate: 5, desc: 'Printed paper labels (adhesive)' },
  '48211090': { rate: 5, desc: 'Other printed paper labels' }, '482190': { rate: 5, desc: 'Other paper labels' },
  '482210': { rate: 5, desc: 'Folders/binders' }, '482369': { rate: 5, desc: 'Moulded paper products' },
  '482390': { rate: 5, desc: 'Other paper/paperboard products' },
  '4818': { rate: 18, desc: 'Paper napkins, tissues, sanitary goods (18%)' },
  '4707': { rate: 5, desc: 'Waste paper (scrap)' }, '470710': { rate: 5, desc: 'Waste paper — corrugated/kraft' },
  '470720': { rate: 5, desc: 'Waste paper — bleached' }, '470730': { rate: 5, desc: 'Waste paper — unbleached' },
  '3901': { rate: 18, desc: 'HDPE/LDPE granules' }, '390110': { rate: 18, desc: 'LDPE granules' },
  '390120': { rate: 18, desc: 'HDPE granules' }, '390210': { rate: 18, desc: 'PP granules' },
  '3907': { rate: 18, desc: 'PET granules' }, '390761': { rate: 18, desc: 'PET resin' },
  '3917': { rate: 18, desc: 'Plastic tubes, pipes' }, '3919': { rate: 18, desc: 'Self-adhesive films (BOPP tape)' },
  '391910': { rate: 18, desc: 'Self-adhesive films (rolls)' }, '39191012': { rate: 18, desc: 'BOPP tape' },
  '3920': { rate: 18, desc: 'Plastic films (stretch/shrink film)' }, '392010': { rate: 18, desc: 'PE film (LDPE/HDPE)' },
  '39201011': { rate: 18, desc: 'LDPE film' }, '39201019': { rate: 18, desc: 'HDPE film' },
  '39201021': { rate: 18, desc: 'BOPP film' }, '39201031': { rate: 18, desc: 'PET film' },
  '392041': { rate: 18, desc: 'PVC film (flexible)' }, '392061': { rate: 18, desc: 'PET film/sheet' },
  '3923': { rate: 18, desc: 'Plastic packaging (bags, containers)' }, '392310': { rate: 18, desc: 'Plastic boxes/cases' },
  '392321': { rate: 18, desc: 'HDPE/LDPE bags/sacks' }, '39232110': { rate: 18, desc: 'HDPE/PP woven bags' },
  '392329': { rate: 18, desc: 'PP/PET bags/sacks' }, '39232910': { rate: 18, desc: 'PP woven bags' },
  '392330': { rate: 18, desc: 'Plastic bottles/flasks' }, '39233010': { rate: 18, desc: 'PET bottles' },
  '392350': { rate: 18, desc: 'Plastic caps/closures/lids' }, '392390': { rate: 18, desc: 'Other plastic packaging' },
  '39239010': { rate: 18, desc: 'PET strapping' }, '3926': { rate: 18, desc: 'Other plastic (nylon straps, bubble wrap)' },
  '392690': { rate: 18, desc: 'Other plastic articles' },
  '4016': { rate: 18, desc: 'Rubber packaging, foam, gaskets' }, '401693': { rate: 18, desc: 'Rubber foam (padding)' },
  '7310': { rate: 18, desc: 'Steel/tin containers, drums' }, '731010': { rate: 18, desc: 'Steel drums' },
  '731021': { rate: 18, desc: 'Steel cans' }, '7312': { rate: 18, desc: 'Metal strapping (steel)' },
  '7612': { rate: 18, desc: 'Aluminum containers, foil' }, '761210': { rate: 18, desc: 'Aluminum drums' },
  '8309': { rate: 18, desc: 'Bottle caps, closures, crown corks' }, '830910': { rate: 18, desc: 'Crown corks' },
  '830990': { rate: 18, desc: 'Other bottle caps/closures' },
  '3915': { rate: 18, desc: 'Plastic waste/scrap' },
  '391510': { rate: 18, desc: 'Plastic scrap — polymers' },
  '391520': { rate: 18, desc: 'Plastic scrap — polymers of ethylene' },
  '391530': { rate: 18, desc: 'Plastic scrap — polymers of vinyl chloride' },
  '391590': { rate: 18, desc: 'Plastic scrap — other' },
  '7204': { rate: 18, desc: 'Ferrous metal scrap' },
  '720410': { rate: 18, desc: 'Cast iron scrap' },
  '720430': { rate: 18, desc: 'Steel turning scrap' },
  '7404': { rate: 18, desc: 'Copper scrap' },
  '7602': { rate: 18, desc: 'Aluminum scrap' },
  '7010': { rate: 18, desc: 'Glass bottles, carboys' }, '701090': { rate: 18, desc: 'Other glass containers' },
  '4415': { rate: 5, desc: 'Wooden cases/boxes/crates/pallets' }, '441510': { rate: 5, desc: 'Wooden cases/boxes' },
  '441520': { rate: 5, desc: 'Wooden pallets' },
  '4908': { rate: 18, desc: 'Printed labels, stickers, decals' }, '490810': { rate: 18, desc: 'Adhesive printed labels' },
  '3506': { rate: 18, desc: 'Adhesives, glue (corrugation)' }, '350610': { rate: 18, desc: 'Adhesives (retail)' },
  '350699': { rate: 18, desc: 'Industrial adhesives' }, '3215': { rate: 18, desc: 'Printing ink' },
  '321511': { rate: 18, desc: 'Printing ink — black' }, '321519': { rate: 18, desc: 'Printing ink — colors' },
  '3701': { rate: 18, desc: 'Photographic plates (CTP)' }, '370130': { rate: 18, desc: 'CTP plates' },
  '3707': { rate: 18, desc: 'Photographic chemicals' }, '8442': { rate: 18, desc: 'Printing machinery, plates, cylinders' },
  '844210': { rate: 18, desc: 'Printing plates/cylinders' }, '84421010': { rate: 18, desc: 'CTP/PS plates' },
  '8422': { rate: 18, desc: 'Packaging machinery' }, '842240': { rate: 18, desc: 'Packing/wrapping machines' },
  '8477': { rate: 18, desc: 'Plastic working machinery' }, '847710': { rate: 18, desc: 'Injection molding' },
  '5607': { rate: 5, desc: 'Twine, cordage, rope (default — enter 6-digit sub-code for PE/PP at 18%)' }, '560710': { rate: 5, desc: 'Jute twine (5%)' },
  '560721': { rate: 5, desc: 'Sisal twine (5%)' }, '560731': { rate: 5, desc: 'Coir twine (5%)' },
  '560741': { rate: 18, desc: 'PE twine/strap (18%)' }, '560742': { rate: 18, desc: 'PP twine/strap (18%)' },
  '2523': { rate: 28, desc: 'Cement (28%)' },
  '9983': { rate: 18, desc: 'IT/consulting services' }, '998314': { rate: 18, desc: 'Software development' },
  '9985': { rate: 18, desc: 'Job work — packaging/printing/lamination' }, '998511': { rate: 18, desc: 'Job work — packaging' },
  '998512': { rate: 18, desc: 'Job work — printing' }, '998513': { rate: 18, desc: 'Job work — lamination' },
  '9965': { rate: 5, desc: 'GTA (Goods Transport Agency) — RCM 5%' }, '9982': { rate: 18, desc: 'Legal services (RCM)' },
};

export const getGstRateForHsn = (hsn: string): HsnGstRate | null => {
  if (!hsn) return null;
  const code = String(hsn).trim();
  if (!/^\d{4}$|^\d{6}$|^\d{8}$/.test(code)) return null;
  const raw: HsnGstRate | undefined =
    HSN_GST_MAP[code] ||
    HSN_GST_MAP[code.substring(0, 6)] ||
    HSN_GST_MAP[code.substring(0, 4)];
  if (!raw) return null;
  const cgst = raw.cgst !== undefined ? raw.cgst : raw.rate / 2;
  const sgst = raw.sgst !== undefined ? raw.sgst : raw.rate / 2;
  const igst = raw.igst !== undefined ? raw.igst : raw.rate;
  return { rate: raw.rate, cgst, sgst, igst, cess: raw.cess, desc: raw.desc };
};

export const getStateCodeFromGst = (gstin: string): string => {
  if (!gstin) return '';
  const g = String(gstin).trim().toUpperCase();
  if (g.length !== 15) return '';
  return g.substring(0, 2);
};

const normalizeStateName = (name: string): string =>
  !name ? '' : String(name).toLowerCase().trim()
    .replace(/\bj\s*(?:&|and\s*)\s*k\b/g, 'jammu and kashmir') 
    .replace(/\ba\s*(?:&|and\s*)\s*n\b/g, 'andaman and nicobar') 
    .replace(/\s*&\s*/g, ' and ')    
    .replace(/\s+/g, ' ');            

export const getStateCodeFromPos = (pos: string): string => {
  if (!pos) return '';
  const match = String(pos).trim().match(/^(\d{2})(?:[-\s]|$)/);
  if (match) return match[1];
  const canon = (s: string) => normalizeStateName(s).replace(/\s+islands?$/, '');
  const normalizedPos = canon(pos);
  for (const [code, name] of Object.entries(INDIAN_STATES)) {
    if (canon(name) === normalizedPos) return code;
  }
  return '';
};

export const isInterState = (sellerGst: string, placeOfSupply: string): boolean | null => {
  const sCode = getStateCodeFromGst(sellerGst);
  const pCode = getStateCodeFromPos(placeOfSupply);
  if (!sCode || !pCode) return null;
  return sCode !== pCode;
};

export const getStateOptions = (): { value: string; label: string }[] =>
  Object.entries(INDIAN_STATES).map(([code, name]) => ({ value: `${code}-${name}`, label: `${code} - ${name}` }));

export function validateGstin(gstin: string): boolean {
  return validateGSTIN(gstin).valid;
}

export function validateVehicleNo(vehicleNo: string): boolean {
  if (!vehicleNo) return false;
  const s = String(vehicleNo).toUpperCase().replace(/\s+/g, '');
  return /^[A-Z]{2}\d{2}[A-Z]{1,3}\d{4}$/.test(s)
    || /^\d{2}BH\d{4}[A-Z]\d$/.test(s)
    || /^[A-Z]\d{6}$/.test(s)                 
    || /^\d{2,3}[A-Z]{2,3}\d{1,4}$/.test(s);   
}


export const DEFAULT_TEMPLATE = {
  id: 'tpl_legacy',
  name: 'Standard Template',
  isDefault: true,
  currency: 'INR',
  notes: '',
  bankDetails: '',
  terms: '',
  dueDateDays: 0,
  items: [],
  defaultHsn: '',
  defaultCgst: 0,
  defaultSgst: 0,
  defaultIgst: 0,
  defaultUnit: 'Nos',
  defaultInsurance: 0,
  defaultTcsRate: 0,
  defaultRoundOff: 0,
  defaultModeOfTransport: '',
  defaultVehicleNo: '',
  defaultDiscountType: 'flat' as const,
  defaultDiscount: 0,
  defaultTcsType: 'percentage' as const,
  defaultTdsRate: 0,
  defaultReverseCharge: 'No',
  defaultPlaceOfSupply: '',
  updatedAt: Date.now(),
  showDeclaration: true,
  columns: { hsn: true, cgst: true, sgst: true, igst: false, unit: true, cess: true, actions: true },
  fields: { placeOfSupply: true, modeOfTransport: true, insurance: true, tcs: true, discount: true, pan: true, udyam: true },
};

export const EXTRACTION_PROMPT = `You are an expert OCR AI parsing an Indian GST/Tally ERP invoice. ACHIEVE 100% ACCURACY. DO NOT MISS FIELDS. DO NOT CALCULATE TOTALS OR AMOUNTS.
1. HEADER: Extract Invoice Number, Date, Due Date, PO Number, E-Way Bill, Vehicle No, Reverse Charge, Place of Supply. (Dates YYYY-MM-DD).
2. PARTIES (Crucial): Extract exact names, addresses, GSTIN, PAN, and Udyam Aadhaar for Seller and Buyer. IMPORTANT: Only extract the 15-character GSTIN (format: 2 digits + 5 letters + 4 digits + 1 letter + 1 alphanumeric + Z + 1 alphanumeric). Do NOT grab Udyam Aadhaar or PAN when asked for GSTIN. If GSTIN is not visible, leave it empty.
3. DATA SEPARATION: Compile general notes into "notes", bank details into "bankDetails", and terms into "terms". DO NOT merge them. For bankDetails, always output as a single concatenated string in this exact order: "Bank: <bank name> | A/c Holder: <holder name> | A/c No: <account number> | Branch: <branch> | IFSC: <ifsc code>". If any field is missing, omit it from the string.
4. LINE ITEMS: DO NOT merge or combine line items. Keep every item on its own separate line exactly as in the source document. Get HSN, Qty, Unit, Price. Get taxes (CGST, SGST, IGST) as percentages only (e.g. 9 for 9%, 14 for 14%, 28 for 28%) so the final amount matches the scanned document. DO NOT calculate amounts. IMPORTANT: If a tax percentage cell contains non-numeric text (e.g. "NOS", "—", blank), look at the tax-summary section below the line-item table for the correct percentage and use that value. If still not found, use 0.
5. DISCOUNTS & TCS: If a discount is present, determine if it is a flat amount or a percentage. If it is a flat amount, set "discountType" to "flat" and "discount" to the flat value. If it is a percentage, set "discountType" to "percentage" and "discount" to the percentage value. Do the same for TCS: if TCS is a flat amount, set "tcsType" to "flat" and "tcsRate" to the flat value. If TCS is a percentage, set "tcsType" to "percentage" and "tcsRate" to the percentage value.
6. PACKING CHARGES: If packing charges or packing expenses are mentioned separately on the invoice, include them as "packingCharges" (numeric). If not present, use 0.
Output ONLY valid structured JSON: {"invoiceNumber": "STRING", "date": "YYYY-MM-DD", "dueDate": "YYYY-MM-DD", "sellerName": "STRING", "sellerAddress": "STRING", "sellerGst": "STRING", "sellerPan": "STRING", "sellerUdyam": "STRING", "buyerName": "STRING", "buyerAddress": "STRING", "buyerGst": "STRING", "buyerPan": "STRING", "buyerUdyam": "STRING", "poNumber": "STRING", "placeOfSupply": "STRING", "modeOfTransport": "STRING", "vehicleNo": "STRING", "ewayBillNo": "STRING", "reverseCharge": "Yes or No", "items": [{ "description": "STRING", "hsn": "STRING", "quantity": NUMBER, "unit": "STRING", "price": NUMBER, "cgst": NUMBER, "sgst": NUMBER, "igst": NUMBER }], "discount": NUMBER, "discountType": "flat or percentage", "insurance": NUMBER, "packingCharges": NUMBER, "tcs": NUMBER, "tcsType": "flat or percentage", "roundOff": NUMBER, "notes": "STRING", "bankDetails": "STRING", "terms": "STRING"}`;

export const MAX_ATTACHMENTS = 5;

export const ACCEPTED_ATTACHMENT_TYPES = '.png,.jpg,.jpeg,.pdf';

export const LOCAL_STORAGE_KEYS = {
  THEME_PREF: 'smartbill_theme_pref',
  DARK_MODE: 'smartbill_dark_mode', 
  ACCENT: 'smartbill_accent',
  WARMTH: 'smartbill_warmth',
  ANIMATION_SPEED: 'smartbill_animation_speed',
  SMOOTH_SCROLL: 'smartbill_smooth_scroll',
  HIGH_CONTRAST: 'smartbill_high_contrast',
  FONT_SIZE: 'smartbill_font_size',
  A11Y_FONT_SIZE: 'smartbill_a11y_font_size',
  FONT_SCALE: 'smartbill_font_scale',
  TEXT_STYLE: 'smartbill_text_style',
  TOUR_DISMISSED: 'smartbill_tour_dismissed',
  PINNED_TABS: 'smartbill_pinned_tabs',
  COLLAPSED_SECTIONS: 'smartbill_collapsed_sections',
  SIDEBAR_PINNED: 'smartbill_sidebar_pinned',
  ACTIVE_TAB: 'smartbill_active_tab',
  ACTIVE_BRANCH: 'smartbill_active_branch',
  RECENT_OPENED: 'smartbill_recent_opened',
  IDLE_TIMEOUT_MS: 'smartbill_idle_timeout_ms',
  AUDIT_LOG_CAP: 'smartbill_audit_log_cap',
  AI_MODELS: 'smartbill_ai_models_v2',
  SAVED_VIEWS: 'smartbill_saved_views',
  RECON_2B_ACTIONS: 'smartbill_2b_recon_actions',
  REMINDER_WEBHOOK: 'smartbill_reminder_webhook',
  CRASH_STASH_FAILED: 'smartbill_crash_stash_failed',
} as const;

export const AI_MODEL_PRICING: Record<string, { input: number; output: number }> = {
  'gemini-4-carbon': { input: 2.00, output: 10.00 },
  'gemini-4-argon': { input: 2.00, output: 10.00 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 },
  'gemini-3.6-flash': { input: 0.75, output: 3.75 },
  'gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.50 },
  'mistral-ocr-4-1': { input: 0.50, output: 0.50 },
  'mistral-small-2603': { input: 0.15, output: 0.60 },
  'meta-llama/llama-4-scout:free': { input: 0, output: 0 },
  'meta-llama/llama-4-scout-17b-16e-instruct': { input: 0, output: 0 },
  'gemini-2.0-flash': { input: 0.075, output: 0.30 },
  'gemini-2.0-flash-lite': { input: 0.075, output: 0.30 },
  'gemini-2.5-flash': { input: 0.15, output: 0.60 },
  'gemini-2.5-pro': { input: 1.25, output: 5.00 },
  'mistral-ocr-latest': { input: 0.50, output: 0.50 },
  'mistral-small-latest': { input: 0.20, output: 0.60 },
};

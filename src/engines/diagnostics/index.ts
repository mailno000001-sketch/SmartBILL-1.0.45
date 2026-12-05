export { diagnosticsEngine, initDiagnosticsEngine, diagnosticsBlockedByLock, __resetEngineForTests } from './engine';
export { captureError, reconcileCrashMarkers, installGlobalCapture } from './capture';
export { runDiagnosticsScan, loadScanContext, computeScore, scoreToStatus } from './scanner';
export { repairIssues, REPAIR_REGISTRY, setEditorDirtyInvoiceId, __getEditorDirtyInvoiceIdForTests } from './repair';
export {
  downloadDiagnosticsJson,
  downloadDiagnosticsCsv,
  buildDiagnosticsBundle,
  downloadTextFile,
  eventsToCsv,
  loggerEntriesToCsv,
} from './exporter';
export {
  loadState,
  getState,
  subscribe,
  getSettings,
  clearEvents,
  setCrashMarker,
  appendEvent,
  setReport,
} from './store';
export {
  DIAG_ENGINE_VERSION,
  DIAG_BUNDLE_SCHEMA,
  DIAG_STATE_KEY,
  DIAG_CRASH_LS_KEY,
  DIAG_SESSION_LS_KEY,
  DIAG_MAX_EVENTS,
  DIAG_MATH_TOLERANCE,
  ISSUE_CODE_META,
} from './constants';
export { verifyInvoiceMath, verifyCompanyProfile, isValidISODate } from './checks/math';
export {
  verifyInvoiceShape,
  verifyInvoiceReferences,
  verifyFyArchives,
  verifyAuditLog,
} from './checks/integrity';
export { verifyEnvironment } from './checks/environment';
export { __resetForTests as __resetStoreForTests } from './store';
export { __resetCaptureForTests } from './capture';

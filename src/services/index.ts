
export {
  idb,
  fallbackMainCompression,
  getBase64WithSmartCompression,
  prepareLogoForInvoice,
  computeLogoFitDimensions,
  LOGO_FIT_MAX_WIDTH,
  LOGO_FIT_MAX_HEIGHT,
  extractDominantColor,
  factoryReset,
  registerPendingWrite,
  markFlushed,
  flushPendingToIdb,
  mirrorPendingToLocalStorage,
  reconcileCrashStash,
  requestPersistentStorage,
  invoicesStore,
  installDataEncryptionKey,
  markDataEncryptionLocked,
  resetDataEncryption,
  isDataEncryptionActive,
  getDataEncryptionKey,
  migrateStoresToEncrypted,
  migrateStoresToPlaintext,
  rekeyEncryptedStores,
  SENSITIVE_KV_KEYS,
  isSensitiveKvKey,
} from './idb';
export type { InvoiceStoreRecord, EncryptedInvoiceRecord, AnyInvoiceStoreRecord, AtRestMigrationResult } from './idb';
export { fetchAIWithKeyRotation } from './ai-fetch';
export { buildGeminiFetchOptions, buildMistralOcrFetchOptions, buildMistralChatFetchOptions, buildOpenAiVisionFetchOptions } from './ai-scanner';
export {
  saveAutoBackup,
  buildBackupPayload,
  collectBackupKv,
  getBackupPassphrase,
  setBackupPassphrase,
  getLastAutoBackupAt,
  savePreRestoreSnapshot,
  getPreRestoreSnapshot,
  PRERESTORE_SNAPSHOT_KEY,
} from './backup';
export type { BackupDirHandle, BackupPayloadExtras, CollectKvOptions, CollectedKv, PrerestoreSnapshot } from './backup';
export { logger, flushLogger } from './logger';
export {
  INVOICES_STORE_PSEUDO_KEY,
  beginRemoteApplyWindow,
  createInitialBookkeeping,
  decideSyncAction,
  endRemoteApplyWindow,
  isRemoteApplyWindowActive,
  isSyncTrackedKey,
  markSyncDataDirtyIfTracked,
  mergeCompaniesForSync,
  mergeKvForSync,
  mergeLedgersForSync,
  newDeviceId,
  noteInvoiceStoreWrite,
  subscribeSyncDirty,
} from './syncCore';
export type {
  RemoteSyncFileMeta,
  SyncBookkeeping,
  SyncEvent,
  SyncOutcome,
  SyncReason,
  SyncStatus,
} from './syncCore';
export {
  deriveKeyFromPassphrase,
  encryptString,
  decryptString,
  checkRateLimit,
  rateLimited,
  RATE_LIMITS,
  validateFileUpload,
  sha256,
  constantTimeEqual,
  BACKUP_MAGIC,
  MAX_BACKUP_SIZE_BYTES,
  deriveAesKeyFromPassword,
  deriveAesKeyBytesFromPassword,
  importAesKey,
  aesGcmEncrypt,
  aesGcmDecrypt,
  bytesToHex,
  hexToBytes,
} from './crypto';
export type { FileValidationResult, AesGcmEnvelope } from './crypto';
export { isProxyAvailable, callGeminiViaProxy, callMistralViaProxy, callOpenAiCompatibleViaProxy } from './ai-proxy-client';
export {
  getScanModelCatalog,
  isCatalogStale,
  refreshScanModelCatalog,
  getAutoCascadeModels,
  resolveGeminiDefaultModel,
  resolveMistralOcrModel,
  resolveMistralChatModel,
  resolveOpenRouterModel,
  resolveGroqModel,
  OPENROUTER_SCAN_MODEL_ID,
  GROQ_SCAN_MODEL_ID,
} from './ai-models';
export { pluginRegistry } from './plugins';
export type { Plugin } from './plugins';
export {
  recordAiUsage,
  estimateAiCost,
  estimateTokensFromText,
  getAiUsageSummary,
  getDailyTokenBudget,
  setDailyTokenBudget,
  DEFAULT_DAILY_TOKEN_BUDGET,
  checkAiBudgetCap,
} from './integrations/cost-tracking';

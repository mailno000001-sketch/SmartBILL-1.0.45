import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const BUILD_SCRIPT = path.join(ROOT, 'scripts', 'build.ts');

function readBuildScript(): string {
  return readFileSync(BUILD_SCRIPT, 'utf8');
}

describe('build script — delivery-artifact cleanup (REVIEW FIX task 9-d)', () => {
  it('scripts/build.ts exists and is non-empty', () => {
    expect(existsSync(BUILD_SCRIPT)).toBe(true);
    const src = readBuildScript();
    expect(src.length).toBeGreaterThan(500);
  });

  it('cleans BOTH the legacy + versioned source-zip names (versioned-zip regex)', () => {
    const src = readBuildScript();
    expect(src).toContain('/^smartbill-source(-v\\d+)?\\.zip$/i');
    const re = /^smartbill-source(-v\d+)?\.zip$/i;
    expect(re.test('smartbill-source.zip')).toBe(true); 
    expect(re.test('smartbill-source-v24.zip')).toBe(true); 
    expect(re.test('smartbill-source-v9.zip')).toBe(true); 
    expect(re.test('SMARTBILL-SOURCE-V24.ZIP')).toBe(true); 
    expect(re.test('smartbill-source-v24.zip.bak')).toBe(false);
    expect(re.test('smartbill-logo.zip')).toBe(false);
    expect(re.test('smartbill-source-v24.txt')).toBe(false);
  });

  it('runs the cleanup AFTER staging public/ into the standalone server', () => {
    const src = readBuildScript();
    const publicCopy = src.indexOf('await copyDir(publicSrc, publicDest)');
    const cleanupRegex = src.indexOf('/^smartbill-source(-v\\d+)?\\.zip$/i');
    expect(publicCopy).toBeGreaterThan(-1);
    expect(cleanupRegex).toBeGreaterThan(-1);
    expect(cleanupRegex).toBeGreaterThan(publicCopy);
  });

  it('also removes the staged download.html (delivery page, not app surface)', () => {
    const src = readBuildScript();
    expect(src).toContain("path.join(publicDest, 'download.html')");
    expect(src).toMatch(/fs\.rm\(\s*path\.join\(publicDest, 'download\.html'\)\s*,\s*\{\s*force:\s*true\s*\}/);
  });
});

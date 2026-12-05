import sharp from 'sharp';
import path from 'node:path';
import { promises as fs } from 'node:fs';

const ROOT = path.resolve(process.cwd());
const LOGO_PATH = path.join(ROOT, 'public', 'smartbill-logo-1024.png');
const OUT_DIR = path.join(ROOT, 'src-tauri', 'icons');

const TARGETS = [
  { file: '32x32.png', size: 32 },
  { file: '64x64.png', size: 64 },
  { file: '128x128.png', size: 128 },
  { file: '128x128@2x.png', size: 256 },
  { file: 'icon.png', size: 512 },
  { file: 'Square30x30Logo.png', size: 30 },
  { file: 'Square44x44Logo.png', size: 44 },
  { file: 'Square71x71Logo.png', size: 71 },
  { file: 'Square89x89Logo.png', size: 89 },
  { file: 'Square107x107Logo.png', size: 107 },
  { file: 'Square142x142Logo.png', size: 142 },
  { file: 'Square150x150Logo.png', size: 150 },
  { file: 'Square284x284Logo.png', size: 284 },
  { file: 'Square310x310Logo.png', size: 310 },
  { file: 'StoreLogo.png', size: 50 },
];

function pngToIco(png: Buffer, width: number, height: number): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);      
  header.writeUInt16LE(1, 2);      
  header.writeUInt16LE(1, 4);      

  const entry = Buffer.alloc(16);
  entry.writeUInt8(width >= 256 ? 0 : width, 0);   
  entry.writeUInt8(height >= 256 ? 0 : height, 1); 
  entry.writeUInt8(0, 2);          
  entry.writeUInt8(0, 3);          
  entry.writeUInt16LE(1, 4);       
  entry.writeUInt16LE(32, 6);      
  entry.writeUInt32LE(png.length, 8);  
  entry.writeUInt32LE(22, 12);     

  return Buffer.concat([header, entry, png]);
}

function pngsToIcns(chunks: Array<{ type: string; png: Buffer }>): Buffer {
  const body = chunks.map(({ type, png }) => {
    const entry = Buffer.alloc(8);
    entry.write(type, 0, 'ascii');
    entry.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([entry, png]);
  });
  const total = body.reduce((sum, b) => sum + b.length, 0) + 8;
  const header = Buffer.alloc(8);
  header.write('icns', 0, 'ascii');
  header.writeUInt32BE(total, 4);
  return Buffer.concat([header, ...body]);
}

async function main(): Promise<void> {
  const master = await fs.readFile(LOGO_PATH);
  await fs.mkdir(OUT_DIR, { recursive: true });
  await Promise.all(
    TARGETS.map(async ({ file, size }) => {
      const out = path.join(OUT_DIR, file);
      await sharp(master)
        .resize(size, size, { fit: 'contain' })
        .png({ compressionLevel: 9 })
        .toFile(out);
      console.log(`  ✓ wrote src-tauri/icons/${file} (${size}×${size})`);
    }),
  );

  const png256 = await sharp(master)
    .resize(256, 256, { fit: 'contain' })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await fs.writeFile(path.join(OUT_DIR, 'icon.ico'), pngToIco(png256, 256, 256));
  console.log('  ✓ wrote src-tauri/icons/icon.ico (256×256 PNG-embedded ICO)');

  const icnsSizes: Array<{ type: string; size: number }> = [
    { type: 'ic11', size: 32 },    
    { type: 'ic12', size: 64 },    
    { type: 'ic07', size: 128 },   
    { type: 'ic08', size: 256 },   
    { type: 'ic09', size: 512 },   
    { type: 'ic10', size: 1024 },  
  ];
  const icnsChunks: Array<{ type: string; png: Buffer }> = [];
  for (const { type, size } of icnsSizes) {
    icnsChunks.push({
      type,
      png: await sharp(master).resize(size, size, { fit: 'contain' }).png({ compressionLevel: 9 }).toBuffer(),
    });
  }
  await fs.writeFile(path.join(OUT_DIR, 'icon.icns'), pngsToIcns(icnsChunks));
  console.log('  ✓ wrote src-tauri/icons/icon.icns (PNG-embedded ICNS, 32→1024)');

  console.log('Tauri icon set generated (PNGs + Windows .ico + macOS .icns).');
  console.log('');
  console.log('CI regenerates the full platform set with:');
  console.log('  bunx tauri icon public/smartbill-logo-1024.png');
}
main().catch((err) => {
  console.error('Tauri icon generation failed:', err);
  process.exit(1);
});

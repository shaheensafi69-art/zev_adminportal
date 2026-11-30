import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import util from 'util';
import { requireAdminSession } from '@/lib/adminAuth';

const execPromise = util.promisify(exec);

const APP_ROOT = path.resolve(process.cwd(), '../zev-app');
const STICKERS_DIR = path.join(APP_ROOT, 'assets/stikers');
const GENERATOR_SCRIPT = path.join(APP_ROOT, 'tools/stickers_manifest_generator.py');
const MANIFEST_PATH = path.join(STICKERS_DIR, 'stickers_manifest.json');

export async function GET(request: NextRequest) {
  const auth = requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    if (!fs.existsSync(STICKERS_DIR)) {
      return NextResponse.json({
        success: true,
        packs: [],
        totalPacks: 0,
        totalStickers: 0,
        manifestFound: false,
        warning: `Directory not found: ${STICKERS_DIR}`,
      });
    }

    const entries = fs.readdirSync(STICKERS_DIR, { withFileTypes: true });
    const packFolders = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.'));

    let totalStickers = 0;
    const packs = packFolders.map((dir) => {
      const folderPath = path.join(STICKERS_DIR, dir.name);
      const files = fs
        .readdirSync(folderPath)
        .filter((f) => !f.startsWith('.') && /\.(tgs|json|webp|png)$/i.test(f));

      totalStickers += files.length;

      return {
        id: dir.name,
        name: dir.name.replace(/([a-z])([A-Z])/g, '$1 $2'),
        stickersCount: files.length,
        files: files.slice(0, 15),
      };
    });

    let manifestData = null;
    if (fs.existsSync(MANIFEST_PATH)) {
      try {
        manifestData = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'));
      } catch (_) {}
    }

    return NextResponse.json({
      success: true,
      packs,
      totalPacks: packs.length,
      totalStickers,
      manifestFound: !!manifestData,
      manifest: manifestData,
    });
  } catch (err: any) {
    console.error('Error reading stickers in admin:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const contentType = request.headers.get('content-type') || '';

    // Handle Multipart form data (File uploads)
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const packName = (formData.get('packName') as string || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
      const files = formData.getAll('files') as File[];

      if (!packName) {
        return NextResponse.json({ success: false, error: 'Pack name is required' }, { status: 400 });
      }

      const targetDir = path.join(STICKERS_DIR, packName);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      let savedCount = 0;
      for (const file of files) {
        const buffer = Buffer.from(await file.arrayBuffer());
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '');
        fs.writeFileSync(path.join(targetDir, safeName), buffer);
        savedCount++;
      }

      // Automatically execute manifest generator in background!
      let generatorOutput = '';
      try {
        const { stdout, stderr } = await execPromise(`python3 "${GENERATOR_SCRIPT}"`, {
          cwd: APP_ROOT,
        });
        generatorOutput = stdout || stderr;
      } catch (genErr: any) {
        console.warn('Auto manifest generator warning:', genErr.message);
        generatorOutput = genErr.message;
      }

      return NextResponse.json({
        success: true,
        message: `Pack '${packName}' uploaded successfully (${savedCount} files)`,
        generatorOutput,
      });
    }

    // Handle JSON actions
    const body = await request.json();
    const { action, packName } = body;

    if (action === 'generate_manifest') {
      const { stdout, stderr } = await execPromise(`python3 "${GENERATOR_SCRIPT}"`, {
        cwd: APP_ROOT,
      });

      let updatedManifest = null;
      if (fs.existsSync(MANIFEST_PATH)) {
        try {
          updatedManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'));
        } catch (_) {}
      }

      return NextResponse.json({
        success: true,
        message: 'Manifest generated and Cloudflare CDN assets synced successfully!',
        output: stdout || stderr,
        manifest: updatedManifest,
      });
    }

    if (action === 'delete_pack') {
      if (!packName) {
        return NextResponse.json({ success: false, error: 'Pack name required' }, { status: 400 });
      }

      const targetDir = path.join(STICKERS_DIR, packName);
      if (fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }

      // Auto regenerate manifest
      try {
        await execPromise(`python3 "${GENERATOR_SCRIPT}"`, { cwd: APP_ROOT });
      } catch (_) {}

      return NextResponse.json({
        success: true,
        message: `Pack '${packName}' deleted and manifest updated.`,
      });
    }

    return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (err: any) {
    console.error('Error in stickers route:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

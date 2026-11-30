import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/adminAuth';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { 
  uploadObjectToR2, 
  deleteObjectFromR2, 
  getStickerContentType, 
  getR2Config 
} from '@/lib/r2';

function formatTitle(name: string): string {
  const s = name.replace(/([a-z])([A-Z])/g, '$1 $2');
  return s.replace(/[_-]/g, ' ').trim();
}

function detectEmoji(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('goose') || lower.includes('duck') || lower.includes('bird')) return '🪿';
  if (lower.includes('cherry')) return '🍒';
  if (lower.includes('strawberry') || lower.includes('berry')) return '🍓';
  if (lower.includes('cat') || lower.includes('kitten')) return '🐱';
  if (lower.includes('dog') || lower.includes('puppy')) return '🐶';
  if (lower.includes('bear')) return '🐻';
  if (lower.includes('fire') || lower.includes('flame')) return '🔥';
  if (lower.includes('love') || lower.includes('heart')) return '❤️';
  if (lower.includes('cool') || lower.includes('meme')) return '😎';
  if (lower.includes('fun') || lower.includes('party')) return '🎉';
  return '✨';
}

/**
 * Regenerates the stickers_manifest.json from database records
 * and uploads it directly to Cloudflare R2 (media.zevapp.com).
 */
async function regenerateAndUploadR2Manifest(): Promise<any> {
  const { data: packs, error: packsErr } = await supabaseAdmin
    .from('sticker_packs')
    .select('*')
    .order('created_at', { ascending: true });

  if (packsErr) {
    console.error('Error fetching sticker packs for manifest:', packsErr);
    throw new Error(`Failed to fetch sticker packs: ${packsErr.message}`);
  }

  const { data: stickers, error: stickersErr } = await supabaseAdmin
    .from('stickers')
    .select('*')
    .order('sort_order', { ascending: true });

  if (stickersErr) {
    console.error('Error fetching stickers for manifest:', stickersErr);
    throw new Error(`Failed to fetch stickers: ${stickersErr.message}`);
  }

  const formattedPacks = (packs || []).map((p) => {
    const packStickers = (stickers || [])
      .filter((s) => s.pack_id === p.id)
      .map((s) => ({
        id: s.id,
        name: s.name,
        emoji: s.emoji || p.icon_emoji || '✨',
        url: s.url,
        localAsset: s.local_asset || null,
        isAnimated: s.is_animated ?? true,
      }));

    const coverUrl = p.cover_url || packStickers[0]?.url || null;

    return {
      id: p.id,
      title: p.title || formatTitle(p.name),
      iconEmoji: p.icon_emoji || detectEmoji(p.name),
      coverUrl,
      isAnimated: p.is_animated ?? true,
      stickersCount: packStickers.length,
      stickers: packStickers,
    };
  });

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    cdnBase: 'https://media.zevapp.com/stickers',
    totalPacks: formattedPacks.length,
    totalStickers: formattedPacks.reduce((acc, p) => acc + p.stickersCount, 0),
    packs: formattedPacks,
  };

  const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8');
  await uploadObjectToR2({
    objectKey: 'stickers/stickers_manifest.json',
    body: manifestBuffer,
    contentType: 'application/json',
    cacheControl: 'no-cache, no-store, must-revalidate, max-age=0',
  });

  return manifest;
}

export async function GET(request: NextRequest) {
  const auth = requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const { data: packs, error: packsErr } = await supabaseAdmin
      .from('sticker_packs')
      .select('*')
      .order('created_at', { ascending: false });

    if (packsErr) {
      console.error('Database query error on sticker_packs:', packsErr);
      return NextResponse.json({ success: false, error: packsErr.message }, { status: 500 });
    }

    const { data: stickers, error: stErr } = await supabaseAdmin
      .from('stickers')
      .select('*')
      .order('sort_order', { ascending: true });

    if (stErr) {
      console.error('Database query error on stickers:', stErr);
      return NextResponse.json({ success: false, error: stErr.message }, { status: 500 });
    }

    const packList = (packs || []).map((p) => {
      const packStickers = (stickers || []).filter((s) => s.pack_id === p.id);
      const coverUrl = p.cover_url || packStickers[0]?.url || null;
      return {
        id: p.id,
        name: p.title || formatTitle(p.name),
        iconEmoji: p.icon_emoji || detectEmoji(p.name),
        coverUrl,
        stickersCount: packStickers.length || p.stickers_count || 0,
        files: packStickers.slice(0, 15).map((s) => s.file_name),
        sampleUrls: packStickers.slice(0, 8).map((s) => s.url),
        createdAt: p.created_at,
      };
    });

    const totalStickers = (stickers || []).length;

    return NextResponse.json({
      success: true,
      packs: packList,
      totalPacks: packList.length,
      totalStickers,
      manifestFound: true,
      cdnBase: 'https://media.zevapp.com/stickers',
    });
  } catch (err: any) {
    console.error('Error fetching stickers in admin API:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = requireAdminSession(request);
  if (!auth.ok) return auth.response;

  try {
    const contentType = request.headers.get('content-type') || '';

    // ========================================================
    // 1. MULTIPART FORM DATA: DIRECT CLOUDFLARE R2 UPLOAD
    // ========================================================
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const rawPackName = (formData.get('packName') as string || '').trim();
      const customEmoji = (formData.get('iconEmoji') as string || '').trim();
      const coverFileName = (formData.get('coverFileName') as string || '').trim();
      const files = formData.getAll('files') as File[];

      const cleanPackId = rawPackName.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanPackId) {
        return NextResponse.json(
          { success: false, error: 'A valid pack folder name is required (letters, numbers, hyphens).' },
          { status: 400 }
        );
      }

      if (!files || files.length === 0) {
        return NextResponse.json(
          { success: false, error: 'Please select at least one sticker file (.tgs, .json, .webp, .png).' },
          { status: 400 }
        );
      }

      const packTitle = formatTitle(cleanPackId);
      const iconEmoji = customEmoji || detectEmoji(cleanPackId);

      // Upload each file directly to Cloudflare R2
      const uploadedStickers: any[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const buffer = Buffer.from(await file.arrayBuffer());
        const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '');
        const fileContentType = getStickerContentType(safeFileName);
        const objectKey = `stickers/${cleanPackId}/${safeFileName}`;

        const publicUrl = await uploadObjectToR2({
          objectKey,
          body: buffer,
          contentType: fileContentType,
          cacheControl: 'public, max-age=31536000, immutable',
        });

        const nameWithoutExt = safeFileName.replace(/\.[^/.]+$/, '');
        const cleanName = formatTitle(nameWithoutExt);

        uploadedStickers.push({
          id: `${cleanPackId}_${nameWithoutExt}`,
          pack_id: cleanPackId,
          name: cleanName,
          emoji: iconEmoji,
          url: publicUrl,
          file_name: safeFileName,
          local_asset: null,
          is_animated: true,
          sort_order: i,
          created_at: new Date().toISOString(),
        });
      }

      // If a cover sticker was selected by admin, place it at sort_order 0
      if (coverFileName) {
        const coverIdx = uploadedStickers.findIndex(
          (s) => s.file_name.toLowerCase() === coverFileName.toLowerCase()
        );
        if (coverIdx !== -1) {
          const [coverSticker] = uploadedStickers.splice(coverIdx, 1);
          uploadedStickers.unshift(coverSticker);
        }
      }

      // Reassign sequential sort_order
      uploadedStickers.forEach((s, idx) => {
        s.sort_order = idx;
      });

      const coverSticker = uploadedStickers[0];
      const coverUrl = coverSticker?.url || null;

      // Upsert pack into PostgreSQL `sticker_packs`
      const { error: packUpsertErr } = await supabaseAdmin
        .from('sticker_packs')
        .upsert({
          id: cleanPackId,
          name: cleanPackId,
          title: packTitle,
          icon_emoji: iconEmoji,
          cover_url: coverUrl,
          is_animated: true,
          stickers_count: uploadedStickers.length,
          manifest_url: 'https://media.zevapp.com/stickers/stickers_manifest.json',
          updated_at: new Date().toISOString(),
        });

      if (packUpsertErr) {
        console.error('Error saving sticker_pack to DB:', packUpsertErr);
        throw new Error(`Failed to save pack to database: ${packUpsertErr.message}`);
      }

      // Clear previous stickers for this pack if re-uploading
      await supabaseAdmin.from('stickers').delete().eq('pack_id', cleanPackId);

      // Insert all stickers into PostgreSQL `stickers` table in batches
      const batchSize = 50;
      for (let i = 0; i < uploadedStickers.length; i += batchSize) {
        const batch = uploadedStickers.slice(i, i + batchSize);
        const { error: batchErr } = await supabaseAdmin.from('stickers').insert(batch);
        if (batchErr) {
          console.error('Error saving stickers batch to DB:', batchErr);
          throw new Error(`Failed to save stickers to database: ${batchErr.message}`);
        }
      }

      // Automatically regenerate Cloudflare R2 stickers_manifest.json
      let manifest = null;
      try {
        manifest = await regenerateAndUploadR2Manifest();
      } catch (manErr: any) {
        console.warn('Manifest generation warning:', manErr);
      }

      return NextResponse.json({
        success: true,
        message: `Pack '${packTitle}' (${uploadedStickers.length} stickers) uploaded to Cloudflare R2 and synced to database!`,
        pack: {
          id: cleanPackId,
          title: packTitle,
          iconEmoji,
          stickersCount: uploadedStickers.length,
        },
        manifest,
      });
    }

    // ========================================================
    // 2. JSON ACTIONS (generate_manifest / delete_pack)
    // ========================================================
    const body = await request.json();
    const { action, packName } = body;

    if (action === 'generate_manifest') {
      const manifest = await regenerateAndUploadR2Manifest();
      return NextResponse.json({
        success: true,
        message: 'Manifest regenerated and synced to Cloudflare R2 successfully!',
        manifest,
      });
    }

    if (action === 'delete_pack') {
      if (!packName) {
        return NextResponse.json({ success: false, error: 'Pack name is required' }, { status: 400 });
      }

      // Delete from database (foreign key cascade removes all stickers)
      const { error: delErr } = await supabaseAdmin
        .from('sticker_packs')
        .delete()
        .eq('id', packName);

      if (delErr) {
        return NextResponse.json({ success: false, error: delErr.message }, { status: 500 });
      }

      // Regenerate manifest without this pack
      const updatedManifest = await regenerateAndUploadR2Manifest();

      return NextResponse.json({
        success: true,
        message: `Pack '${packName}' deleted from database and manifest updated.`,
        manifest: updatedManifest,
      });
    }

    return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
  } catch (err: any) {
    console.error('Error in stickers route POST:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

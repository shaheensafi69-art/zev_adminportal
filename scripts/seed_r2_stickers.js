const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const envPath = path.join(__dirname, '../.env');
const env = fs.readFileSync(envPath, 'utf-8');
const getEnv = (k) => env.match(new RegExp(k + '="([^"]+)"'))?.[1];

const accountId = getEnv('CLOUDFLARE_ACCOUNT_ID');
const accessKeyId = getEnv('CLOUDFLARE_R2_ACCESS_KEY_ID');
const secretAccessKey = getEnv('CLOUDFLARE_R2_SECRET_ACCESS_KEY');
const bucketName = getEnv('CLOUDFLARE_R2_BUCKET_NAME');
const publicDomain = getEnv('CLOUDFLARE_R2_PUBLIC_DOMAIN');
const dbUrl = env.match(/DATABASE_DIRECT_URL="([^"]+)"/)?.[1];

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}
function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}
function getSignatureKey(key, dateStamp, region, service) {
  const kDate = hmacSha256('AWS4' + key, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

async function uploadToR2(objectKey, body, contentType, cacheControl = 'public, max-age=31536000, immutable') {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${bucketName}/${objectKey}`;
  
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const dateStamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`;
  const amzDate = `${dateStamp}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const payloadHash = sha256Hex(body);

  const headerMap = {
    'cache-control': cacheControl,
    'content-type': contentType,
    'host': host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate
  };

  const sortedKeys = Object.keys(headerMap).sort();
  const canonicalHeaders = sortedKeys.map(k => `${k}:${headerMap[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const signingKey = getSignatureKey(secretAccessKey, dateStamp, region, service);
  const signature = hmacSha256(signingKey, stringToSign).toString('hex');
  const authHeader = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: 'PUT',
    headers: {
      'Authorization': authHeader,
      'cache-control': cacheControl,
      'content-type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate
    },
    body: body
  });

  if (!res.ok) {
    throw new Error(`R2 upload failed: ${res.status} ${await res.text()}`);
  }
  return `${publicDomain}/${objectKey}`;
}

function getContentType(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.tgs') return 'application/gzip';
  if (ext === '.json') return 'application/json';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.png') return 'image/png';
  return 'application/octet-stream';
}

async function run() {
  const manifestPath = '/Users/Safi_Sahib/zev-app/assets/stikers/stickers_manifest.json';
  const manifestData = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  const baseLocalDir = '/Users/Safi_Sahib/zev-app/assets/stikers';

  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });

  console.log(`🚀 Starting upload of ${manifestData.totalStickers} stickers to Cloudflare R2 and DB...`);

  let uploadedCount = 0;
  for (const pack of manifestData.packs) {
    console.log(`\n📦 Processing Pack: ${pack.title} (${pack.stickers.length} stickers)...`);
    
    // Insert/update pack in DB
    await pool.query(
      `INSERT INTO public.sticker_packs (id, name, title, icon_emoji, is_animated, stickers_count, manifest_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         title = EXCLUDED.title,
         icon_emoji = EXCLUDED.icon_emoji,
         stickers_count = EXCLUDED.stickers_count,
         updated_at = NOW();`,
      [pack.id, pack.id, pack.title, pack.iconEmoji, pack.isAnimated !== false, pack.stickersCount, `${publicDomain}/stickers/stickers_manifest.json`]
    );

    let sortOrder = 0;
    for (const sticker of pack.stickers) {
      sortOrder++;
      const localRelative = sticker.localAsset.replace('assets/stikers/', '');
      const localFilePath = path.join(baseLocalDir, localRelative);

      if (fs.existsSync(localFilePath)) {
        const fileBuffer = fs.readFileSync(localFilePath);
        const objectKey = `stickers/${localRelative}`;
        const cType = getContentType(localFilePath);

        await uploadToR2(objectKey, fileBuffer, cType);
        uploadedCount++;
        process.stdout.write('.');

        // Insert sticker into DB
        await pool.query(
          `INSERT INTO public.stickers (id, pack_id, name, emoji, url, file_name, local_asset, is_animated, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             emoji = EXCLUDED.emoji,
             url = EXCLUDED.url,
             sort_order = EXCLUDED.sort_order;`,
          [sticker.id, pack.id, sticker.name, sticker.emoji, `${publicDomain}/${objectKey}`, path.basename(localFilePath), sticker.localAsset, true, sortOrder]
        );
      } else {
        console.warn('File not found:', localFilePath);
      }
    }
    console.log(`\n✅ Finished pack: ${pack.title}`);
  }

  // Upload stickers_manifest.json to R2
  console.log('\n📄 Uploading stickers_manifest.json to Cloudflare R2...');
  const manifestBuffer = fs.readFileSync(manifestPath);
  await uploadToR2('stickers/stickers_manifest.json', manifestBuffer, 'application/json', 'public, max-age=60, s-maxage=300');
  console.log(`🎉 Manifest uploaded to: ${publicDomain}/stickers/stickers_manifest.json`);

  const dbPacks = await pool.query('SELECT count(*) FROM public.sticker_packs;');
  const dbStickers = await pool.query('SELECT count(*) FROM public.stickers;');
  console.log(`📊 DB Verification: ${dbPacks.rows[0].count} packs, ${dbStickers.rows[0].count} stickers in database.`);
  
  await pool.end();
}

run().catch(console.error);

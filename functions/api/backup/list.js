import { requireHisAdmin } from '../../_utils/his-auth.js';

// GET /api/backup/list
// Lists backup ZIP files in the Supabase Storage bucket so the UI can show
// real artifact history and offer a restore picker.

export async function collectBackupZipFiles(listPrefix, prefixes, enqueue) {
  const zips = [];

  async function collectZips(prefix, depth) {
    if (depth > 4) return;
    const items = await listPrefix(prefix);
    for (const it of items) {
      if (!it || !it.name) continue;
      const full = prefix ? `${prefix}/${it.name}` : it.name;
      const isFolder = it.id === null || it.id === undefined;
      if (isFolder) {
        if (enqueue) {
          if (validArchivePrefix(full)) enqueue(full);
        } else {
          await collectZips(full, depth + 1);
        }
      } else if (it.name.toLowerCase().endsWith('.zip')) {
        zips.push({
          name: full,
          size: it.metadata?.size ?? null,
          created_at: it.created_at || it.updated_at || it.metadata?.lastModified || null,
          path: full,
        });
      }
    }
  }

  if (prefixes) {
    await Promise.all(prefixes.map(prefix => collectZips(prefix, 0)));
    return zips;
  }

  const rootItems = await listPrefix('');
  for (const it of rootItems) {
    if (!it || !it.name || it.id === null || it.id === undefined) continue;
    if (!it.name.toLowerCase().endsWith('.zip')) continue;
    zips.push({
      name: it.name,
      size: it.metadata?.size ?? null,
      created_at: it.created_at || it.updated_at || it.metadata?.lastModified || null,
      path: it.name,
    });
  }

  await collectZips('backups', 0);
  await collectZips('HIS Backup', 0);
  return zips;
}

function validArchivePrefix(prefix) {
  return /^(?:backups(?:\/\d{4}(?:\/\d{2})?)?|HIS Backup(?:\/\d{2}(?:\/\d{2}(?:\/\d{4})?)?)?)$/.test(prefix);
}

export async function onRequestGet(ctx) {
  const { env } = ctx;
  const auth = await requireHisAdmin(ctx);
  if (auth.response) return auth.response;

  const supabaseUrl = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const bucket = env.SUPABASE_STORAGE_BUCKET || 'his-backups';

  if (!supabaseUrl || !serviceKey) {
    return new Response(
      JSON.stringify({
        status: 'error',
        error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing in Cloudflare Pages env',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }

  // Supabase Storage `object/list` is NOT recursive — a given prefix returns
  // only its immediate children (sub-"folders" come back as entries with a
  // null `id`/`metadata`). The backup workflow stores zips under
  // `HIS Backup/DD/MM/YYYY/backup-*.zip` (and legacy `backups/YYYY/MM`), so
  // a flat list of the root finds no current zips. Walk only those archive trees.
  async function listPrefix(prefix) {
    const resp = await fetch(
      `${supabaseUrl}/storage/v1/object/list/${encodeURIComponent(bucket)}`,
      {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prefix,
          limit: 1000,
          sortBy: { column: 'created_at', order: 'desc' },
        }),
      },
    );
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`Storage list HTTP ${resp.status}: ${text.slice(0, 200)}`);
    }
    const items = await resp.json();
    return Array.isArray(items) ? items : [];
  }

  // Recursively collect .zip files only inside known archive trees.
  // The bucket also contains content-addressed application Storage blobs under
  // blobs/sha256. Walking from the bucket root used to traverse those blobs and
  // exceed the Cloudflare Worker subrequest limit.
  try {
    const prefixes = new URL(ctx.request.url).searchParams.getAll('prefix');
    if (prefixes.length > 12 || prefixes.some(prefix => prefix !== '' && !validArchivePrefix(prefix))) {
      return Response.json({ status: 'error', error: 'Invalid archive prefix' }, { status: 400 });
    }
    const folders = [];
    const zips = await collectBackupZipFiles(listPrefix, prefixes.length ? prefixes : null, prefixes.length ? prefix => folders.push(prefix) : null);
    zips.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    return new Response(
      JSON.stringify({ bucket, count: zips.length, folders, files: prefixes.length ? zips : zips.slice(0, 100) }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ status: 'error', error: err.message }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }
}

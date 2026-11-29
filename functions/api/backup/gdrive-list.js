import { requireHisAdmin } from '../../_utils/his-auth.js';
import { getDriveAccessToken, parseDriveCredentials } from '../../_utils/google-drive.js';

// GET /api/backup/gdrive-list
// Lists backup ZIP files in the configured Google Drive folder using the
// OAuth or service-account credentials stored in Cloudflare Pages env. This lets
// the Backup view show Drive backups alongside Supabase Storage backups.
//
// Env vars (Cloudflare Pages):
//   GOOGLE_DRIVE_OAUTH_JSON      — authorized-user JSON with a refresh token
//   GOOGLE_SERVICE_ACCOUNT_JSON  — service-account fallback
//   GOOGLE_DRIVE_FOLDER_ID       — Drive folder ID the SA has access to

export async function onRequestGet(ctx) {
  const { env } = ctx;
  const auth = await requireHisAdmin(ctx);
  if (auth.response) return auth.response;

  const oauthJson = env.GOOGLE_DRIVE_OAUTH_JSON || '';
  const serviceJson = env.GOOGLE_SERVICE_ACCOUNT_JSON || '';
  const folderId = env.GOOGLE_DRIVE_FOLDER_ID || '';

  if (!oauthJson && !serviceJson) {
    return json({
      status: 'disabled',
      message: 'Google Drive credentials are not configured',
      files: [],
    });
  }
  if (!folderId) {
    return json({ status: 'error', error: 'GOOGLE_DRIVE_FOLDER_ID not set', files: [] });
  }

  const { candidates, failures: parseErrors } = parseDriveCredentials({
    GOOGLE_DRIVE_OAUTH_JSON: oauthJson,
    GOOGLE_SERVICE_ACCOUNT_JSON: serviceJson,
  });
  if (!candidates.length) {
    return json({ status: 'error', error: parseErrors.join('; '), files: [] });
  }

  const safeFolderId = String(folderId).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q =
    `('${safeFolderId}' in parents or appProperties has ` +
    `{ key='his_backup_root_id' and value='${safeFolderId}' }) and ` +
    `mimeType='application/zip' and trashed=false`;
  const url =
    'https://www.googleapis.com/drive/v3/files' +
    `?q=${encodeURIComponent(q)}` +
    '&fields=files(id,name,size,createdTime,webViewLink)' +
    '&orderBy=createdTime%20desc' +
    '&pageSize=100' +
    '&supportsAllDrives=true' +
    '&includeItemsFromAllDrives=true';

  const failures = [...parseErrors];
  let emptyListing;
  for (const candidate of candidates) {
    try {
      const token = await getDriveAccessToken(candidate.credentials);
      const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(`Drive list HTTP ${resp.status}: ${text.slice(0, 200)}`);
      }
      const data = await resp.json();
      if (!Array.isArray(data.files)) throw new Error("Invalid Drive listing");
      const files = data.files.map((f) => ({
        id: f.id,
        name: f.name,
        size: f.size ? parseInt(f.size, 10) : null,
        created_at: f.createdTime || null,
        web_view_link: f.webViewLink || null,
      }));

      const listing = {
        folder_id: folderId,
        count: files.length,
        files,
        credential_source: candidate.label,
      };
      if (files.length) return json(listing);
      // A Drive search can return 200 with zero matches for an inaccessible parent.
      const folderResponse = await fetch(
        'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(folderId) +
          '?fields=mimeType,trashed&supportsAllDrives=true',
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!folderResponse.ok) throw new Error(`Drive folder HTTP ${folderResponse.status}`);
      const folder = await folderResponse.json();
      if (folder.trashed || folder.mimeType !== 'application/vnd.google-apps.folder') {
        throw new Error('Configured Drive folder is unavailable');
      }
      emptyListing = listing;
    } catch (err) {
      failures.push(`${candidate.label}: ${err.message}`);
    }
  }

  if (emptyListing) return json(emptyListing);
  return json({
    status: 'error',
    error: `Google Drive is unavailable (${failures.join('; ')})`,
    files: [],
    primary_backup_active: true,
  });
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

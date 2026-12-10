import type { DocumentFileType } from "@/types/database";

export const ALLOWED_UPLOAD_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/zip",
  "application/x-zip-compressed",
  "application/vnd.rar",
  "application/x-rar-compressed",
]);

export const DOCUMENT_FILE_INPUT_ACCEPT = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".mp4",
  ".mov",
  ".webm",
  ".m4v",
  ".mp3",
  ".m4a",
  ".wav",
  ".txt",
  ".md",
  ".csv",
  ".zip",
  ".rar",
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/zip",
].join(",");

export const MAX_DIRECT_UPLOAD_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB (safe under Vercel 4.5 MB limit)

export const STUDYOS_DRIVE_FOLDER_NAME = "StudyOS_Library";
export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

const EXTENSION_TO_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".m4v": "video/x-m4v",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
};

const MIME_TO_FILE_TYPE: Record<string, DocumentFileType> = {
  "application/pdf": "pdf",
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
  "application/msword": "word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "word",
  "application/vnd.ms-powerpoint": "powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "powerpoint",
  "application/vnd.ms-excel": "excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "excel",
  "video/mp4": "video",
  "video/quicktime": "video",
  "video/webm": "video",
  "video/x-m4v": "video",
  "audio/mpeg": "audio",
  "audio/mp4": "audio",
  "audio/x-m4a": "audio",
  "audio/wav": "audio",
  "audio/x-wav": "audio",
  "text/plain": "text",
  "text/markdown": "text",
  "text/csv": "text",
  "application/zip": "archive",
  "application/x-zip-compressed": "archive",
  "application/vnd.rar": "archive",
  "application/x-rar-compressed": "archive",
};

function getFileExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot < 0) return "";
  return trimmed.slice(lastDot);
}

function normalizeMimeType(mimeType: string): string {
  return mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
}

export type ValidateUploadFileResult =
  | { ok: true; fileType: DocumentFileType; normalizedMime: string }
  | { ok: false; error: string };

/**
 * Validates uploaded textbook, slide, worksheet, media, or archive metadata against THA format rules.
 */
export function validateUploadFile(
  fileName: string,
  mimeType: string
): ValidateUploadFileResult {
  const ext = getFileExtension(fileName);
  const normalizedMime = normalizeMimeType(mimeType);

  let effectiveMime = normalizedMime;
  if (!effectiveMime || effectiveMime === "application/octet-stream") {
    effectiveMime = EXTENSION_TO_MIME[ext] ?? "";
  } else if (!ALLOWED_UPLOAD_MIMES.has(effectiveMime) && EXTENSION_TO_MIME[ext]) {
    // Handle browsers that send vendor/variant MIME strings for .docx/.xlsx/.pptx/.rar/.md
    effectiveMime = EXTENSION_TO_MIME[ext];
  }

  if (!ALLOWED_UPLOAD_MIMES.has(effectiveMime)) {
    return {
      ok: false,
      error:
        "Chỉ hỗ trợ PDF, Ảnh, Word, PowerPoint, Excel, Video (MP4/MOV/WEBM), Audio (MP3/M4A/WAV), Văn bản (TXT/MD/CSV) và Nén (ZIP/RAR).",
    };
  }

  return {
    ok: true,
    fileType: MIME_TO_FILE_TYPE[effectiveMime] ?? "pdf",
    normalizedMime: effectiveMime,
  };
}

interface GoogleOAuthEnv {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

function readGoogleOAuthEnv(): GoogleOAuthEnv {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() ?? "";

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error(
      "Google Drive OAuth2 is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI."
    );
  }

  return { clientId, clientSecret, redirectUri };
}

/**
 * Checks whether all required Google Drive OAuth2 environment variables are set.
 */
export function isGoogleDriveConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_REDIRECT_URI?.trim()
  );
}

/**
 * Builds the Google OAuth2 consent URL requesting offline access for the narrow `drive.file` scope.
 */
export function buildGoogleDriveAuthUrl(state: string): string {
  const { clientId, redirectUri } = readGoogleOAuthEnv();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: GOOGLE_DRIVE_SCOPE,
    state,
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

/**
 * Exchanges an authorization code from Google OAuth callback for access and refresh tokens.
 */
export async function exchangeGoogleDriveCode(code: string): Promise<{
  refresh_token?: string;
  access_token: string;
  expires_in: number;
}> {
  const { clientId, clientSecret, redirectUri } = readGoogleOAuthEnv();

  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Failed to exchange Google OAuth code (${response.status}): ${detail || response.statusText}`
    );
  }

  const data = (await response.json()) as {
    refresh_token?: string;
    access_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new Error("Google OAuth token response missing access_token.");
  }

  return {
    refresh_token: data.refresh_token,
    access_token: data.access_token,
    expires_in: typeof data.expires_in === "number" ? data.expires_in : 3600,
  };
}

/**
 * Exchanges a stored refresh token for a short-lived Google Drive access token.
 */
export async function refreshGoogleAccessToken(
  refreshToken: string
): Promise<string> {
  const { clientId, clientSecret } = readGoogleOAuthEnv();

  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token",
  });

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Failed to refresh Google access token (${response.status}): ${detail || response.statusText}`
    );
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("Google refresh response missing access_token.");
  }

  return data.access_token;
}

/**
 * Finds an existing non-trashed `StudyOS_Library` folder on Google Drive, or creates one.
 */
export async function ensureStudyOSFolder(accessToken: string): Promise<string> {
  const query = `name = '${STUDYOS_DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const searchParams = new URLSearchParams({
    q: query,
    fields: "files(id,name)",
    spaces: "drive",
    pageSize: "1",
  });

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?${searchParams.toString()}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!searchRes.ok) {
    const detail = await searchRes.text().catch(() => "");
    throw new Error(
      `Failed to query Google Drive folder (${searchRes.status}): ${detail || searchRes.statusText}`
    );
  }

  const searchJson = (await searchRes.json()) as {
    files?: Array<{ id?: string; name?: string }>;
  };

  const existingId = searchJson.files?.[0]?.id;
  if (existingId) {
    return existingId;
  }

  const createRes = await fetch("https://www.googleapis.com/drive/v3/files", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify({
      name: STUDYOS_DRIVE_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    }),
  });

  if (!createRes.ok) {
    const detail = await createRes.text().catch(() => "");
    throw new Error(
      `Failed to create StudyOS_Library folder (${createRes.status}): ${detail || createRes.statusText}`
    );
  }

  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error("Google Drive folder creation did not return an id.");
  }

  return created.id;
}

/**
 * Creates a Google Drive resumable upload session URI (`Location`) so the browser can PUT
 * large files directly to Drive without hitting Vercel's 4.5 MB serverless payload limit.
 */
export async function createDriveResumableSession(
  accessToken: string,
  opts: {
    name: string;
    mimeType: string;
    folderId: string;
    origin?: string | null;
  }
): Promise<string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": opts.mimeType,
  };

  if (opts.origin) {
    headers.Origin = opts.origin;
  }

  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: opts.name,
        parents: [opts.folderId],
      }),
    }
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Failed to initiate Drive resumable session (${response.status}): ${detail || response.statusText}`
    );
  }

  const uploadUrl = response.headers.get("location");
  if (!uploadUrl) {
    throw new Error("Google Drive resumable session response missing Location header.");
  }

  return uploadUrl;
}

/**
 * Uploads a small binary file (<= 3.5 MB, e.g., WebP region snapshot) directly via multipart upload.
 */
export async function uploadSmallFileToDrive(
  accessToken: string,
  opts: {
    name: string;
    mimeType: string;
    folderId: string;
    bytes: Uint8Array;
  }
): Promise<{ id: string; name: string; sizeBytes: number }> {
  const boundary = `studyos_boundary_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const metadataPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify({ name: opts.name, parents: [opts.folderId] })}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${opts.mimeType}\r\n\r\n`;
  const closingPart = `\r\n--${boundary}--`;

  const encoder = new TextEncoder();
  const preambleBytes = encoder.encode(metadataPart);
  const closingBytes = encoder.encode(closingPart);

  const combined = new Uint8Array(
    preambleBytes.byteLength + opts.bytes.byteLength + closingBytes.byteLength
  );
  combined.set(preambleBytes, 0);
  combined.set(opts.bytes, preambleBytes.byteLength);
  combined.set(closingBytes, preambleBytes.byteLength + opts.bytes.byteLength);

  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: combined,
    }
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Failed to upload file to Google Drive (${response.status}): ${detail || response.statusText}`
    );
  }

  const data = (await response.json()) as {
    id?: string;
    name?: string;
    size?: string | number;
  };

  if (!data.id) {
    throw new Error("Google Drive upload response missing file id.");
  }

  const parsedSize =
    typeof data.size === "number"
      ? data.size
      : typeof data.size === "string"
        ? Number.parseInt(data.size, 10)
        : opts.bytes.byteLength;

  return {
    id: data.id,
    name: data.name ?? opts.name,
    sizeBytes: Number.isFinite(parsedSize) ? parsedSize : opts.bytes.byteLength,
  };
}

/**
 * Fetches binary media from Google Drive v3 with optional HTTP Range forwarding.
 */
export async function fetchDriveFileResponse(
  accessToken: string,
  fileId: string,
  rangeHeader?: string | null
): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };

  if (rangeHeader) {
    headers.Range = rangeHeader;
  }

  return fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      method: "GET",
      headers,
    }
  );
}

/**
 * Updates the trashed flag on a Google Drive file (`true` moves to Trash, `false` restores).
 * Returns true if updated or already absent (404 when trashing).
 */
async function setDriveFileTrashedState(
  accessToken: string,
  fileId: string,
  trashed: boolean
): Promise<boolean> {
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ trashed }),
    }
  );

  if (trashed && response.status === 404) {
    return true;
  }
  return response.ok;
}

/**
 * Moves a Google Drive file to the user's Trash (recoverable for 30 days).
 */
export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<boolean> {
  return setDriveFileTrashedState(accessToken, fileId, true);
}

/**
 * Restores a soft-deleted Google Drive file out of Trash back to its original folder.
 */
export async function restoreDriveFile(
  accessToken: string,
  fileId: string
): Promise<boolean> {
  return setDriveFileTrashedState(accessToken, fileId, false);
}

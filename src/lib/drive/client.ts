export const ALLOWED_UPLOAD_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const MAX_DIRECT_UPLOAD_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB (safe under Vercel 4.5 MB limit)

export const STUDYOS_DRIVE_FOLDER_NAME = "StudyOS_Library";
export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

const SLIDE_OR_DOC_ERROR =
  "Hãy xuất Slide sang PDF để xem chuẩn font tiếng Việt và gắn ghi chú theo trang";

const BLOCKED_OFFICE_EXTENSIONS = new Set([".pptx", ".ppt", ".docx", ".doc"]);

const BLOCKED_OFFICE_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
]);

const EXTENSION_TO_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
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
  | { ok: true; fileType: "pdf" | "image" }
  | { ok: false; error: string };

/**
 * Validates uploaded textbook/image metadata against StudyOS format rules.
 * Explicitly rejects PowerPoint/Word files with an actionable Vietnamese prompt to export to PDF.
 */
export function validateUploadFile(
  fileName: string,
  mimeType: string
): ValidateUploadFileResult {
  const ext = getFileExtension(fileName);
  const normalizedMime = normalizeMimeType(mimeType);

  if (
    BLOCKED_OFFICE_EXTENSIONS.has(ext) ||
    BLOCKED_OFFICE_MIMES.has(normalizedMime)
  ) {
    return {
      ok: false,
      error: SLIDE_OR_DOC_ERROR,
    };
  }

  let effectiveMime = normalizedMime;
  if (!effectiveMime || effectiveMime === "application/octet-stream") {
    effectiveMime = EXTENSION_TO_MIME[ext] ?? "";
  }

  if (!ALLOWED_UPLOAD_MIMES.has(effectiveMime)) {
    return {
      ok: false,
      error: "Chỉ hỗ trợ định dạng PDF, PNG, JPG, JPEG hoặc WEBP.",
    };
  }

  return {
    ok: true,
    fileType: effectiveMime === "application/pdf" ? "pdf" : "image",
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

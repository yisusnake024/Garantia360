import { auth } from '../../lib/firebase.ts';
import { apiRequest } from '../../lib/api-client.ts';

interface DocumentAccessResponse {
  mode: 'SIGNED_URL' | 'DIRECT_API';
  url: string;
  fileName: string;
  mimeType: string;
}

export async function downloadPrivateDocument(documentId: number): Promise<void> {
  const access = await apiRequest<DocumentAccessResponse>(
    `/documents/${documentId}/access`
  );

  if (access.mode === 'SIGNED_URL') {
    const link = document.createElement('a');
    link.href = access.url;
    link.download = access.fileName;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }

  const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
  const response = await fetch(access.url, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });

  if (!response.ok) {
    throw new Error('No fue posible descargar el documento privado.');
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = access.fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

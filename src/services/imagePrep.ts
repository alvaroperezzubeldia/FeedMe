import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export interface PreparedMedia {
  uri: string;
  base64: string;
  mimeType: string;
}

/**
 * Redimensiona y comprime una imagen a máx. 800px de ancho (JPEG 0.7)
 * para acelerar la subida móvil y reducir el tiempo de respuesta de la IA.
 */
export async function prepareImageForAI(uri: string): Promise<PreparedMedia> {
  const context = ImageManipulator.manipulate(uri).resize({ width: 800 });
  const imageRef = await context.renderAsync();
  const saved = await imageRef.saveAsync({
    compress: 0.7,
    format: SaveFormat.JPEG,
    base64: true,
  });

  if (!saved.base64) {
    const file = new File(saved.uri);
    const base64 = await file.base64();
    return { uri: saved.uri, base64, mimeType: 'image/jpeg' };
  }

  return {
    uri: saved.uri,
    base64: saved.base64,
    mimeType: 'image/jpeg',
  };
}

/**
 * Lee un documento (por ejemplo PDF o imagen de analítica) a base64.
 */
export async function readFileAsBase64(uri: string, mimeType: string): Promise<PreparedMedia> {
  if (mimeType.startsWith('image/')) {
    return prepareImageForAI(uri);
  }
  const file = new File(uri);
  const base64 = await file.base64();
  return {
    uri,
    base64,
    mimeType: mimeType || 'application/pdf',
  };
}

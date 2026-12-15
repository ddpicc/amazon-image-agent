export const SUPPORTED_REFERENCE_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

const SUPPORTED_MIME_TYPE_SET = new Set<string>(SUPPORTED_REFERENCE_IMAGE_MIME_TYPES)

const MIME_TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
}

const FORMAT_LABEL_BY_MIME_TYPE: Record<string, string> = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WEBP',
  'image/avif': 'AVIF',
  'image/gif': 'GIF',
  'image/heic': 'HEIC',
  'image/heif': 'HEIF',
  'image/bmp': 'BMP',
  'image/tiff': 'TIFF',
}

export interface ReferenceImageFileLike {
  name?: string
  type?: string
}

export class ReferenceImageValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReferenceImageValidationError'
  }
}

export function resolveReferenceImageMimeType(file: ReferenceImageFileLike): string | null {
  const declaredType = (file.type || '').split(';')[0].trim().toLowerCase()
  if (declaredType) return declaredType

  const extension = file.name?.trim().toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]
  return extension ? MIME_TYPE_BY_EXTENSION[extension] || null : null
}

export function isSupportedReferenceImageFile(file: ReferenceImageFileLike): boolean {
  const mimeType = resolveReferenceImageMimeType(file)
  return Boolean(mimeType && SUPPORTED_MIME_TYPE_SET.has(mimeType))
}

function getReferenceImageFormatLabel(file: ReferenceImageFileLike): string {
  const mimeType = resolveReferenceImageMimeType(file)
  if (!mimeType) return '未知'
  return FORMAT_LABEL_BY_MIME_TYPE[mimeType] || mimeType.replace(/^image\//, '').toUpperCase()
}

export function getUnsupportedReferenceImagesMessage(files: ReferenceImageFileLike[]): string | null {
  const unsupportedFiles = files.filter((file) => !isSupportedReferenceImageFile(file))
  if (!unsupportedFiles.length) return null

  const formats = Array.from(new Set(unsupportedFiles.map(getReferenceImageFormatLabel)))
  const names = Array.from(new Set(
    unsupportedFiles
      .map((file) => file.name?.trim())
      .filter((name): name is string => Boolean(name)),
  ))
  const namePart = names.length ? `（${names.join('、')}）` : ''
  return `不支持 ${formats.join('、')} 格式的参考图${namePart}，仅支持 JPG、PNG、WEBP，请转换格式后重新上传。`
}

export function assertSupportedReferenceImageFiles(files: ReferenceImageFileLike[]): void {
  const message = getUnsupportedReferenceImagesMessage(files)
  if (message) throw new ReferenceImageValidationError(message)
}

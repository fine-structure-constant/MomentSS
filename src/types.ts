export type ToolId = 'stitch' | 'cover' | 'grid'

export type TextAlign = 'left' | 'center' | 'right'

export interface RichTextNode {
  type: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>
  content?: RichTextNode[]
}
export interface RichTextDocument {
  version: 1
  type: 'doc'
  content: RichTextNode[]
}

export interface ResourceMetadata {
  schemaVersion?: number
  displayName?: string
  originalName?: string
  taskId?: string
  importedAt?: number
  fileModifiedAt?: number
  capturedAt?: number
  capturedLocalTime?: string
  capturedOffsetMinutes?: number
  batchId?: string
  importOrder?: number
  updatedAt?: number
}

export interface Project {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  archivedAt?: number
}

export interface TextAppearance {
  emojiStyle?: 'native' | 'twemoji-v17' | 'fluent-v1'
  text: string
  richText?: RichTextDocument
  color: string
  background: string
  fontFamily: string
  fontSize: number
  fontWeight: 400 | 600 | 700
  italic: boolean
  align: TextAlign
  rotation: number
  lineHeight: number
}

export interface PhotoOverlay extends TextAppearance {
  /** Normalized center point and width inside the photo. Optional for legacy drafts. */
  x?: number
  y?: number
  width?: number
  backgroundOpacity?: number
  /** Text-container styling. Optional fields keep older drafts compatible. */
  boxPadding?: number
  borderStyle?: 'none' | 'solid' | 'dashed' | 'dotted'
  borderWidth?: number
  borderColor?: string
  borderRadius?: number
  /** Legacy three-position drafts are migrated at render time. */
  position?: 'top' | 'center' | 'bottom'
}

export interface PhotoBlock extends ResourceMetadata {
  thumbnail?: Blob
  id: string
  sourceId?: string
  type: 'photo'
  name: string
  blob: Blob
  /** Dimensions refer to the oriented image. Original bytes stay unchanged. */
  turns?: number
  width: number
  height: number
  overlay?: PhotoOverlay
  /** Percentage of the natural rendered height used by the photo frame. */
  frameHeight?: number
  /** Crop controls inside the frame. Optional for legacy drafts. */
  cropZoom?: number
  cropX?: number
  cropY?: number
}

export interface PhotoRowBlock {
  id: string
  type: 'photo-row'
  photos: PhotoBlock[]
  widths?: number[]
  /** Row height as a percentage of the full collage content width. */
  heightRatio?: number
  /** Gap between the two cells in output pixels. */
  gap?: number
}

export interface TextBlock extends TextAppearance, ResourceMetadata {
  id: string
  sourceId?: string
  type: 'text'
  padding: number
}

export type ComposerBlock = PhotoBlock | PhotoRowBlock | TextBlock

export type ImportedAsset = PhotoBlock | TextBlock

export interface ComposerSettings {
  width: number
  gap: number
  padding: number
  background: string
  format: 'image/jpeg' | 'image/png'
  quality: number
}

export interface CropState {
  zoom: number
  x: number
  y: number
}

export interface SourceImage {
  name: string
  blob: Blob
  /** Dimensions refer to the oriented image. Original bytes stay unchanged. */
  turns?: number
  width: number
  height: number
}

export interface StitchDraft {
  blocks: ComposerBlock[]
  settings: ComposerSettings
  updatedAt: number
  sourceCompositionId?: string | null
  schemaVersion?: number
}

export interface CoverRecipe {
  photo: PhotoBlock
  crop: CropState
  /** Insertion boundary between complete layers, from 0 through blocks.length. */
  insertAt: number
  spacing: number
  background: string
}

/** Independent editable snapshot; deleting source assets never changes a saved composition. */
export interface SavedComposition extends ResourceMetadata {
  id: string
  name: string
  kind: 'collage' | 'cover'
  blocks: ComposerBlock[]
  settings: ComposerSettings
  cover?: CoverRecipe
  createdAt: number
  width: number
  height: number
  thumbnail: Blob
}

export interface CoverEdit {
  photoId: string
  candidates: Record<string, PhotoBlock>
  insertAt: number
  spacing: number
  background: string
}
export interface CoverDraft {
  activeId: string
  edits: Record<string, CoverEdit>
}

export interface GridState {
  source: SourceImage | null
  crop: CropState
  count: 4 | 6 | 9
  size: number
  format: 'image/jpeg' | 'image/png'
  sourceId: string
}

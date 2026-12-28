import { ImagePlus, LockKeyhole } from 'lucide-react'
import { useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { IMAGE_ACCEPT } from '../lib/imageImport'

interface UploadDropzoneProps {
  onFiles: (files: File[]) => void | Promise<void>
  busy?: boolean
  multiple?: boolean
  compact?: boolean
  label?: string
}

export function UploadDropzone({
  onFiles,
  busy = false,
  multiple = false,
  compact = false,
  label,
}: UploadDropzoneProps) {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [pending, setReading] = useState(false)
  const reading = pending || busy

  const commitFiles = async (list: FileList | null) => {
    if (!list?.length || reading) return
    setReading(true)
    try {
      await onFiles(Array.from(list))
    } finally {
      if (inputRef.current) inputRef.current.value = ''
      setReading(false)
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        hidden
        type="file"
        accept={IMAGE_ACCEPT}
        disabled={reading}
        multiple={multiple}
        onChange={(event) => void commitFiles(event.currentTarget.files)}
      />
      <button type="button" disabled={reading} onClick={() => inputRef.current?.click()}
        className={`dropzone ${compact ? 'dropzone--compact' : ''} ${dragging ? 'is-dragging' : ''}`}
        aria-busy={reading}
        onDragEnter={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void commitFiles(event.dataTransfer.files)
        }}
      >
        <ImagePlus aria-hidden="true" size={compact ? 20 : 28} strokeWidth={1.8} />
        <span className="dropzone__button">{reading ? t('upload.reading') : label ?? t('upload.default')}</span>
        {!compact && <span className="dropzone__formats">{t('upload.formats')}</span>}
        {!compact && <span className="privacy-line"><LockKeyhole aria-hidden="true" size={14} /> {t('upload.private')}</span>}
      </button>
    </>
  )
}

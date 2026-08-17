export type ResourceFileType = 'PDF' | 'DOCX' | 'PPTX' | 'MP4' | 'ZIP'

export type LearningResource = {
  id: number
  title: string
  description: string
  subject: string
  subjectCode: string
  category: string
  uploader: string
  uploadedAt: string
  fileType: ResourceFileType
  fileSize: string
  downloads: number
  featured?: boolean
}


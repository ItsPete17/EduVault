type LegacyMockResource = {
  id: number
  title: string
  description: string
  subject: string
  subjectCode: string
  category: string
  uploader: string
  uploadedAt: string
  fileType: 'PDF' | 'DOCX' | 'PPTX' | 'MP4' | 'ZIP'
  fileSize: string
  downloads: number
  featured?: boolean
}

// Phase 1 design-reference data. Production pages no longer import this module.
export const mockResources: LegacyMockResource[] = [
  {
    id: 1,
    title: 'ERD and Database Normalization',
    description: 'A practical guide to entity relationships, functional dependencies, and normalization through 3NF.',
    subject: 'Database Systems',
    subjectCode: 'CSE310',
    category: 'Lecture Notes',
    uploader: 'Dr. Maya Chen',
    uploadedAt: 'Aug 14, 2026',
    fileType: 'PDF',
    fileSize: '4.2 MB',
    downloads: 328,
    featured: true,
  },
  {
    id: 2,
    title: 'Requirements Analysis Workshop',
    description: 'Workshop slides covering user stories, use cases, traceability, and requirements validation.',
    subject: 'Software Engineering',
    subjectCode: 'CSE322',
    category: 'Slides',
    uploader: 'Prof. Daniel Brooks',
    uploadedAt: 'Aug 12, 2026',
    fileType: 'PPTX',
    fileSize: '8.7 MB',
    downloads: 241,
  },
  {
    id: 3,
    title: 'REST API Fundamentals',
    description: 'HTTP methods, status codes, resource design, validation, and API documentation fundamentals.',
    subject: 'Web Development',
    subjectCode: 'CSE340',
    category: 'References',
    uploader: 'Dr. Aisha Rahman',
    uploadedAt: 'Aug 10, 2026',
    fileType: 'PDF',
    fileSize: '3.8 MB',
    downloads: 412,
    featured: true,
  },
  {
    id: 4,
    title: 'Introduction to Machine Learning',
    description: 'An approachable overview of supervised learning, model evaluation, and common algorithms.',
    subject: 'Artificial Intelligence',
    subjectCode: 'CSE411',
    category: 'Lecture Notes',
    uploader: 'Dr. Samuel Okafor',
    uploadedAt: 'Aug 8, 2026',
    fileType: 'PDF',
    fileSize: '6.1 MB',
    downloads: 519,
  },
  {
    id: 5,
    title: 'TCP/IP Packet Analysis Lab',
    description: 'Lab instructions and sample captures for analyzing network traffic with Wireshark.',
    subject: 'Computer Networks',
    subjectCode: 'CSE352',
    category: 'Lab Materials',
    uploader: 'Prof. Elena Rossi',
    uploadedAt: 'Aug 6, 2026',
    fileType: 'ZIP',
    fileSize: '12.4 MB',
    downloads: 187,
  },
  {
    id: 6,
    title: 'SQL Query Practice Set',
    description: 'Progressive SQL exercises covering joins, subqueries, aggregation, and window functions.',
    subject: 'Database Systems',
    subjectCode: 'CSE310',
    category: 'Assignments',
    uploader: 'Dr. Maya Chen',
    uploadedAt: 'Aug 4, 2026',
    fileType: 'DOCX',
    fileSize: '1.6 MB',
    downloads: 295,
  },
  {
    id: 7,
    title: 'React Component Architecture',
    description: 'A recorded lecture on component boundaries, composition, state, and maintainable frontend design.',
    subject: 'Web Development',
    subjectCode: 'CSE340',
    category: 'Lecture Notes',
    uploader: 'Dr. Aisha Rahman',
    uploadedAt: 'Jul 30, 2026',
    fileType: 'MP4',
    fileSize: '184 MB',
    downloads: 364,
  },
  {
    id: 8,
    title: 'Software Testing Reference Sheet',
    description: 'Concise reference for test levels, equivalence partitioning, boundary analysis, and coverage.',
    subject: 'Software Engineering',
    subjectCode: 'CSE322',
    category: 'References',
    uploader: 'Prof. Daniel Brooks',
    uploadedAt: 'Jul 27, 2026',
    fileType: 'PDF',
    fileSize: '2.3 MB',
    downloads: 438,
  },
]

export const categories = ['Lecture Notes', 'Slides', 'Assignments', 'References', 'Lab Materials']
export const subjects = ['Database Systems', 'Software Engineering', 'Web Development', 'Artificial Intelligence', 'Computer Networks']

export type ContentType =
  | 'prompt'
  | 'photo'
  | 'video'
  | 'article'
  | 'apk'
  | 'pdf'
  | 'document'
  | 'tool'
  | 'resource'
  | 'tutorial'
  | 'wallpaper'
  | 'template';

export type NavSection =
  | 'home'
  | 'prompts'
  | 'photos'
  | 'videos'
  | 'articles'
  | 'apks'
  | 'pdfs'
  | 'documents'
  | 'tools'
  | 'resources'
  | 'tutorials'
  | 'wallpapers'
  | 'templates'
  | 'downloads'
  | 'contact'
  | 'admin'
  | 'profile';

export interface ContentItem {
  id: string;
  title: string;
  slug: string;
  type: ContentType;
  category: string;
  tags: string[];
  description: string;
  promptText?: string;
  articleBody?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  downloadUrl?: string;
  externalUrl?: string;
  fileSize?: string;
  mimeType?: string;
  version?: string;
  androidCompat?: string;
  whatsNew?: string;
  status: 'published' | 'draft';
  featured: boolean;
  trending: boolean;
  viewsCount: number;
  downloadsCount: number;
  authorId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  contentType: string;
  description?: string;
  createdAt: string;
}

export interface TagItem {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  email: string;
  role: 'user' | 'super_admin';
  blocked: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface UploadRecord {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageUrl: string;
  uploaderId: string;
  createdAt: string;
}

export interface MetricEventRecord {
  id: string;
  contentId: string;
  contentTitle: string;
  contentType: string;
  userId: string;
  createdAt: string;
}

export interface BookmarkItem {
  id: string;
  userId: string;
  contentId: string;
  contentTitle: string;
  contentType: string;
  createdAt: string;
}

export interface CommentItem {
  id: string;
  contentId: string;
  userId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface WebsiteSettings {
  siteName: string;
  tagline: string;
  description: string;
  logoText?: string;
  contactEmail: string;
  primaryColor?: string;
  defaultTheme: 'dark' | 'light';
  maxUploadSizeMb: number;
  enablePublicComments: boolean;
  enableUserBookmarks: boolean;
  enableNewsletter: boolean;
  footerCopyright: string;
  updatedAt?: string;
}

export interface ContactMessage {
  id: string;
  senderId: string;
  name: string;
  email: string;
  subject: string;
  category: 'general' | 'support' | 'copyright' | 'report';
  message: string;
  targetContentId?: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetId?: string;
  details: string;
  createdAt: string;
}

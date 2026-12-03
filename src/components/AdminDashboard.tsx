import React, { useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  CloudUpload,
  Edit3,
  Eye,
  FileText,
  FolderPlus,
  Globe,
  Layers,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { getDownloadURL, ref, uploadBytesResumable, UploadTask } from 'firebase/storage';
import { auth, isAuthorizedAdminEmail, storage } from '../firebase';
import {
  ActivityLog,
  CategoryItem,
  ContactMessage,
  ContentItem,
  ContentType,
  MetricEventRecord,
  TagItem,
  UploadRecord,
  UserProfile,
  WebsiteSettings,
} from '../types';
import { ConfirmDestructiveModal } from './MediaModals';

interface AdminDashboardProps {
  currentUser: UserProfile | null;
  isSuperAdmin: boolean;
  serverVerified: boolean | null;
  contentItems: ContentItem[];
  categories: CategoryItem[];
  tags: TagItem[];
  users: UserProfile[];
  uploads: UploadRecord[];
  downloads: MetricEventRecord[];
  views: MetricEventRecord[];
  contactMessages: ContactMessage[];
  activityLogs: ActivityLog[];
  settings: WebsiteSettings;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onExitAdmin: () => void;
  onSaveContent: (itemData: Partial<ContentItem>, editingId?: string) => Promise<void>;
  onDeleteContent: (id: string, title: string) => Promise<void>;
  onBulkStatusChange: (ids: string[], status: 'published' | 'draft') => Promise<void>;
  onBulkDelete: (ids: string[]) => Promise<void>;
  onAddCategory: (name: string, contentType: string, description: string) => Promise<void>;
  onDeleteCategory: (id: string, name: string) => Promise<void>;
  onAddTag: (name: string) => Promise<void>;
  onDeleteTag: (id: string, name: string) => Promise<void>;
  onSaveSettings: (newSettings: WebsiteSettings) => Promise<void>;
  onToggleUserBlock: (user: UserProfile) => Promise<void>;
  onResolveMessage: (msg: ContactMessage) => Promise<void>;
  onRecordUpload: (record: Omit<UploadRecord, 'id' | 'createdAt'>) => Promise<void>;
  onSyncSeedToFirestore: () => Promise<void>;
}

interface UploadQueueItem {
  id: string;
  file: File;
  progress: number;
  status: 'validating' | 'uploading' | 'completed' | 'error' | 'cancelled';
  url?: string;
  error?: string;
  task?: UploadTask;
}

const CONTENT_TYPES: { value: ContentType; label: string }[] = [
  { value: 'prompt', label: 'AI Photo Prompt' },
  { value: 'photo', label: 'Photo Gallery' },
  { value: 'video', label: 'Video Gallery' },
  { value: 'article', label: 'Article / Blog' },
  { value: 'apk', label: 'APK Application' },
  { value: 'pdf', label: 'PDF Library' },
  { value: 'document', label: 'Document' },
  { value: 'tool', label: 'AI Tool' },
  { value: 'resource', label: 'Website Resource' },
  { value: 'tutorial', label: 'Tutorial' },
  { value: 'wallpaper', label: 'Wallpaper' },
  { value: 'template', label: 'Template' },
];

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  isSuperAdmin,
  serverVerified,
  contentItems,
  categories,
  tags,
  users,
  uploads,
  downloads,
  views,
  contactMessages,
  activityLogs,
  settings,
  onSignIn,
  onSignOut,
  onExitAdmin,
  onSaveContent,
  onDeleteContent,
  onBulkStatusChange,
  onBulkDelete,
  onAddCategory,
  onDeleteCategory,
  onAddTag,
  onDeleteTag,
  onSaveSettings,
  onToggleUserBlock,
  onResolveMessage,
  onRecordUpload,
  onSyncSeedToFirestore,
}) => {
  const [activeTab, setActiveTab] = useState<
    'overview' | 'content' | 'editor' | 'categories' | 'users' | 'messages' | 'analytics' | 'settings'
  >('overview');

  // Content filter & bulk selection
  const [adminSearch, setAdminSearch] = useState('');
  const [adminTypeFilter, setAdminTypeFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Content Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ContentType>('prompt');
  const [category, setCategory] = useState('AI Portrait');
  const [tagInput, setTagInput] = useState('ai, portrait, studio');
  const [description, setDescription] = useState('');
  const [promptText, setPromptText] = useState('');
  const [articleBody, setArticleBody] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [fileSize, setFileSize] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [version, setVersion] = useState('');
  const [androidCompat, setAndroidCompat] = useState('Android 10.0+');
  const [whatsNew, setWhatsNew] = useState('');
  const [status, setStatus] = useState<'published' | 'draft'>('published');
  const [featured, setFeatured] = useState(false);
  const [trending, setTrending] = useState(false);
  const [savingContent, setSavingContent] = useState(false);
  const [editorMessage, setEditorMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Resumable Upload Queue
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Category & Tag creation state
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<string>('prompt');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newTagName, setNewTagName] = useState('');

  // Website Settings form state
  const [settingsForm, setSettingsForm] = useState<WebsiteSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState(false);
  const [syncingSeed, setSyncingSeed] = useState(false);

  // Destructive confirmation dialog state
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    action: () => Promise<void>;
  }>({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    action: async () => {},
  });

  // 1. Unauthenticated / Unauthorized Gate
  if (!currentUser || !isSuperAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#060913] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-6">
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-xl bg-blue-600/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Lock className="w-5 h-5" />
            </div>
            <button
              type="button"
              onClick={onExitAdmin}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              Return to Public Site
            </button>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Super Admin Authorization Required
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              This route (/admin) is restricted exclusively to the verified platform owner. Public visitors cannot
              register as administrators.
            </p>
          </div>

          {currentUser && !isSuperAdmin ? (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 space-y-2 text-xs text-red-600 dark:text-red-400">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Restricted Area — Access Denied</span>
              </div>
              <p>
                This account does not have Super Admin privileges. Public users cannot access or modify platform
                administration settings.
              </p>
              <button
                type="button"
                onClick={onSignOut}
                className="mt-2 px-3 py-1.5 rounded-lg bg-red-600 text-white font-medium hover:bg-red-500 transition-colors"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              <Shield className="w-4 h-4" />
              <span>Sign In with Verified Owner Google Account</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Helper to read first 8 bytes of file as hex for server-side magic-header validation
  const readFileMagicHex = async (file: File): Promise<string> => {
    const slice = file.slice(0, 8);
    const buffer = await slice.arrayBuffer();
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const startFileUpload = async (file: File) => {
    const queueId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newItem: UploadQueueItem = {
      id: queueId,
      file,
      progress: 0,
      status: 'validating',
    };
    setUploadQueue((prev) => [newItem, ...prev]);

    try {
      const headerHex = await readFileMagicHex(file);
      const categoryGroup =
        type === 'apk'
          ? 'apk'
          : type === 'pdf'
          ? 'pdf'
          : type === 'video'
          ? 'video'
          : type === 'document'
          ? 'document'
          : 'image';

      let sanitizedFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      let validatedByServer = false;

      try {
        const valRes = await fetch('/api/uploads/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            categoryType: categoryGroup,
            headerHex,
            maxUploadSizeMb: settings.maxUploadSizeMb,
          }),
        });
        const contentType = valRes.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const valData = await valRes.json();
          validatedByServer = true;
          if (!valRes.ok || !valData.valid) {
            setUploadQueue((prev) =>
              prev.map((u) =>
                u.id === queueId ? { ...u, status: 'error', error: valData.error || 'File validation failed' } : u
              )
            );
            return;
          }
          if (valData.sanitizedFileName) {
            sanitizedFileName = valData.sanitizedFileName;
          }
        }
      } catch {
        // Static hosting fallback (e.g., Hostinger Shared Web Hosting without Node.js API)
      }

      if (!validatedByServer) {
        const maxBytes = (settings.maxUploadSizeMb || 512) * 1024 * 1024;
        const lowerName = file.name.toLowerCase();
        const forbidden = ['.exe', '.bat', '.cmd', '.sh', '.msi', '.scr', '.vbs', '.js', '.php'];
        if (file.size > maxBytes) {
          setUploadQueue((prev) =>
            prev.map((u) =>
              u.id === queueId
                ? { ...u, status: 'error', error: `File exceeds limit of ${settings.maxUploadSizeMb} MB.` }
                : u
            )
          );
          return;
        }
        if (forbidden.some((ext) => lowerName.endsWith(ext))) {
          setUploadQueue((prev) =>
            prev.map((u) =>
              u.id === queueId ? { ...u, status: 'error', error: 'Executable scripts/binaries are forbidden.' } : u
            )
          );
          return;
        }
        if (categoryGroup === 'pdf' && !headerHex.toLowerCase().startsWith('25504446')) {
          setUploadQueue((prev) =>
            prev.map((u) =>
              u.id === queueId ? { ...u, status: 'error', error: 'Invalid PDF signature (%PDF required).' } : u
            )
          );
          return;
        }
        if (categoryGroup === 'apk' && !headerHex.toLowerCase().startsWith('504b0304')) {
          setUploadQueue((prev) =>
            prev.map((u) =>
              u.id === queueId ? { ...u, status: 'error', error: 'Invalid Android APK archive signature.' } : u
            )
          );
          return;
        }
      }

      const storagePath = `uploads/${type}/${Date.now()}_${sanitizedFileName}`;
      const storageRef = ref(storage, storagePath);
      const uploadTask = uploadBytesResumable(storageRef, file, {
        contentType: file.type || 'application/octet-stream',
      });

      setUploadQueue((prev) =>
        prev.map((u) => (u.id === queueId ? { ...u, status: 'uploading', task: uploadTask } : u))
      );

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          setUploadQueue((prev) => prev.map((u) => (u.id === queueId ? { ...u, progress: pct } : u)));
        },
        (err) => {
          // If Firebase Storage rules or bucket are not yet configured, provide clear diagnostic message
          setUploadQueue((prev) =>
            prev.map((u) =>
              u.id === queueId
                ? {
                    ...u,
                    status: 'error',
                    error: `Cloud Storage upload failed (${err.code || err.message}). Ensure Firebase Storage is enabled in Firebase Console or paste a direct file URL below.`,
                  }
                : u
            )
          );
        },
        async () => {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          setUploadQueue((prev) =>
            prev.map((u) => (u.id === queueId ? { ...u, progress: 100, status: 'completed', url: downloadURL } : u))
          );
          setMediaUrl((prev) => prev || downloadURL);
          setThumbnailUrl((prev) => prev || downloadURL);
          setDownloadUrl(downloadURL);
          setFileSize(formatFileSize(file.size));
          setMimeType(file.type || 'application/octet-stream');

          await onRecordUpload({
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
            storageUrl: downloadURL,
            uploaderId: currentUser.uid,
          });
        }
      );
    } catch (error) {
      setUploadQueue((prev) =>
        prev.map((u) =>
          u.id === queueId
            ? { ...u, status: 'error', error: error instanceof Error ? error.message : 'Upload error' }
            : u
        )
      );
    }
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((file) => {
      startFileUpload(file);
    });
  };

  const resetEditorForm = () => {
    setEditingId(null);
    setTitle('');
    setType('prompt');
    setCategory(categories[0]?.name || 'AI Portrait');
    setTagInput('ai, portrait, studio');
    setDescription('');
    setPromptText('');
    setArticleBody('');
    setMediaUrl('');
    setThumbnailUrl('');
    setDownloadUrl('');
    setExternalUrl('');
    setFileSize('');
    setMimeType('');
    setVersion('');
    setAndroidCompat('Android 10.0+');
    setWhatsNew('');
    setStatus('published');
    setFeatured(false);
    setTrending(false);
    setEditorMessage(null);
  };

  const loadItemIntoEditor = (item: ContentItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setType(item.type);
    setCategory(item.category);
    setTagInput(item.tags.join(', '));
    setDescription(item.description);
    setPromptText(item.promptText || '');
    setArticleBody(item.articleBody || '');
    setMediaUrl(item.mediaUrl || '');
    setThumbnailUrl(item.thumbnailUrl || '');
    setDownloadUrl(item.downloadUrl || '');
    setExternalUrl(item.externalUrl || '');
    setFileSize(item.fileSize || '');
    setMimeType(item.mimeType || '');
    setVersion(item.version || '');
    setAndroidCompat(item.androidCompat || 'Android 10.0+');
    setWhatsNew(item.whatsNew || '');
    setStatus(item.status);
    setFeatured(item.featured);
    setTrending(item.trending);
    setEditorMessage(null);
    setActiveTab('editor');
  };

  const handleEditorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSavingContent(true);
    setEditorMessage(null);
    try {
      const parsedTags = tagInput
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 10);

      await onSaveContent(
        {
          title: title.trim().slice(0, 200),
          type,
          category: category.trim().slice(0, 80) || 'General',
          tags: parsedTags,
          description: description.trim().slice(0, 2000),
          promptText: promptText.trim().slice(0, 5000) || undefined,
          articleBody: articleBody.trim().slice(0, 50000) || undefined,
          mediaUrl: mediaUrl.trim().slice(0, 2000) || undefined,
          thumbnailUrl: (thumbnailUrl.trim() || mediaUrl.trim()).slice(0, 2000) || undefined,
          downloadUrl: (downloadUrl.trim() || mediaUrl.trim()).slice(0, 2000) || undefined,
          externalUrl: externalUrl.trim().slice(0, 2000) || undefined,
          fileSize: fileSize.trim().slice(0, 50) || undefined,
          mimeType: mimeType.trim().slice(0, 100) || undefined,
          version: version.trim().slice(0, 40) || undefined,
          androidCompat: androidCompat.trim().slice(0, 80) || undefined,
          whatsNew: whatsNew.trim().slice(0, 1500) || undefined,
          status,
          featured,
          trending,
        },
        editingId || undefined
      );

      setEditorMessage({
        type: 'success',
        text: editingId ? 'Resource updated in Cloud Firestore.' : 'New resource published to Cloud Firestore.',
      });
      if (!editingId) {
        resetEditorForm();
      }
    } catch (err) {
      setEditorMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save content.',
      });
    } finally {
      setSavingContent(false);
    }
  };

  // Filtered content for Content Management table
  const filteredContent = contentItems.filter((item) => {
    const matchesType = adminTypeFilter === 'all' || item.type === adminTypeFilter;
    const q = adminSearch.toLowerCase();
    const matchesSearch =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.tags.some((t) => t.toLowerCase().includes(q));
    return matchesType && matchesSearch;
  });

  // Aggregate statistics
  const totalPhotosAndPrompts = contentItems.filter((i) => i.type === 'prompt' || i.type === 'photo').length;
  const totalVideos = contentItems.filter((i) => i.type === 'video').length;
  const totalArticles = contentItems.filter((i) => i.type === 'article' || i.type === 'tutorial').length;
  const totalApks = contentItems.filter((i) => i.type === 'apk').length;
  const totalPdfs = contentItems.filter((i) => i.type === 'pdf' || i.type === 'document').length;
  const totalViewsSum = contentItems.reduce((acc, item) => acc + (item.viewsCount || 0), 0);
  const totalDownloadsSum = contentItems.reduce((acc, item) => acc + (item.downloadsCount || 0), 0);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-slate-100 flex">
      {/* Left Sidebar Navigation (260px Workspace Canvas per 3_saas_dashboard.md) */}
      <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1021] flex flex-col justify-between">
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-white">
              nurzamanahmedNM
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-1 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Super Admin Active</span>
            </div>
            <p className="text-slate-500 dark:text-slate-400 truncate">Protected Owner Session</p>
            {serverVerified && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400">Full Control & Rules Active</p>
            )}
          </div>

          <nav className="space-y-1">
            {[
              { id: 'overview', label: 'Dashboard Overview', icon: Layers },
              { id: 'content', label: 'Content Manager', icon: FileText },
              { id: 'editor', label: editingId ? 'Edit Resource' : 'Upload & Publish', icon: CloudUpload },
              { id: 'categories', label: 'Categories & Tags', icon: FolderPlus },
              { id: 'analytics', label: 'Real Analytics', icon: BarChart3 },
              { id: 'users', label: 'User Management', icon: Users },
              { id: 'messages', label: 'Messages & Copyright', icon: Mail },
              { id: 'settings', label: 'Website Settings', icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id as typeof activeTab)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-5 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>View Public Website</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full px-3.5 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors flex items-center justify-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Breadcrumb Bar */}
        <header className="flex items-center justify-between gap-8 px-8 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1021]">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Admin Console</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-900 dark:text-white capitalize">{activeTab}</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={syncingSeed}
              onClick={async () => {
                setSyncingSeed(true);
                try {
                  await onSyncSeedToFirestore();
                } finally {
                  setSyncingSeed(false);
                }
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingSeed ? 'animate-spin' : ''}`} />
              <span>{syncingSeed ? 'Syncing Database...' : 'Sync Starter Catalog to Firestore'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetEditorForm();
                setActiveTab('editor');
              }}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Upload / Post</span>
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="p-8 space-y-8 overflow-y-auto flex-1">
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Total Content', value: contentItems.length },
                  { label: 'Photos & AI Prompts', value: totalPhotosAndPrompts },
                  { label: 'Videos', value: totalVideos },
                  { label: 'Articles & Tutorials', value: totalArticles },
                  { label: 'APK Applications', value: totalApks },
                  { label: 'PDFs & Documents', value: totalPdfs },
                  { label: 'Total Downloads', value: totalDownloadsSum },
                  { label: 'Total Views', value: totalViewsSum },
                  { label: 'Registered Users', value: users.length },
                  { label: 'Categories', value: categories.length },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="p-5 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-1"
                  >
                    <span className="text-xs text-slate-500 dark:text-slate-400 block">{metric.label}</span>
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {metric.value.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>

              {/* Recent Audit Activity & Quick Actions */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent Admin Activity Log</h2>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">{activityLogs.length} events</span>
                  </div>
                  {activityLogs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      No administrative mutations recorded yet in this session.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {activityLogs.slice(0, 6).map((log) => (
                        <div key={log.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                          <div className="space-y-0.5">
                            <span className="font-semibold text-slate-900 dark:text-white">{log.action}</span>
                            <p className="text-slate-500 dark:text-slate-400">{log.details}</p>
                          </div>
                          <span className="font-mono tabular-nums text-slate-400 shrink-0">
                            {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-4">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Recent Uploads & Cloud Storage Status
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    All metadata, categories, settings, and analytics are stored in Cloud Firestore. Large binary files
                    (4K video, APK binaries, high-res photos) use Firebase Cloud Storage resumable transfers.
                  </p>
                  {uploads.length === 0 ? (
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      No binary files uploaded via the upload queue yet. Click "New Upload / Post" to upload files.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {uploads.slice(0, 5).map((u) => (
                        <div key={u.id} className="py-2.5 flex items-center justify-between gap-4">
                          <span className="font-medium text-slate-900 dark:text-white truncate">{u.fileName}</span>
                          <span className="font-mono tabular-nums text-slate-500 shrink-0">
                            {formatFileSize(u.sizeBytes)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: CONTENT MANAGEMENT */}
          {activeTab === 'content' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-1 items-center gap-3">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={adminSearch}
                      onChange={(e) => setAdminSearch(e.target.value)}
                      placeholder="Filter content by title, category, or tag..."
                      className="w-full pl-10 pr-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1021] text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <select
                    value={adminTypeFilter}
                    onChange={(e) => setAdminTypeFilter(e.target.value)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1021] text-slate-900 dark:text-white"
                  >
                    <option value="all">All Content Types</option>
                    {CONTENT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Bulk Operations Bar */}
                {selectedIds.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {selectedIds.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await onBulkStatusChange(selectedIds, 'published');
                        setSelectedIds([]);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-500"
                    >
                      Publish Selected
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onBulkStatusChange(selectedIds, 'draft');
                        setSelectedIds([]);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 text-white hover:bg-amber-500"
                    >
                      Move to Draft
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          isOpen: true,
                          title: `Delete ${selectedIds.length} Selected Items?`,
                          description:
                            'This will permanently remove all selected items from Cloud Firestore. This action cannot be undone.',
                          confirmLabel: 'Delete All Selected',
                          action: async () => {
                            await onBulkDelete(selectedIds);
                            setSelectedIds([]);
                            setConfirmState((s) => ({ ...s, isOpen: false }));
                          },
                        })
                      }
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-500"
                    >
                      Delete Selected
                    </button>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1021] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 w-10">
                        <input
                          type="checkbox"
                          checked={selectedIds.length > 0 && selectedIds.length === filteredContent.length}
                          onChange={(e) =>
                            setSelectedIds(e.target.checked ? filteredContent.map((i) => i.id) : [])
                          }
                        />
                      </th>
                      <th className="py-3 px-4 font-semibold">Title</th>
                      <th className="py-3 px-4 font-semibold">Type & Category</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Views</th>
                      <th className="py-3 px-4 font-semibold text-right">Downloads</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredContent.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(item.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                              )
                            }
                          />
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-xs truncate">
                          {item.title}
                        </td>
                        <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                          <span className="uppercase">{item.type}</span> · <span>{item.category}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-medium ${
                              item.status === 'published'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {item.status === 'published' ? 'Published' : 'Draft'}
                          </span>
                          {item.featured && <span className="text-blue-500"> · Featured</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{item.viewsCount}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">{item.downloadsCount}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => loadItemIntoEditor(item)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Edit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmState({
                                  isOpen: true,
                                  title: 'Delete Content Item?',
                                  description: `Are you sure you want to permanently delete "${item.title}"?`,
                                  confirmLabel: 'Delete Item',
                                  action: async () => {
                                    await onDeleteContent(item.id, item.title);
                                    setConfirmState((s) => ({ ...s, isOpen: false }));
                                  },
                                })
                              }
                              className="p-1.5 rounded-lg text-slate-500 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: UPLOAD & CONTENT PUBLISHER */}
          {activeTab === 'editor' && (
            <div className="max-w-4xl space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {editingId ? 'Edit Digital Resource' : 'Publish New Digital Resource'}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetEditorForm}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Switch to New Blank Post
                  </button>
                )}
              </div>

              {/* Drag and Drop File Upload Manager */}
              <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-dashed border-slate-300 dark:border-slate-700 space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <Upload className="w-4 h-4 text-blue-500" />
                      <span>Resumable Cloud File Upload Manager</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Supports images, 4K videos, Android APKs, PDFs, and documents up to {settings.maxUploadSizeMb} MB
                      with server-side MIME & header validation.
                    </p>
                  </div>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      onChange={(e) => handleFilesSelected(e.target.files)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Select Files to Upload
                    </button>
                  </div>
                </div>

                {/* Upload Queue Progress List */}
                {uploadQueue.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    {uploadQueue.map((u) => (
                      <div
                        key={u.id}
                        className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <span className="font-medium text-slate-900 dark:text-white truncate">
                            {u.file.name} ({formatFileSize(u.file.size)})
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono tabular-nums text-slate-500">{u.progress}%</span>
                            {u.status === 'uploading' && u.task && (
                              <button
                                type="button"
                                onClick={() => {
                                  u.task?.cancel();
                                  setUploadQueue((prev) =>
                                    prev.map((item) =>
                                      item.id === u.id ? { ...item, status: 'cancelled' } : item
                                    )
                                  );
                                }}
                                className="text-red-500 hover:underline"
                              >
                                Cancel
                              </button>
                            )}
                            {u.status === 'error' && (
                              <button
                                type="button"
                                onClick={() => startFileUpload(u.file)}
                                className="text-blue-500 hover:underline"
                              >
                                Retry
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              u.status === 'error'
                                ? 'bg-red-500'
                                : u.status === 'completed'
                                ? 'bg-emerald-500'
                                : 'bg-blue-600'
                            }`}
                            style={{ width: `${u.progress}%` }}
                          />
                        </div>
                        {u.error && <p className="text-red-500 text-[11px]">{u.error}</p>}
                        {u.url && (
                          <p className="text-emerald-600 dark:text-emerald-400 text-[11px] truncate">
                            Uploaded URL linked automatically: {u.url}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Metadata & Content Form */}
              <form
                onSubmit={handleEditorSubmit}
                className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-5"
              >
                {editorMessage && (
                  <div
                    className={`p-3.5 rounded-lg text-xs font-medium ${
                      editorMessage.type === 'success'
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                        : 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20'
                    }`}
                  >
                    {editorMessage.text}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2 space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Title *</label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Sculptural Metallic Couture Studio Portrait"
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Content Type *</label>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value as ContentType)}
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    >
                      {CONTENT_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Category *</label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      list="category-options"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <datalist id="category-options">
                      {categories.map((c) => (
                        <option key={c.id} value={c.name} />
                      ))}
                    </datalist>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Tags (comma-separated, max 10)
                    </label>
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      placeholder="portrait, studio, 8k, leica"
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Publication Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as 'published' | 'draft')}
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    >
                      <option value="published">Published (Live)</option>
                      <option value="draft">Draft (Private)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Summary Description *</label>
                  <textarea
                    required
                    rows={2}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Concise summary of this digital resource..."
                    className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                {(type === 'prompt' || type === 'photo') && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      Complete AI Generation Prompt (Displayed below image with Copy button)
                    </label>
                    <textarea
                      rows={3}
                      maxLength={5000}
                      value={promptText}
                      onChange={(e) => setPromptText(e.target.value)}
                      placeholder="Enter the exact AI generation prompt parameters, camera tokens, lighting, and aspect ratio..."
                      className="w-full px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                )}

                {(type === 'article' || type === 'tutorial' || type === 'document') && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Article / Tutorial Body (Supports ## Headings and paragraphs)
                    </label>
                    <textarea
                      rows={8}
                      maxLength={50000}
                      value={articleBody}
                      onChange={(e) => setArticleBody(e.target.value)}
                      placeholder="Write full article or tutorial content..."
                      className="w-full px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                )}

                {type === 'apk' && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">APK Version</label>
                      <input
                        type="text"
                        value={version}
                        onChange={(e) => setVersion(e.target.value)}
                        placeholder="e.g. 2.4.0-stable"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Android Compatibility
                      </label>
                      <input
                        type="text"
                        value={androidCompat}
                        onChange={(e) => setAndroidCompat(e.target.value)}
                        placeholder="Android 10.0+"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">What's New</label>
                      <input
                        type="text"
                        value={whatsNew}
                        onChange={(e) => setWhatsNew(e.target.value)}
                        placeholder="Release notes..."
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Media / Image / Video URL
                    </label>
                    <input
                      type="text"
                      value={mediaUrl}
                      onChange={(e) => setMediaUrl(e.target.value)}
                      placeholder="/src/assets/images/... or https://..."
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Direct Download URL
                    </label>
                    <input
                      type="text"
                      value={downloadUrl}
                      onChange={(e) => setDownloadUrl(e.target.value)}
                      placeholder="https://... or /src/assets/..."
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      External Website / Mirror Link
                    </label>
                    <input
                      type="text"
                      value={externalUrl}
                      onChange={(e) => setExternalUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">File Size Label</label>
                    <input
                      type="text"
                      value={fileSize}
                      onChange={(e) => setFileSize(e.target.value)}
                      placeholder="e.g. 14.8 MB"
                      className="w-full px-3.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-6 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={featured}
                        onChange={(e) => setFeatured(e.target.checked)}
                      />
                      <span>Feature on Homepage</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={trending}
                        onChange={(e) => setTrending(e.target.checked)}
                      />
                      <span>Mark as Trending</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={savingContent}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
                  >
                    {savingContent ? 'Saving to Cloud Firestore...' : editingId ? 'Update Resource' : 'Publish Resource'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 4: CATEGORIES & TAGS */}
          {activeTab === 'categories' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-5">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Unlimited Custom Categories ({categories.length})
                </h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCatName.trim()) return;
                    await onAddCategory(newCatName.trim(), newCatType, newCatDesc.trim());
                    setNewCatName('');
                    setNewCatDesc('');
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                >
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="New Category Name..."
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  />
                  <select
                    value={newCatType}
                    onChange={(e) => setNewCatType(e.target.value)}
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  >
                    {CONTENT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg"
                  >
                    Add Category
                  </button>
                </form>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
                  {categories.map((c) => (
                    <div key={c.id} className="py-2.5 flex items-center justify-between gap-4">
                      <div>
                        <span className="font-medium text-slate-900 dark:text-white">{c.name}</span>
                        <span className="text-slate-500"> · {c.contentType}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmState({
                            isOpen: true,
                            title: 'Delete Category?',
                            description: `Remove category "${c.name}"?`,
                            confirmLabel: 'Delete Category',
                            action: async () => {
                              await onDeleteCategory(c.id, c.name);
                              setConfirmState((s) => ({ ...s, isOpen: false }));
                            },
                          })
                        }
                        className="text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-5">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Global Tag Registry ({tags.length})</h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newTagName.trim()) return;
                    await onAddTag(newTagName.trim());
                    setNewTagName('');
                  }}
                  className="flex gap-3"
                >
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder="New tag slug (e.g. hasselblad-h6d)"
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg"
                  >
                    Create Tag
                  </button>
                </form>

                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-96 overflow-y-auto text-xs">
                  {tags.map((t) => (
                    <div key={t.id} className="py-2.5 flex items-center justify-between">
                      <span className="font-mono text-slate-800 dark:text-slate-200">#{t.name}</span>
                      <button
                        type="button"
                        onClick={() => onDeleteTag(t.id, t.name)}
                        className="text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: REAL DATABASE ANALYTICS */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-2">
                  <span className="text-xs text-slate-500">Recorded View Events (Database)</span>
                  <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {totalViewsSum.toLocaleString()}
                  </div>
                  <p className="text-xs text-slate-400">
                    {views.length} individual session view logs stored in /views
                  </p>
                </div>
                <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-2">
                  <span className="text-xs text-slate-500">Recorded Download Events (Database)</span>
                  <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {totalDownloadsSum.toLocaleString()}
                  </div>
                  <p className="text-xs text-slate-400">
                    {downloads.length} individual download logs stored in /downloads
                  </p>
                </div>
                <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-2">
                  <span className="text-xs text-slate-500">Registered Platform Users</span>
                  <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {users.length.toLocaleString()}
                  </div>
                  <p className="text-xs text-slate-400">Authenticated accounts in /users</p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Most Downloaded Resources</h3>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {[...contentItems]
                      .sort((a, b) => b.downloadsCount - a.downloadsCount)
                      .slice(0, 6)
                      .map((item) => (
                        <div key={item.id} className="py-2.5 flex items-center justify-between gap-4">
                          <span className="truncate font-medium text-slate-900 dark:text-white">{item.title}</span>
                          <span className="font-mono tabular-nums text-blue-500 shrink-0">
                            {item.downloadsCount} downloads
                          </span>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Recent Live Download Events</h3>
                  {downloads.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">No individual download events logged yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {downloads.slice(0, 6).map((d) => (
                        <div key={d.id} className="py-2.5 flex items-center justify-between gap-4">
                          <span className="truncate text-slate-800 dark:text-slate-200">{d.contentTitle}</span>
                          <span className="font-mono tabular-nums text-slate-500 shrink-0">
                            {new Date(d.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: USER MANAGEMENT */}
          {activeTab === 'users' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1021] overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-3 px-4 font-semibold">User</th>
                    <th className="py-3 px-4 font-semibold">Email</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Account Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {users.map((u) => {
                    const isOwnerAccount = isAuthorizedAdminEmail(u.email);
                    return (
                      <tr key={u.uid}>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">{u.displayName}</td>
                        <td className="py-3 px-4 font-mono text-slate-500">
                          {isOwnerAccount ? 'Protected Owner Account' : u.email}
                        </td>
                        <td className="py-3 px-4 uppercase font-mono">{u.role}</td>
                        <td className="py-3 px-4">
                          <span className={u.blocked ? 'text-red-500 font-semibold' : 'text-emerald-500 font-medium'}>
                            {u.blocked ? 'Blocked' : 'Active'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {!isOwnerAccount && (
                            <button
                              type="button"
                              onClick={() => onToggleUserBlock(u)}
                              className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {u.blocked ? 'Unblock User' : 'Block User'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 7: CONTACT MESSAGES & COPYRIGHT REPORTS */}
          {activeTab === 'messages' && (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Contact Inquiries & Copyright Removal Requests ({contactMessages.length})
              </h2>
              {contactMessages.length === 0 ? (
                <div className="p-8 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 text-center">
                  No contact messages or copyright notices submitted yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {contactMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="p-5 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex items-center gap-2 text-slate-500">
                          <span className="uppercase font-semibold text-blue-500">{msg.category}</span>
                          <span>·</span>
                          <span>{msg.name}</span>
                          <span>·</span>
                          <span className="font-mono">{msg.email}</span>
                          <span>·</span>
                          <span className={msg.status === 'resolved' ? 'text-emerald-500' : 'text-amber-500'}>
                            {msg.status.toUpperCase()}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{msg.subject}</h3>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{msg.message}</p>
                      </div>
                      {msg.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => onResolveMessage(msg)}
                          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium shrink-0"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 8: WEBSITE SETTINGS */}
          {activeTab === 'settings' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingSettings(true);
                setSettingsSavedMsg(false);
                try {
                  await onSaveSettings(settingsForm);
                  setSettingsSavedMsg(true);
                } finally {
                  setSavingSettings(false);
                }
              }}
              className="max-w-3xl p-6 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-5 text-xs"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Global Website Configuration & Feature Controls
                </h2>
                {settingsSavedMsg && (
                  <span className="text-emerald-500 font-medium flex items-center gap-1">
                    <Check className="w-4 h-4" /> Settings Persisted to Firestore
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Website Brand Name</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.siteName}
                    onChange={(e) => setSettingsForm({ ...settingsForm, siteName: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Contact Email</label>
                  <input
                    type="email"
                    required
                    value={settingsForm.contactEmail}
                    onChange={(e) => setSettingsForm({ ...settingsForm, contactEmail: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Default Theme</label>
                  <select
                    value={settingsForm.defaultTheme}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, defaultTheme: e.target.value as 'dark' | 'light' })
                    }
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="dark">Dark Navy & Cobalt</option>
                    <option value="light">Crisp Light</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Max File Upload Limit (MB)</label>
                  <input
                    type="number"
                    min={1}
                    max={2048}
                    value={settingsForm.maxUploadSizeMb}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, maxUploadSizeMb: Number(e.target.value) || 512 })
                    }
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-700 dark:text-slate-300">SEO Meta Description</label>
                <textarea
                  rows={2}
                  value={settingsForm.description}
                  onChange={(e) => setSettingsForm({ ...settingsForm, description: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-700 dark:text-slate-300">Footer Copyright Notice</label>
                <input
                  type="text"
                  value={settingsForm.footerCopyright}
                  onChange={(e) => setSettingsForm({ ...settingsForm, footerCopyright: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                />
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.enablePublicComments}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, enablePublicComments: e.target.checked })
                    }
                  />
                  <span>Enable Public User Comments</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.enableUserBookmarks}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, enableUserBookmarks: e.target.checked })
                    }
                  />
                  <span>Enable User Bookmarks</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsForm.enableNewsletter}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, enableNewsletter: e.target.checked })
                    }
                  />
                  <span>Enable Newsletter Section</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-lg"
                >
                  {savingSettings ? 'Saving...' : 'Save Website Settings'}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>

      {/* Confirmation Dialog for Destructive Actions */}
      <ConfirmDestructiveModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        onCancel={() => setConfirmState((s) => ({ ...s, isOpen: false }))}
        onConfirm={confirmState.action}
      />
    </div>
  );
};

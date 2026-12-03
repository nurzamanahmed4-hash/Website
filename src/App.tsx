/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  Flag,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  Mail,
  Maximize2,
  Moon,
  Play,
  Search,
  Share2,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isAuthorizedAdminEmail,
  OperationType,
} from './firebase';
import {
  ActivityLog,
  BookmarkItem,
  CategoryItem,
  CommentItem,
  ContactMessage,
  ContentItem,
  ContentType,
  MetricEventRecord,
  NavSection,
  TagItem,
  UploadRecord,
  UserProfile,
  WebsiteSettings,
} from './types';
import {
  DEFAULT_WEBSITE_SETTINGS,
  HERO_IMAGE_PATH,
  INITIAL_CATEGORIES,
  INITIAL_CONTENT_ITEMS,
} from './data/seedData';
import { ApkSecurityWarningModal, ContentDetailModal } from './components/MediaModals';
import { AdminDashboard } from './components/AdminDashboard';

const ALL_NAV_SECTIONS: { id: NavSection; label: string; typeFilter?: ContentType }[] = [
  { id: 'home', label: 'Home' },
  { id: 'prompts', label: 'AI Photo Prompts', typeFilter: 'prompt' },
  { id: 'photos', label: 'Photo Gallery', typeFilter: 'photo' },
  { id: 'videos', label: 'Video Gallery', typeFilter: 'video' },
  { id: 'articles', label: 'Articles', typeFilter: 'article' },
  { id: 'apks', label: 'APK Applications', typeFilter: 'apk' },
  { id: 'pdfs', label: 'PDF Library', typeFilter: 'pdf' },
  { id: 'documents', label: 'Documents', typeFilter: 'document' },
  { id: 'tools', label: 'AI Tools', typeFilter: 'tool' },
  { id: 'resources', label: 'Website Resources', typeFilter: 'resource' },
  { id: 'tutorials', label: 'Tutorials', typeFilter: 'tutorial' },
  { id: 'wallpapers', label: 'Wallpapers', typeFilter: 'wallpaper' },
  { id: 'templates', label: 'Templates', typeFilter: 'template' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'contact', label: 'Contact Us' },
];

export default function App() {
  // Determine initial section from URL path (/admin) or query parameter (?section=...)
  const getInitialSection = (): NavSection => {
    if (window.location.pathname === '/admin') return 'admin';
    const params = new URLSearchParams(window.location.search);
    const sec = params.get('section') as NavSection | null;
    if (sec && ALL_NAV_SECTIONS.some((s) => s.id === sec)) return sec;
    return 'home';
  };

  const [activeSection, setActiveSection] = useState<NavSection>(getInitialSection);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  // Auth & Super Admin state
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [serverVerified, setServerVerified] = useState<boolean | null>(null);

  // Firestore Collections State (seeded initially with rich catalog & updated live from Firestore)
  const [firestoreContent, setFirestoreContent] = useState<ContentItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>(INITIAL_CATEGORIES);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [settings, setSettings] = useState<WebsiteSettings>(DEFAULT_WEBSITE_SETTINGS);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [uploads, setUploads] = useState<UploadRecord[]>([]);
  const [downloads, setDownloads] = useState<MetricEventRecord[]>([]);
  const [views, setViews] = useState<MetricEventRecord[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  // Global Search, Sorting & Filtering State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedContentType, setSelectedContentType] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'latest' | 'popular' | 'views' | 'downloads'>('latest');
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 9;

  // Interactive UI Modals & Toast Feedback
  const [selectedModalItem, setSelectedModalItem] = useState<ContentItem | null>(null);
  const [pendingApkItem, setPendingApkItem] = useState<ContentItem | null>(null);
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);

  // Contact / Copyright Report Form State
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactCategory, setContactCategory] = useState<'general' | 'support' | 'copyright' | 'report'>('general');
  const [contactMessageText, setContactMessageText] = useState('');
  const [contactTargetId, setContactTargetId] = useState('');
  const [contactStatusMsg, setContactStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sync theme with <html> class (.dark)
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Sync dynamic SEO title and meta description
  useEffect(() => {
    const navObj = ALL_NAV_SECTIONS.find((s) => s.id === activeSection);
    const pageSuffix = navObj && navObj.id !== 'home' ? ` – ${navObj.label}` : ` – ${settings.tagline}`;
    document.title = `${settings.siteName}${pageSuffix}`;
  }, [activeSection, settings]);

  // Navigate helper that keeps URL clean and SEO-friendly
  const navigateToSection = (section: NavSection) => {
    setActiveSection(section);
    setSelectedCategory('All');
    setCurrentPage(1);
    const navObj = ALL_NAV_SECTIONS.find((s) => s.id === section);
    if (navObj?.typeFilter) {
      setSelectedContentType(navObj.typeFilter);
    } else {
      setSelectedContentType('all');
    }
    const url = section === 'admin' ? '/admin' : section === 'home' ? '/' : `/?section=${section}`;
    window.history.pushState({}, '', url);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // 1. Firebase Auth Listener + Server-Side Super Admin Verification
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setIsSuperAdmin(false);
        setServerVerified(null);
        setAuthReady(true);
        return;
      }

      const ownerMatch = Boolean(fbUser.emailVerified) && isAuthorizedAdminEmail(fbUser.email);
      setIsSuperAdmin(ownerMatch);

      // Verify ID token on backend API
      try {
        const token = await fbUser.getIdToken();
        const res = await fetch('/api/admin/verify', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setServerVerified(Boolean(data.authorized));
        }
      } catch {
        setServerVerified(false);
      }

      // Sync or create UserProfile in Firestore /users/{uid}
      const userRef = doc(db, 'users', fbUser.uid);
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          setCurrentUser({
            uid: String(data.uid || fbUser.uid),
            displayName: String(data.displayName || fbUser.displayName || 'User'),
            photoURL: typeof data.photoURL === 'string' ? data.photoURL : fbUser.photoURL || undefined,
            email: String(data.email || fbUser.email || ''),
            role: data.role === 'super_admin' || ownerMatch ? 'super_admin' : 'user',
            blocked: Boolean(data.blocked),
            createdAt: new Date().toISOString(),
          });
        } else if (fbUser.emailVerified && fbUser.email) {
          const newProfile = {
            uid: fbUser.uid,
            displayName: (fbUser.displayName || fbUser.email.split('@')[0]).slice(0, 100),
            ...(fbUser.photoURL ? { photoURL: fbUser.photoURL.slice(0, 1000) } : {}),
            email: fbUser.email.slice(0, 254),
            role: ownerMatch ? 'super_admin' : 'user',
            blocked: false,
            createdAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          setCurrentUser({
            uid: fbUser.uid,
            displayName: newProfile.displayName,
            photoURL: fbUser.photoURL || undefined,
            email: newProfile.email,
            role: ownerMatch ? 'super_admin' : 'user',
            blocked: false,
            createdAt: new Date().toISOString(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `users/${fbUser.uid}`);
      }

      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  // 2. Public Firestore Listeners (Content, Categories, Tags, Comments, Website Settings)
  useEffect(() => {
    const contentQuery = isSuperAdmin
      ? query(collection(db, 'content'))
      : query(collection(db, 'content'), where('status', '==', 'published'));

    const unsubContent = onSnapshot(
      contentQuery,
      (snap) => {
        const list: ContentItem[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: data.title || '',
            slug: data.slug || d.id,
            type: data.type || 'prompt',
            category: data.category || 'General',
            tags: Array.isArray(data.tags) ? data.tags : [],
            description: data.description || '',
            promptText: data.promptText,
            articleBody: data.articleBody,
            mediaUrl: data.mediaUrl,
            thumbnailUrl: data.thumbnailUrl,
            downloadUrl: data.downloadUrl,
            externalUrl: data.externalUrl,
            fileSize: data.fileSize,
            mimeType: data.mimeType,
            version: data.version,
            androidCompat: data.androidCompat,
            whatsNew: data.whatsNew,
            status: data.status || 'published',
            featured: Boolean(data.featured),
            trending: Boolean(data.trending),
            viewsCount: Number(data.viewsCount || 0),
            downloadsCount: Number(data.downloadsCount || 0),
            authorId: data.authorId || '',
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : new Date().toISOString(),
          };
        });
        setFirestoreContent(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'content');
      }
    );

    const unsubCategories = onSnapshot(
      query(collection(db, 'categories'), where('status', '==', 'published')),
      (snap) => {
        if (!snap.empty) {
          const cats: CategoryItem[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: data.name,
              slug: data.slug,
              contentType: data.contentType,
              description: data.description,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          });
          // Merge with initial categories by slug
          const merged = [...INITIAL_CATEGORIES];
          cats.forEach((c) => {
            if (!merged.some((m) => m.slug === c.slug)) {
              merged.push(c);
            }
          });
          setCategories(merged);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'categories');
      }
    );

    const unsubTags = onSnapshot(
      query(collection(db, 'tags'), where('status', '==', 'published')),
      (snap) => {
        setTags(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: data.name,
              slug: data.slug,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'tags');
      }
    );

    const unsubComments = onSnapshot(
      query(collection(db, 'comments'), where('status', '==', 'published')),
      (snap) => {
        setComments(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              contentId: data.contentId,
              userId: data.userId,
              authorName: data.authorName,
              body: data.body,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'comments');
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'website_settings', 'global'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as WebsiteSettings;
          setSettings({
            ...DEFAULT_WEBSITE_SETTINGS,
            ...data,
          });
          if (data.defaultTheme) {
            setTheme(data.defaultTheme);
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'website_settings/global');
      }
    );

    return () => {
      unsubContent();
      unsubCategories();
      unsubTags();
      unsubComments();
      unsubSettings();
    };
  }, [isSuperAdmin]);

  // 3. Authenticated User & Super Admin Listeners
  useEffect(() => {
    if (!authReady || !currentUser) {
      setBookmarks([]);
      return;
    }

    const bmQuery = query(collection(db, 'bookmarks'), where('userId', '==', currentUser.uid));
    const unsubBm = onSnapshot(
      bmQuery,
      (snap) => {
        setBookmarks(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: data.userId,
              contentId: data.contentId,
              contentTitle: data.contentTitle,
              contentType: data.contentType,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          })
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'bookmarks');
      }
    );

    if (!isSuperAdmin) {
      return () => unsubBm();
    }

    // Super Admin exclusive listeners
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setUsers(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: d.id,
              displayName: data.displayName || 'User',
              photoURL: data.photoURL,
              email: data.email || '',
              role: data.role || 'user',
              blocked: Boolean(data.blocked),
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'users')
    );

    const unsubUploads = onSnapshot(
      collection(db, 'uploads'),
      (snap) => {
        setUploads(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              fileName: data.fileName,
              mimeType: data.mimeType,
              sizeBytes: Number(data.sizeBytes || 0),
              storageUrl: data.storageUrl,
              uploaderId: data.uploaderId,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'uploads')
    );

    const unsubDownloads = onSnapshot(
      collection(db, 'downloads'),
      (snap) => {
        setDownloads(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              contentId: data.contentId,
              contentTitle: data.contentTitle,
              contentType: data.contentType,
              userId: data.userId,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'downloads')
    );

    const unsubViews = onSnapshot(
      collection(db, 'views'),
      (snap) => {
        setViews(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              contentId: data.contentId,
              contentTitle: data.contentTitle,
              contentType: data.contentType,
              userId: data.userId,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'views')
    );

    const unsubMessages = onSnapshot(
      collection(db, 'contact_messages'),
      (snap) => {
        setContactMessages(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              senderId: data.senderId,
              name: data.name,
              email: data.email,
              subject: data.subject,
              category: data.category,
              message: data.message,
              targetContentId: data.targetContentId,
              status: data.status,
              createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
            };
          })
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'contact_messages')
    );

    const unsubLogs = onSnapshot(
      collection(db, 'activity_logs'),
      (snap) => {
        setActivityLogs(
          snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                actorId: data.actorId,
                actorEmail: data.actorEmail,
                action: data.action,
                targetId: data.targetId,
                details: data.details,
                createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
              };
            })
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'activity_logs')
    );

    return () => {
      unsubBm();
      unsubUsers();
      unsubUploads();
      unsubDownloads();
      unsubViews();
      unsubMessages();
      unsubLogs();
    };
  }, [authReady, currentUser, isSuperAdmin]);

  // Combine Firestore items with initial curated seed catalog so public platform is immediately populated
  const allContentItems = useMemo(() => {
    const map = new Map<string, ContentItem>();
    INITIAL_CONTENT_ITEMS.forEach((item) => map.set(item.id, item));
    firestoreContent.forEach((item) => map.set(item.id, item));
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [firestoreContent]);

  const publishedContent = useMemo(
    () => allContentItems.filter((item) => item.status === 'published'),
    [allContentItems]
  );

  // Filtered and sorted content for active public view
  const filteredPublicContent = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = publishedContent.filter((item) => {
      // Section or type filter
      const navObj = ALL_NAV_SECTIONS.find((s) => s.id === activeSection);
      const effectiveType = navObj?.typeFilter || (selectedContentType !== 'all' ? selectedContentType : null);
      if (effectiveType && item.type !== effectiveType) return false;

      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;

      if (q) {
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesDesc = item.description.toLowerCase().includes(q);
        const matchesPrompt = item.promptText?.toLowerCase().includes(q) || false;
        const matchesBody = item.articleBody?.toLowerCase().includes(q) || false;
        const matchesCategory = item.category.toLowerCase().includes(q);
        const matchesTags = item.tags.some((t) => t.toLowerCase().includes(q));
        return matchesTitle || matchesDesc || matchesPrompt || matchesBody || matchesCategory || matchesTags;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'views') return b.viewsCount - a.viewsCount;
      if (sortBy === 'downloads') return b.downloadsCount - a.downloadsCount;
      if (sortBy === 'popular') return b.viewsCount + b.downloadsCount * 2 - (a.viewsCount + a.downloadsCount * 2);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [publishedContent, activeSection, selectedContentType, selectedCategory, searchQuery, sortBy]);

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(filteredPublicContent.length / ITEMS_PER_PAGE));
  const paginatedContent = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredPublicContent.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredPublicContent, currentPage]);

  // Auth Handlers
  const handleGoogleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Sign-in error:', error);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    if (activeSection === 'admin') {
      navigateToSection('home');
    }
  };

  // Audit Log helper for Super Admin
  const logAdminActivity = async (action: string, details: string, targetId?: string) => {
    if (!currentUser || !isSuperAdmin) return;
    const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'activity_logs', logId), {
        actorId: currentUser.uid,
        actorEmail: currentUser.email,
        action: action.slice(0, 120),
        ...(targetId ? { targetId: targetId.slice(0, 128) } : {}),
        details: details.slice(0, 1000),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `activity_logs/${logId}`);
    }
  };

  // Sync Starter Catalog to Firestore
  const handleSyncSeedToFirestore = async () => {
    if (!currentUser || !isSuperAdmin) return;
    try {
      for (const item of INITIAL_CONTENT_ITEMS) {
        const docRef = doc(db, 'content', item.id);
        const payload: Record<string, unknown> = {
          title: item.title,
          slug: item.slug,
          type: item.type,
          category: item.category,
          tags: item.tags,
          description: item.description,
          status: item.status,
          featured: item.featured,
          trending: item.trending,
          viewsCount: item.viewsCount,
          downloadsCount: item.downloadsCount,
          authorId: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (item.promptText) payload.promptText = item.promptText;
        if (item.articleBody) payload.articleBody = item.articleBody;
        if (item.mediaUrl) payload.mediaUrl = item.mediaUrl;
        if (item.thumbnailUrl) payload.thumbnailUrl = item.thumbnailUrl;
        if (item.downloadUrl) payload.downloadUrl = item.downloadUrl;
        if (item.externalUrl) payload.externalUrl = item.externalUrl;
        if (item.fileSize) payload.fileSize = item.fileSize;
        if (item.mimeType) payload.mimeType = item.mimeType;
        if (item.version) payload.version = item.version;
        if (item.androidCompat) payload.androidCompat = item.androidCompat;
        if (item.whatsNew) payload.whatsNew = item.whatsNew;
        await setDoc(docRef, payload);
      }

      for (const cat of INITIAL_CATEGORIES) {
        await setDoc(doc(db, 'categories', cat.id), {
          name: cat.name,
          slug: cat.slug,
          contentType: cat.contentType,
          status: 'published',
          createdAt: serverTimestamp(),
        });
      }

      await logAdminActivity('Synced Starter Catalog', `Synced ${INITIAL_CONTENT_ITEMS.length} resources to Firestore`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'content');
    }
  };

  // Super Admin Content Save / Edit
  const handleSaveContent = async (itemData: Partial<ContentItem>, editingId?: string) => {
    if (!currentUser || !isSuperAdmin) return;
    const id =
      editingId ||
      `item-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
    const slug = (itemData.title || 'resource')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 200);

    const existingItem = allContentItems.find((i) => i.id === id);

    const payload: Record<string, unknown> = {
      title: itemData.title || 'Untitled',
      slug,
      type: itemData.type || 'prompt',
      category: itemData.category || 'General',
      tags: itemData.tags || [],
      description: itemData.description || '',
      status: itemData.status || 'published',
      featured: Boolean(itemData.featured),
      trending: Boolean(itemData.trending),
      viewsCount: existingItem ? existingItem.viewsCount : 0,
      downloadsCount: existingItem ? existingItem.downloadsCount : 0,
      authorId: currentUser.uid,
      updatedAt: serverTimestamp(),
    };

    if (itemData.promptText) payload.promptText = itemData.promptText;
    if (itemData.articleBody) payload.articleBody = itemData.articleBody;
    if (itemData.mediaUrl) payload.mediaUrl = itemData.mediaUrl;
    if (itemData.thumbnailUrl) payload.thumbnailUrl = itemData.thumbnailUrl;
    if (itemData.downloadUrl) payload.downloadUrl = itemData.downloadUrl;
    if (itemData.externalUrl) payload.externalUrl = itemData.externalUrl;
    if (itemData.fileSize) payload.fileSize = itemData.fileSize;
    if (itemData.mimeType) payload.mimeType = itemData.mimeType;
    if (itemData.version) payload.version = itemData.version;
    if (itemData.androidCompat) payload.androidCompat = itemData.androidCompat;
    if (itemData.whatsNew) payload.whatsNew = itemData.whatsNew;

    try {
      const refDoc = doc(db, 'content', id);
      const snap = await getDoc(refDoc);
      if (snap.exists()) {
        const existingData = snap.data();
        await setDoc(refDoc, {
          ...payload,
          authorId: existingData.authorId || currentUser.uid,
          createdAt: existingData.createdAt || serverTimestamp(),
        });
        await logAdminActivity('Updated Resource', `Updated "${payload.title}"`, id);
      } else {
        await setDoc(refDoc, {
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logAdminActivity('Published Resource', `Created "${payload.title}" (${payload.type})`, id);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `content/${id}`);
    }
  };

  const handleDeleteContent = async (id: string, title: string) => {
    if (!currentUser || !isSuperAdmin) return;
    try {
      await deleteDoc(doc(db, 'content', id));
      setFirestoreContent((prev) => prev.filter((i) => i.id !== id));
      await logAdminActivity('Deleted Resource', `Deleted "${title}"`, id);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `content/${id}`);
    }
  };

  const handleBulkStatusChange = async (ids: string[], status: 'published' | 'draft') => {
    if (!currentUser || !isSuperAdmin) return;
    for (const id of ids) {
      const item = allContentItems.find((i) => i.id === id);
      if (item) {
        await handleSaveContent({ ...item, status }, id);
      }
    }
  };

  const handleBulkDelete = async (ids: string[]) => {
    if (!currentUser || !isSuperAdmin) return;
    for (const id of ids) {
      const item = allContentItems.find((i) => i.id === id);
      await handleDeleteContent(id, item?.title || id);
    }
  };

  // Open Detail Modal & Record Real View Event
  const handleOpenItemDetail = async (item: ContentItem) => {
    setSelectedModalItem(item);
    if (currentUser && firestoreContent.some((f) => f.id === item.id)) {
      const viewId = `view-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        await setDoc(doc(db, 'views', viewId), {
          contentId: item.id,
          contentTitle: item.title.slice(0, 200),
          contentType: item.type,
          userId: currentUser.uid,
          createdAt: serverTimestamp(),
        });
        const snap = await getDoc(doc(db, 'content', item.id));
        if (snap.exists()) {
          await updateDoc(doc(db, 'content', item.id), {
            viewsCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking analytics record
      }
    }
  };

  // Copy AI Generation Prompt
  const handleCopyPrompt = (promptText: string, id: string) => {
    navigator.clipboard.writeText(promptText);
    setCopiedPromptId(id);
    setTimeout(() => setCopiedPromptId(null), 2000);
  };

  // Trigger Download (intercepts APK files to show mandatory Security Warning first)
  const handleRequestDownload = (item: ContentItem) => {
    if (item.type === 'apk') {
      setPendingApkItem(item);
      return;
    }
    executeFileDownload(item);
  };

  const executeFileDownload = async (item: ContentItem) => {
    setPendingApkItem(null);
    const targetUrl = item.downloadUrl || item.mediaUrl || item.externalUrl;
    if (targetUrl) {
      const a = document.createElement('a');
      a.href = targetUrl;
      a.download = `${item.slug}`;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }

    if (currentUser && firestoreContent.some((f) => f.id === item.id)) {
      const dlId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        await setDoc(doc(db, 'downloads', dlId), {
          contentId: item.id,
          contentTitle: item.title.slice(0, 200),
          contentType: item.type,
          userId: currentUser.uid,
          createdAt: serverTimestamp(),
        });
        const snap = await getDoc(doc(db, 'content', item.id));
        if (snap.exists()) {
          await updateDoc(doc(db, 'content', item.id), {
            downloadsCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking analytics record
      }
    }
  };

  // Toggle Bookmark
  const handleToggleBookmark = async (item: ContentItem) => {
    if (!currentUser) {
      await handleGoogleSignIn();
      return;
    }
    const existing = bookmarks.find((b) => b.contentId === item.id);
    if (existing) {
      try {
        await deleteDoc(doc(db, 'bookmarks', existing.id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `bookmarks/${existing.id}`);
      }
    } else {
      // Ensure content item exists in Firestore before creating relational bookmark
      const bmId = `bm-${currentUser.uid.slice(0, 12)}-${item.id.slice(0, 30)}`;
      try {
        const contentSnap = await getDoc(doc(db, 'content', item.id));
        if (contentSnap.exists()) {
          await setDoc(doc(db, 'bookmarks', bmId), {
            userId: currentUser.uid,
            contentId: item.id,
            contentTitle: item.title.slice(0, 200),
            contentType: item.type,
            createdAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `bookmarks/${bmId}`);
      }
    }
  };

  // Add Comment
  const handleAddComment = async (contentId: string, body: string) => {
    if (!currentUser) return;
    const commentId = `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      const contentSnap = await getDoc(doc(db, 'content', contentId));
      if (!contentSnap.exists()) return;
      await setDoc(doc(db, 'comments', commentId), {
        contentId,
        userId: currentUser.uid,
        authorName: currentUser.displayName.slice(0, 100),
        body: body.slice(0, 1000),
        status: 'published',
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `comments/${commentId}`);
    }
  };

  // Submit Contact / Copyright Removal Request
  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      await handleGoogleSignIn();
      return;
    }
    const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'contact_messages', msgId), {
        senderId: currentUser.uid,
        name: (contactName.trim() || currentUser.displayName).slice(0, 100),
        email: (contactEmail.trim() || currentUser.email).slice(0, 254),
        subject: contactSubject.trim().slice(0, 200),
        category: contactCategory,
        message: contactMessageText.trim().slice(0, 3000),
        ...(contactTargetId ? { targetContentId: contactTargetId.slice(0, 128) } : {}),
        status: 'open',
        createdAt: serverTimestamp(),
      });
      setContactStatusMsg({
        type: 'success',
        text: 'Your inquiry has been securely recorded and routed to the Super Admin.',
      });
      setContactSubject('');
      setContactMessageText('');
      setContactTargetId('');
    } catch (error) {
      setContactStatusMsg({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to submit message.',
      });
    }
  };

  // If route is /admin, render the dedicated protected Super Admin Dashboard
  if (activeSection === 'admin') {
    return (
      <AdminDashboard
        currentUser={currentUser}
        isSuperAdmin={isSuperAdmin}
        serverVerified={serverVerified}
        contentItems={allContentItems}
        categories={categories}
        tags={tags}
        users={users}
        uploads={uploads}
        downloads={downloads}
        views={views}
        contactMessages={contactMessages}
        activityLogs={activityLogs}
        settings={settings}
        onSignIn={handleGoogleSignIn}
        onSignOut={handleSignOut}
        onExitAdmin={() => navigateToSection('home')}
        onSaveContent={handleSaveContent}
        onDeleteContent={handleDeleteContent}
        onBulkStatusChange={handleBulkStatusChange}
        onBulkDelete={handleBulkDelete}
        onAddCategory={async (name, contentType, description) => {
          const id = `cat-${Date.now()}`;
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          await setDoc(doc(db, 'categories', id), {
            name: name.slice(0, 80),
            slug: slug.slice(0, 100),
            contentType: contentType.slice(0, 40),
            ...(description ? { description: description.slice(0, 500) } : {}),
            status: 'published',
            createdAt: serverTimestamp(),
          });
          await logAdminActivity('Created Category', `Added category "${name}"`, id);
        }}
        onDeleteCategory={async (id, name) => {
          await deleteDoc(doc(db, 'categories', id));
          setCategories((prev) => prev.filter((c) => c.id !== id));
          await logAdminActivity('Deleted Category', `Removed category "${name}"`, id);
        }}
        onAddTag={async (name) => {
          const id = `tag-${Date.now()}`;
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          await setDoc(doc(db, 'tags', id), {
            name: name.slice(0, 60),
            slug: slug.slice(0, 80),
            status: 'published',
            createdAt: serverTimestamp(),
          });
        }}
        onDeleteTag={async (id) => {
          await deleteDoc(doc(db, 'tags', id));
        }}
        onSaveSettings={async (newSettings) => {
          await setDoc(doc(db, 'website_settings', 'global'), {
            siteName: newSettings.siteName.slice(0, 100),
            tagline: newSettings.tagline.slice(0, 200),
            description: newSettings.description.slice(0, 500),
            logoText: (newSettings.logoText || newSettings.siteName).slice(0, 60),
            contactEmail: newSettings.contactEmail.slice(0, 254),
            primaryColor: (newSettings.primaryColor || '#2563EB').slice(0, 30),
            defaultTheme: newSettings.defaultTheme,
            maxUploadSizeMb: Number(newSettings.maxUploadSizeMb || 512),
            enablePublicComments: Boolean(newSettings.enablePublicComments),
            enableUserBookmarks: Boolean(newSettings.enableUserBookmarks),
            enableNewsletter: Boolean(newSettings.enableNewsletter),
            footerCopyright: newSettings.footerCopyright.slice(0, 300),
            updatedAt: serverTimestamp(),
          });
          await logAdminActivity('Updated Website Settings', `Updated global configuration for ${newSettings.siteName}`);
        }}
        onToggleUserBlock={async (u) => {
          const userRef = doc(db, 'users', u.uid);
          const snap = await getDoc(userRef);
          if (snap.exists()) {
            const data = snap.data();
            await setDoc(userRef, {
              ...data,
              blocked: !u.blocked,
              updatedAt: serverTimestamp(),
            });
            await logAdminActivity(
              u.blocked ? 'Unblocked User' : 'Blocked User',
              `${u.email} (${u.uid})`,
              u.uid
            );
          }
        }}
        onResolveMessage={async (msg) => {
          await updateDoc(doc(db, 'contact_messages', msg.id), {
            status: 'resolved',
          });
          await logAdminActivity('Resolved Message', `Resolved inquiry "${msg.subject}"`, msg.id);
        }}
        onRecordUpload={async (rec) => {
          const upId = `up-${Date.now()}`;
          await setDoc(doc(db, 'uploads', upId), {
            ...rec,
            createdAt: serverTimestamp(),
          });
          await logAdminActivity('Uploaded File', `Uploaded ${rec.fileName}`, upId);
        }}
        onSyncSeedToFirestore={handleSyncSeedToFirestore}
      />
    );
  }

  // Aggregate live platform counts
  const totalViewsCount = publishedContent.reduce((acc, i) => acc + i.viewsCount, 0);
  const totalDownloadsCount = publishedContent.reduce((acc, i) => acc + i.downloadsCount, 0);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#060913] dark:text-slate-100">
      {/* TOP BAR CONTRACT: Strictly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-8 px-6 lg:px-12 py-4 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#060913]/90 backdrop-blur-md">
        {/* Zone 1: Single text element wordmark with inline AI spark symbol */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigateToSection('home');
          }}
          className="flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          <svg
            className="w-6 h-6 text-blue-600 dark:text-blue-400 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4L12 2Z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M19 3L19.8 5.2L22 6L19.8 6.8L19 9L18.2 6.8L16 6L18.2 5.2L19 3Z" fill="currentColor" />
          </svg>
          <span>{settings.logoText || settings.siteName}</span>
        </a>

        {/* Zone 2: 5 concise single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateToSection('home');
            }}
            className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'home' ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8' : ''
            }`}
          >
            Home
          </a>
          <a
            href="/?section=prompts"
            onClick={(e) => {
              e.preventDefault();
              navigateToSection('prompts');
            }}
            className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'prompts' ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8' : ''
            }`}
          >
            AI Prompts
          </a>
          <a
            href="/?section=videos"
            onClick={(e) => {
              e.preventDefault();
              navigateToSection('videos');
            }}
            className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'videos' ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8' : ''
            }`}
          >
            Video Gallery
          </a>
          <a
            href="/?section=apks"
            onClick={(e) => {
              e.preventDefault();
              navigateToSection('apks');
            }}
            className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'apks' ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8' : ''
            }`}
          >
            APK Center
          </a>
          <a
            href="/?section=articles"
            onClick={(e) => {
              e.preventDefault();
              navigateToSection('articles');
            }}
            className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 ${
              activeSection === 'articles' ? 'text-blue-600 dark:text-blue-400 underline underline-offset-8' : ''
            }`}
          >
            Articles
          </a>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {isSuperAdmin ? (
            <button
              type="button"
              onClick={() => navigateToSection('admin')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Admin Console
            </button>
          ) : currentUser ? (
            <button
              type="button"
              onClick={() => navigateToSection('profile')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Saved Library
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* SECONDARY WORKSPACE DIRECTORY BAR (All 15 Main Navigation Pages + Theme Toggle) */}
      <div className="border-b border-slate-200 dark:border-slate-800/80 bg-slate-100/70 dark:bg-[#0B1021]/80 px-6 lg:px-12 py-2.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
            {ALL_NAV_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => navigateToSection(sec.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeSection === sec.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-800/60'
                }`}
              >
                {sec.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {currentUser ? (
              <button
                type="button"
                onClick={() => navigateToSection('profile')}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <UserIcon className="w-3.5 h-3.5 text-blue-500" />
                <span>{currentUser.displayName.split(' ')[0]}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                User Login
              </button>
            )}
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle color theme"
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* MAIN CONTENT VIEWPORT */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 lg:px-12 py-10 space-y-16">
        {/* HERO SPLIT SECTION (Shown on Home) */}
        {activeSection === 'home' && (
          <section className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              {/* Left Column: Typographic Hierarchy + Global Search + Primary CTA */}
              <div className="lg:col-span-7 flex flex-col justify-between p-8 lg:p-10 rounded-2xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-6">
                <div className="space-y-4">
                  <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    {settings.tagline}
                  </div>
                  <h1
                    className="font-display font-bold text-slate-900 dark:text-white tracking-tight leading-[1.1]"
                    style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.5rem)', textWrap: 'balance' }}
                  >
                    Precision AI Prompts, Visual Media & Digital Engineering Library
                  </h1>
                  <p className="text-sm md:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                    {settings.description}
                  </p>
                </div>

                {/* Global Search Bar inside Hero */}
                <div className="space-y-4 pt-2">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Search prompts, camera tokens, 4K videos, APKs, PDFs, articles..."
                        className="w-full pl-11 pr-4 py-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateToSection('prompts')}
                      className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2"
                    >
                      <span>Explore Prompt Library</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>Popular Categories:</span>
                    {['AI Portrait', 'Fashion Photography', 'Cinematic Portrait', 'Architectural & Spatial'].map(
                      (cat, idx) => (
                        <React.Fragment key={cat}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCategory(cat);
                              navigateToSection('prompts');
                            }}
                            className="text-slate-700 dark:text-slate-300 hover:text-blue-500 transition-colors"
                          >
                            {cat}
                          </button>
                          {idx < 3 && <span aria-hidden="true">·</span>}
                        </React.Fragment>
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Right Column: Matching-Height Showcase Container */}
              <div
                onClick={() => handleOpenItemDetail(publishedContent[0])}
                className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 cursor-pointer group min-h-[340px]"
              >
                <img
                  src={HERO_IMAGE_PATH}
                  alt="Cobalt Rim-Lit Executive Studio Environment"
                  referrerPolicy="no-referrer"
                  className="w-full h-full lg:h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent p-6 flex flex-col justify-end space-y-2">
                  <div className="text-xs text-blue-400 font-medium">
                    Featured Studio Prompt · Leica SL2-S 50mm f/1.4
                  </div>
                  <h2 className="text-lg font-display font-bold text-white">
                    Cobalt Rim-Lit Executive Studio Environment
                  </h2>
                  <p className="text-xs font-mono text-slate-300 line-clamp-2">
                    Cinematic editorial portrait of a visionary digital creator in a minimalist dark navy studio
                    illuminated by subtle electric cobalt neon accents...
                  </p>
                </div>
              </div>
            </div>

            {/* Full-Width 4-Column Metric Row Below Hero Split (per 7_portfolio_photography.md §2.B) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Published Digital Resources', value: publishedContent.length.toLocaleString() },
                { label: 'Curated Content Categories', value: categories.length.toLocaleString() },
                { label: 'Total Platform Views', value: totalViewsCount.toLocaleString() },
                { label: 'Verified File Downloads', value: totalDownloadsCount.toLocaleString() },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-5 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 flex flex-col justify-between"
                >
                  <span className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</span>
                  <span className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {stat.value}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* USER SAVED BOOKMARKS & PROFILE VIEW */}
        {activeSection === 'profile' && (
          <section className="space-y-8">
            <div className="p-8 rounded-2xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="space-y-1">
                <div className="text-xs text-blue-600 dark:text-blue-400 font-semibold">
                  Member Account & Saved Library
                </div>
                <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                  {currentUser ? currentUser.displayName : 'Guest Visitor'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {currentUser
                    ? `${currentUser.email} · ${bookmarks.length} Saved Bookmarks`
                    : 'Sign in with Google to save bookmarks and track download history.'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => navigateToSection('admin')}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
                  >
                    Open Super Admin Console
                  </button>
                )}
                {currentUser ? (
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Sign Out
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
                  >
                    Sign In with Google
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                Saved Bookmarks ({bookmarks.length})
              </h2>
              {bookmarks.length === 0 ? (
                <div className="p-8 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  You have not bookmarked any resources yet. Click "Save" on any prompt, article, or resource card.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {bookmarks.map((bm) => {
                    const matched = publishedContent.find((c) => c.id === bm.contentId);
                    if (!matched) return null;
                    return (
                      <div
                        key={bm.id}
                        onClick={() => handleOpenItemDetail(matched)}
                        className="p-5 rounded-xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 cursor-pointer space-y-2"
                      >
                        <div className="text-xs text-slate-500">
                          <span>{matched.category}</span> · <span>{matched.type.toUpperCase()}</span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{matched.title}</h3>
                        <p className="text-xs text-slate-500 line-clamp-2">{matched.description}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* CONTACT US & COPYRIGHT REMOVAL REQUEST PAGE */}
        {activeSection === 'contact' && (
          <section className="max-w-3xl mx-auto space-y-8">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                Support, Licensing & Copyright Governance
              </div>
              <h1 className="text-3xl font-display font-bold text-slate-900 dark:text-white">
                Contact {settings.siteName} & Copyright Notice Center
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Submit technical inquiries, partnership requests, content reports, or formal DMCA / copyright removal
                notices directly through our encrypted governance form below.
              </p>
            </div>

            <form
              onSubmit={handleContactSubmit}
              className="p-8 rounded-2xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 space-y-5 text-xs"
            >
              {contactStatusMsg && (
                <div
                  className={`p-4 rounded-xl font-medium ${
                    contactStatusMsg.type === 'success'
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                      : 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20'
                  }`}
                >
                  {contactStatusMsg.text}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Your Name *</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder={currentUser?.displayName || 'Full Name'}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Your Email *</label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder={currentUser?.email || 'name@example.com'}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Inquiry Category *</label>
                  <select
                    value={contactCategory}
                    onChange={(e) =>
                      setContactCategory(e.target.value as 'general' | 'support' | 'copyright' | 'report')
                    }
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  >
                    <option value="general">General Inquiry</option>
                    <option value="support">Technical Support</option>
                    <option value="copyright">Copyright Removal Request (DMCA)</option>
                    <option value="report">Report Content Issue</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="font-medium text-slate-700 dark:text-slate-300">Subject *</label>
                  <input
                    type="text"
                    required
                    value={contactSubject}
                    onChange={(e) => setContactSubject(e.target.value)}
                    placeholder="Brief subject line..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-medium text-slate-700 dark:text-slate-300">Detailed Message *</label>
                <textarea
                  rows={5}
                  required
                  value={contactMessageText}
                  onChange={(e) => setContactMessageText(e.target.value)}
                  placeholder="Provide complete details, URLs, or copyright ownership verification..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900"
                />
              </div>

              <button
                type="submit"
                className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl transition-colors"
              >
                {currentUser ? 'Submit Verified Message' : 'Sign In with Google & Submit'}
              </button>
            </form>
          </section>
        )}

        {/* GLOBAL SEARCH, CATEGORY FILTER & RESOURCE DIRECTORY (Shown on Home & All 13 Resource Pages) */}
        {activeSection !== 'contact' && activeSection !== 'profile' && (
          <section className="space-y-8">
            {/* Section Heading & Global Search/Sort Controls */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {activeSection === 'home'
                    ? '01. Complete Digital Resource Catalog'
                    : `Curated Directory · ${ALL_NAV_SECTIONS.find((s) => s.id === activeSection)?.label}`}
                </div>
                <h2 className="text-2xl md:text-3xl font-display font-bold text-slate-900 dark:text-white">
                  {activeSection === 'home'
                    ? 'Featured AI Prompts, Media & Applications'
                    : ALL_NAV_SECTIONS.find((s) => s.id === activeSection)?.label}
                </h2>
              </div>

              {/* Search, Content Type & Sort Controls */}
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Filter by title, prompt, tag..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1021] text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                {activeSection === 'home' && (
                  <select
                    value={selectedContentType}
                    onChange={(e) => {
                      setSelectedContentType(e.target.value);
                      setCurrentPage(1);
                    }}
                    aria-label="Filter by content type"
                    className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B1021] text-slate-900 dark:text-white"
                  >
                    <option value="all">All Types</option>
                    <option value="prompt">AI Photo Prompts</option>
                    <option value="photo">Photos</option>
                    <option value="video">Videos</option>
                    <option value="article">Articles</option>
                    <option value="apk">APK Apps</option>
                    <option value="pdf">PDFs</option>
                    <option value="document">Documents</option>
                    <option value="tool">AI Tools</option>
                    <option value="resource">Website Resources</option>
                    <option value="tutorial">Tutorials</option>
                    <option value="wallpaper">Wallpapers</option>
                    <option value="template">Templates</option>
                  </select>
                )}

                {/* Segmented Sort Control */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 rounded-lg">
                  {[
                    { id: 'latest', label: 'Latest' },
                    { id: 'popular', label: 'Popular' },
                    { id: 'views', label: 'Most Viewed' },
                    { id: 'downloads', label: 'Most Downloaded' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSortBy(s.id as typeof sortBy)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        sortBy === s.id
                          ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Interactive Category Filter Bar (Functional <button> elements per frontend-design §1.A) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === 'All'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                All Categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.name);
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat.name
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {/* Content Cards Grid */}
            {paginatedContent.length === 0 ? (
              <div className="p-12 rounded-2xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  No matching digital resources found
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Try clearing your search query or switching back to "All Categories".
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                    setSelectedContentType('all');
                  }}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {paginatedContent.map((item) => {
                  const isSaved = bookmarks.some((b) => b.contentId === item.id);
                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col justify-between group hover:border-blue-500/50 transition-colors"
                    >
                      <div>
                        {/* Media Thumbnail Preview */}
                        {item.thumbnailUrl || item.mediaUrl ? (
                          <div
                            onClick={() => handleOpenItemDetail(item)}
                            className="relative aspect-[4/3] bg-slate-950 overflow-hidden cursor-pointer"
                          >
                            <img
                              src={item.thumbnailUrl || item.mediaUrl}
                              alt={item.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-4">
                              <span className="text-xs font-medium text-white flex items-center gap-1.5">
                                <Maximize2 className="w-3.5 h-3.5" />
                                <span>{item.type === 'video' ? 'Stream Video' : 'Open Full-Screen Viewer'}</span>
                              </span>
                            </div>
                          </div>
                        ) : null}

                        {/* Card Body (Zero-Pill Metadata Discipline per frontend-design §1.A) */}
                        <div className="p-6 space-y-3">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-blue-600 dark:text-blue-400">{item.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="uppercase">{item.type}</span>
                            {item.fileSize && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{item.fileSize}</span>
                              </>
                            )}
                            {item.version && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">v{item.version}</span>
                              </>
                            )}
                          </div>

                          <h3
                            onClick={() => handleOpenItemDetail(item)}
                            className="text-base font-display font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors cursor-pointer line-clamp-2"
                          >
                            {item.title}
                          </h3>

                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                            {item.description}
                          </p>

                          {/* Complete AI Prompt displayed directly below image for AI Photo Prompts */}
                          {item.promptText && (
                            <div className="pt-2 space-y-2">
                              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#060913] border border-slate-200 dark:border-slate-800/90 space-y-2">
                                <div className="flex items-center justify-between text-[11px] text-slate-500">
                                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                                    AI Generation Prompt
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyPrompt(item.promptText!, item.id)}
                                    className="text-slate-700 dark:text-slate-200 hover:text-blue-500 font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    {copiedPromptId === item.id ? (
                                      <>
                                        <Check className="w-3 h-3 text-emerald-500" />
                                        <span className="text-emerald-500">Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>Copy Prompt</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                                <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-3 select-all">
                                  {item.promptText}
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Card Footer Actions */}
                      <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-4 text-xs">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          <span>{item.viewsCount.toLocaleString()} views</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.downloadsCount.toLocaleString()} dl</span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {settings.enableUserBookmarks && (
                            <button
                              type="button"
                              onClick={() => handleToggleBookmark(item)}
                              aria-label="Bookmark item"
                              className={`p-2 rounded-lg border transition-colors ${
                                isSaved
                                  ? 'border-blue-600 bg-blue-600/10 text-blue-500'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {item.downloadUrl || item.mediaUrl ? (
                            <button
                              type="button"
                              onClick={() => handleRequestDownload(item)}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{item.type === 'apk' ? 'APK' : 'Download'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenItemDetail(item)}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white font-medium transition-colors whitespace-nowrap shrink-0"
                            >
                              Read Article
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Pagination Bar */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
                <span className="text-slate-500 font-mono tabular-nums">
                  Page {currentPage} of {totalPages} ({filteredPublicContent.length} resources)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 hover:bg-white dark:hover:bg-slate-800"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TRENDING & POPULAR DOWNLOADS SPOTLIGHT (Shown on Home) */}
        {activeSection === 'home' && (
          <section className="space-y-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  02. High-Demand Packages & Guides
                </div>
                <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                  Popular Downloads, APKs & Technical Manuals
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigateToSection('downloads')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                View All Downloads
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {publishedContent
                .filter((i) => i.type === 'apk' || i.type === 'pdf' || i.type === 'wallpaper')
                .slice(0, 3)
                .map((item) => (
                  <div
                    key={item.id}
                    className="p-6 rounded-2xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="text-xs text-slate-500">
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {item.type.toUpperCase()}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{item.fileSize || 'Verified Package'}</span>
                        {item.androidCompat && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{item.androidCompat}</span>
                          </>
                        )}
                      </div>
                      <h3
                        onClick={() => handleOpenItemDetail(item)}
                        className="text-base font-display font-bold text-slate-900 dark:text-white hover:text-blue-500 cursor-pointer"
                      >
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                      <span className="font-mono tabular-nums text-slate-500">
                        {item.downloadsCount.toLocaleString()} downloads
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRequestDownload(item)}
                        className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{item.type === 'apk' ? 'Verify & Download APK' : 'Download'}</span>
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* NEWSLETTER SUBSCRIPTION SECTION */}
        {activeSection === 'home' && settings.enableNewsletter && (
          <section className="p-8 lg:p-10 rounded-2xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
            <div className="space-y-2 max-w-xl">
              <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                03. Release Dispatch & Prompt Updates
              </div>
              <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                Receive Weekly AI Prompt Tokens & Resource Releases
              </h2>
              <p className="text-xs md:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Subscribe for direct notifications when new studio prompt collections, verified Android APKs, and PDF
                engineering manuals are published by {settings.siteName}.
              </p>
            </div>

            {newsletterSubscribed ? (
              <div className="px-5 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-2">
                <Check className="w-4 h-4" />
                <span>You are subscribed to the {settings.siteName} dispatch.</span>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newsletterEmail.trim()) {
                    setNewsletterSubscribed(true);
                    setNewsletterEmail('');
                  }
                }}
                className="flex w-full lg:w-auto gap-3"
              >
                <input
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="Enter your email address..."
                  className="flex-1 lg:w-72 px-4 py-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  Subscribe
                </button>
              </form>
            )}
          </section>
        )}
      </main>

      {/* CLEAN EDITORIAL FOOTER */}
      <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0B1021] px-6 lg:px-12 py-12 mt-16">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
            <div className="space-y-3">
              <span className="font-display font-bold text-base text-slate-900 dark:text-white block">
                {settings.siteName}
              </span>
              <p className="text-slate-500 dark:text-slate-400 leading-relaxed">{settings.description}</p>
            </div>

            <div className="space-y-2.5">
              <span className="font-semibold text-slate-900 dark:text-white block">Visual & Media Libraries</span>
              <ul className="space-y-2 text-slate-500 dark:text-slate-400">
                <li>
                  <button type="button" onClick={() => navigateToSection('prompts')} className="hover:text-blue-500">
                    AI Photo Prompts
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateToSection('photos')} className="hover:text-blue-500">
                    Photo Gallery
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateToSection('videos')} className="hover:text-blue-500">
                    Video Gallery
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateToSection('wallpapers')} className="hover:text-blue-500">
                    8K Wallpapers
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <span className="font-semibold text-slate-900 dark:text-white block">Applications & Publications</span>
              <ul className="space-y-2 text-slate-500 dark:text-slate-400">
                <li>
                  <button type="button" onClick={() => navigateToSection('apks')} className="hover:text-blue-500">
                    Android APK Center
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateToSection('pdfs')} className="hover:text-blue-500">
                    PDF Library & Manuals
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateToSection('articles')} className="hover:text-blue-500">
                    Articles & Tutorials
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navigateToSection('tools')} className="hover:text-blue-500">
                    AI Tools & Templates
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <span className="font-semibold text-slate-900 dark:text-white block">Platform & Governance</span>
              <ul className="space-y-2 text-slate-500 dark:text-slate-400">
                <li>
                  <button type="button" onClick={() => navigateToSection('contact')} className="hover:text-blue-500">
                    Contact & Copyright Notice
                  </button>
                </li>
                {isSuperAdmin && (
                  <li>
                    <button type="button" onClick={() => navigateToSection('admin')} className="hover:text-blue-500">
                      Super Admin Console
                    </button>
                  </li>
                )}
                <li>
                  <a href="/sitemap.xml" target="_blank" rel="noopener noreferrer" className="hover:text-blue-500">
                    Sitemap.xml
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-8 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <p>{settings.footerCopyright}</p>
            <button
              type="button"
              onClick={() => navigateToSection('contact')}
              className="hover:text-blue-500 transition-colors"
            >
              Submit Inquiry or Copyright Notice
            </button>
          </div>
        </div>
      </footer>

      {/* FULL-SCREEN MEDIA, PROMPT, VIDEO, PDF & ARTICLE MODAL */}
      <ContentDetailModal
        item={selectedModalItem}
        relatedItems={
          selectedModalItem
            ? publishedContent.filter(
                (i) =>
                  i.id !== selectedModalItem.id &&
                  (i.category === selectedModalItem.category || i.type === selectedModalItem.type)
              )
            : []
        }
        comments={comments}
        currentUser={currentUser}
        enableComments={settings.enablePublicComments}
        enableBookmarks={settings.enableUserBookmarks}
        isBookmarked={
          selectedModalItem ? bookmarks.some((b) => b.contentId === selectedModalItem.id) : false
        }
        onClose={() => setSelectedModalItem(null)}
        onSelectRelated={(rel) => handleOpenItemDetail(rel)}
        onCopyPrompt={handleCopyPrompt}
        copiedId={copiedPromptId}
        onDownload={handleRequestDownload}
        onToggleBookmark={handleToggleBookmark}
        onAddComment={handleAddComment}
        onReportContent={(item) => {
          setSelectedModalItem(null);
          setContactCategory('copyright');
          setContactSubject(`Content / Copyright Report: ${item.title}`);
          setContactTargetId(item.id);
          navigateToSection('contact');
        }}
      />

      {/* MANDATORY APK SECURITY WARNING MODAL BEFORE DOWNLOAD */}
      <ApkSecurityWarningModal
        item={pendingApkItem}
        onCancel={() => setPendingApkItem(null)}
        onConfirmDownload={executeFileDownload}
      />
    </div>
  );
}

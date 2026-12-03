import React, { useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Flag,
  MessageSquare,
  Play,
  Share2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { CommentItem, ContentItem, UserProfile } from '../types';

interface LightboxModalProps {
  item: ContentItem | null;
  relatedItems: ContentItem[];
  comments: CommentItem[];
  currentUser: UserProfile | null;
  enableComments: boolean;
  enableBookmarks: boolean;
  isBookmarked: boolean;
  onClose: () => void;
  onSelectRelated: (item: ContentItem) => void;
  onCopyPrompt: (promptText: string, id: string) => void;
  copiedId: string | null;
  onDownload: (item: ContentItem) => void;
  onToggleBookmark: (item: ContentItem) => void;
  onAddComment: (contentId: string, body: string) => Promise<void>;
  onReportContent: (item: ContentItem) => void;
}

export const ContentDetailModal: React.FC<LightboxModalProps> = ({
  item,
  relatedItems,
  comments,
  currentUser,
  enableComments,
  enableBookmarks,
  isBookmarked,
  onClose,
  onSelectRelated,
  onCopyPrompt,
  copiedId,
  onDownload,
  onToggleBookmark,
  onAddComment,
  onReportContent,
}) => {
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [imgError, setImgError] = useState(false);

  if (!item) return null;

  const itemComments = comments.filter((c) => c.contentId === item.id);

  const handleShare = () => {
    const url = `${window.location.origin}/?section=${item.type}s&item=${item.slug}`;
    navigator.clipboard.writeText(url);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      await onAddComment(item.id, commentText.trim());
      setCommentText('');
    } finally {
      setSubmittingComment(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-content-title"
    >
      <div className="relative w-full max-w-5xl bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden my-8 max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-medium text-blue-600 dark:text-blue-400">{item.category}</span>
              <span aria-hidden="true">·</span>
              <span>{item.type.toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{new Date(item.createdAt).toLocaleDateString()}</span>
              {item.fileSize && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{item.fileSize}</span>
                </>
              )}
            </div>
            <h2
              id="modal-content-title"
              className="text-lg md:text-xl font-bold text-slate-900 dark:text-white truncate mt-0.5"
            >
              {item.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {enableBookmarks && (
              <button
                type="button"
                onClick={() => onToggleBookmark(item)}
                className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isBookmarked
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{isBookmarked ? 'Saved' : 'Save'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleShare}
              className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {shareCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{shareCopied ? 'Link Copied' : 'Share'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Modal Body */}
        <div className="p-6 overflow-y-auto space-y-8">
          {/* Primary Media Viewport */}
          {item.type === 'video' && item.mediaUrl ? (
            <div className="rounded-xl overflow-hidden bg-black aspect-video border border-slate-800">
              <video
                src={item.mediaUrl}
                poster={item.thumbnailUrl}
                controls
                preload="metadata"
                className="w-full h-full object-contain"
              >
                Your browser does not support HTML5 streaming video.
              </video>
            </div>
          ) : item.type === 'pdf' || item.type === 'document' ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-6 space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-blue-600/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Online Document Preview & Reader
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.mimeType || 'application/pdf'} · {item.fileSize || 'Verified Document'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDownload(item)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Document</span>
                </button>
              </div>
              {item.downloadUrl && item.downloadUrl.endsWith('.pdf') ? (
                <iframe
                  src={item.downloadUrl}
                  title={item.title}
                  className="w-full h-96 rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
                />
              ) : (
                <div className="p-5 rounded-lg bg-white dark:bg-[#060913] border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed space-y-3">
                  <p className="font-medium text-slate-900 dark:text-white">Document Abstract & Specification:</p>
                  <p>{item.description}</p>
                  {item.articleBody && <pre className="whitespace-pre-wrap font-mono text-xs">{item.articleBody}</pre>}
                </div>
              )}
            </div>
          ) : (
            item.mediaUrl && (
              <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center max-h-[540px]">
                {!imgError ? (
                  <img
                    src={item.mediaUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full max-h-[540px] object-contain"
                  />
                ) : (
                  <div className="w-full h-72 flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-blue-950 p-6 text-center">
                    <Sparkles className="w-8 h-8 text-blue-400 mb-2" />
                    <span className="text-sm font-medium text-slate-200">{item.title}</span>
                  </div>
                )}
              </div>
            )
          )}

          {/* Complete AI Generation Prompt directly below image (when applicable) */}
          {item.promptText && (
            <div className="rounded-xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Complete AI Generation Prompt
                </span>
                <button
                  type="button"
                  onClick={() => onCopyPrompt(item.promptText!, item.id)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copiedId === item.id ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Prompt Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Prompt</span>
                    </>
                  )}
                </button>
              </div>
              <p className="font-mono text-xs md:text-sm text-slate-800 dark:text-slate-200 leading-relaxed select-all">
                {item.promptText}
              </p>
            </div>
          )}

          {/* Article / Tutorial Rich Body */}
          {item.articleBody && (
            <article className="prose dark:prose-invert max-w-none space-y-4 text-slate-700 dark:text-slate-300 leading-relaxed border-b border-slate-200 dark:border-slate-800 pb-6">
              {item.articleBody.split('\n\n').map((block, index) => {
                if (block.startsWith('## ')) {
                  return (
                    <h3 key={index} className="text-xl font-bold text-slate-900 dark:text-white pt-2">
                      {block.replace('## ', '')}
                    </h3>
                  );
                }
                if (block.startsWith('### ')) {
                  return (
                    <h4 key={index} className="text-base font-semibold text-slate-900 dark:text-white pt-1">
                      {block.replace('### ', '')}
                    </h4>
                  );
                }
                return (
                  <p key={index} className="text-sm md:text-base leading-relaxed">
                    {block}
                  </p>
                );
              })}
            </article>
          )}

          {/* Description, Metadata & Primary Action Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="space-y-2 max-w-2xl">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.description}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
                <span>Tags:</span>
                {item.tags.map((tag, idx) => (
                  <React.Fragment key={tag}>
                    <span className="text-slate-700 dark:text-slate-300">#{tag}</span>
                    {idx < item.tags.length - 1 && <span aria-hidden="true">·</span>}
                  </React.Fragment>
                ))}
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{item.viewsCount.toLocaleString()} views</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{item.downloadsCount.toLocaleString()} downloads</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {(item.downloadUrl || item.mediaUrl) && (
                <button
                  type="button"
                  onClick={() => onDownload(item)}
                  className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>{item.type === 'apk' ? 'Verify & Download APK' : 'Download Resource'}</span>
                </button>
              )}
              {item.externalUrl && (
                <a
                  href={item.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open External Link</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => onReportContent(item)}
                className="px-3 py-2.5 text-xs text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report / Copyright</span>
              </button>
            </div>
          </div>

          {/* Related Items */}
          {relatedItems.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Related Resources</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {relatedItems.slice(0, 3).map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectRelated(rel)}
                    className="text-left group p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-colors space-y-2"
                  >
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span>{rel.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">{rel.viewsCount} views</span>
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white group-hover:text-blue-500 transition-colors line-clamp-1">
                      {rel.title}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Public Comments Section */}
          {enableComments && (
            <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-blue-500" />
                  <span>Discussion ({itemComments.length})</span>
                </h3>
              </div>

              {currentUser ? (
                <form onSubmit={handleCommentSubmit} className="flex gap-3">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    maxLength={1000}
                    placeholder="Add a technical note or comment..."
                    className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentText.trim()}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {submittingComment ? 'Posting...' : 'Post Comment'}
                  </button>
                </form>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sign in with Google to post comments and bookmark resources.
                </p>
              )}

              {itemComments.length > 0 && (
                <div className="space-y-3 pt-2">
                  {itemComments.map((c) => (
                    <div
                      key={c.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-1"
                    >
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{c.authorName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{new Date(c.createdAt).toLocaleDateString()}</span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{c.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface ApkSecurityModalProps {
  item: ContentItem | null;
  onCancel: () => void;
  onConfirmDownload: (item: ContentItem) => void;
}

export const ApkSecurityWarningModal: React.FC<ApkSecurityModalProps> = ({
  item,
  onCancel,
  onConfirmDownload,
}) => {
  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-500 shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Android APK Security & Package Verification
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              You are requesting to download an Android Application Package ({item.title}). APK files are never
              automatically executed or installed by this platform.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Application Name:</span>
            <span className="font-medium text-slate-900 dark:text-white">{item.title}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Version & Compatibility:</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">
              {item.version || '1.0.0'} · {item.androidCompat || 'Android 9.0+'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Package Size:</span>
            <span className="font-mono text-slate-800 dark:text-slate-200">{item.fileSize || 'Verified Package'}</span>
          </div>
          {item.whatsNew && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 block mb-1">Release Notes:</span>
              <p className="text-slate-700 dark:text-slate-300">{item.whatsNew}</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirmDownload(item)}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Acknowledge & Download APK</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmDestructiveModal: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel = 'Confirm Delete',
  onCancel,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0B1021] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-red-500/10 text-red-500 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{description}</p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

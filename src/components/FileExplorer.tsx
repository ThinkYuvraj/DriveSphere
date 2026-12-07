import React from 'react';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Music,
  Presentation,
  Share2,
  Star,
  Trash2,
} from 'lucide-react';
import type { ConnectedAccount, DriveFileItem } from '../lib/api.ts';
import { formatBytes, formatCategoryLabel, formatRelativeDate } from '../lib/format.ts';

export interface BreadcrumbItem {
  driveId: string;
  name: string;
  accountId: number;
}

interface FileExplorerProps {
  files: DriveFileItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number } | undefined;
  isLoading: boolean;
  accounts: ConnectedAccount[];
  selectedAccountId: string;
  onAccountFilterChange: (accountId: string) => void;
  categoryFilter: string;
  onCategoryFilterChange: (category: string) => void;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  onSortChange: (sortBy: string) => void;
  viewMode: 'list' | 'grid';
  onViewModeChange: (mode: 'list' | 'grid') => void;
  breadcrumbs: BreadcrumbItem[];
  onNavigateFolder: (file: DriveFileItem) => void;
  onNavigateBreadcrumb: (index: number) => void;
  onPageChange: (page: number) => void;
  onPreviewFile: (file: DriveFileItem) => void;
  onToggleStar: (file: DriveFileItem) => void;
  onDownloadFile: (file: DriveFileItem) => void;
  onRequestDelete: (file: DriveFileItem) => void;
  onOpenUpload: () => void;
}

const CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'folder', label: 'Folders' },
  { id: 'document', label: 'Docs' },
  { id: 'spreadsheet', label: 'Sheets' },
  { id: 'presentation', label: 'Slides' },
  { id: 'pdf', label: 'PDFs' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
];

export function renderCategoryIcon(category: string, className = 'h-4 w-4') {
  switch (category) {
    case 'folder':
      return <Folder className={`${className} text-blue-600`} />;
    case 'document':
      return <FileText className={`${className} text-blue-600`} />;
    case 'spreadsheet':
      return <FileSpreadsheet className={`${className} text-emerald-600`} />;
    case 'presentation':
      return <Presentation className={`${className} text-amber-600`} />;
    case 'pdf':
      return <FileText className={`${className} text-red-600`} />;
    case 'image':
      return <ImageIcon className={`${className} text-sky-600`} />;
    case 'video':
      return <Film className={`${className} text-indigo-600`} />;
    case 'audio':
      return <Music className={`${className} text-teal-600`} />;
    case 'archive':
      return <Archive className={`${className} text-slate-600`} />;
    default:
      return <File className={`${className} text-slate-500`} />;
  }
}

export const FileExplorer: React.FC<FileExplorerProps> = ({
  files,
  pagination,
  isLoading,
  accounts,
  selectedAccountId,
  onAccountFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  sortBy,
  sortDir,
  onSortChange,
  viewMode,
  onViewModeChange,
  breadcrumbs,
  onNavigateFolder,
  onNavigateBreadcrumb,
  onPageChange,
  onPreviewFile,
  onToggleStar,
  onDownloadFile,
  onRequestDelete,
  onOpenUpload,
}) => {
  return (
    <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Folder breadcrumbs" className="flex items-center gap-1.5 text-sm min-w-0">
            <button
              type="button"
              onClick={() => onNavigateBreadcrumb(-1)}
              className={`font-medium transition-colors whitespace-nowrap ${
                breadcrumbs.length === 0
                  ? 'text-slate-900'
                  : 'text-slate-500 hover:text-blue-600'
              }`}
            >
              Unified Drive
            </button>
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={crumb.driveId}>
                <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                <button
                  type="button"
                  onClick={() => onNavigateBreadcrumb(idx)}
                  className={`truncate max-w-[180px] font-medium transition-colors ${
                    idx === breadcrumbs.length - 1
                      ? 'text-slate-900'
                      : 'text-slate-500 hover:text-blue-600'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedAccountId}
              onChange={(e) => onAccountFilterChange(e.target.value)}
              aria-label="Filter by Google Drive account"
              className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Accounts ({accounts.length})</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={String(acc.id)}>
                  {acc.label || acc.email}
                </option>
              ))}
            </select>

            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [col] = e.target.value.split(':');
                onSortChange(col);
              }}
              aria-label="Sort files"
              className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="modified:desc">Modified (Newest)</option>
              <option value="modified:asc">Modified (Oldest)</option>
              <option value="name:asc">Name (A–Z)</option>
              <option value="name:desc">Name (Z–A)</option>
              <option value="size:desc">Size (Largest)</option>
              <option value="size:asc">Size (Smallest)</option>
            </select>

            <div className="flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onViewModeChange('list')}
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'list'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                aria-label="List view"
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                aria-label="Grid view"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryFilterChange(cat.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="divide-y divide-slate-100">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="px-5 py-3.5 flex items-center justify-between gap-4 animate-pulse">
              <div className="flex items-center gap-3 flex-1">
                <div className="h-5 w-5 bg-slate-200 rounded" />
                <div className="h-4 w-52 bg-slate-200 rounded" />
              </div>
              <div className="h-4 w-28 bg-slate-200 rounded" />
              <div className="h-4 w-16 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
      ) : files.length === 0 ? (
        <div className="p-12 text-center">
          <p className="text-sm font-medium text-slate-900">No files match the current view</p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust your search or filters, sync a connected account, or upload a new file.
          </p>
          {accounts.length > 0 && (
            <button
              type="button"
              onClick={onOpenUpload}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              Upload File
            </button>
          )}
        </div>
      ) : viewMode === 'list' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-5 pr-3">Name</th>
                <th className="py-2.5 px-3">Account</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3 text-right">Size</th>
                <th className="py-2.5 px-3 text-right">Modified</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {files.map((file) => {
                const isFolder = file.fileCategory === 'folder';
                return (
                  <tr
                    key={file.id}
                    className="hover:bg-slate-50/90 transition-colors group"
                  >
                    <td className="py-2.5 pl-5 pr-3 max-w-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0">
                          {renderCategoryIcon(file.fileCategory, 'h-4 w-4')}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            isFolder ? onNavigateFolder(file) : onPreviewFile(file)
                          }
                          className="font-medium text-slate-900 hover:text-blue-600 truncate text-left"
                        >
                          {file.name}
                        </button>
                        {file.shared && (
                          <Share2
                            className="h-3.5 w-3.5 text-slate-400 shrink-0"
                            aria-label="Shared file"
                          />
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span
                          className="h-2 w-2 rounded-xs shrink-0"
                          style={{ backgroundColor: file.accountColor }}
                        />
                        <span className="truncate max-w-[160px]">
                          {file.accountLabel || file.accountEmail}
                        </span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-xs text-slate-500 whitespace-nowrap">
                      {formatCategoryLabel(file.fileCategory)}
                    </td>

                    <td className="py-2.5 px-3 text-xs text-slate-600 text-right font-mono-num whitespace-nowrap">
                      {isFolder ? '—' : formatBytes(file.sizeBytes)}
                    </td>

                    <td className="py-2.5 px-3 text-xs text-slate-500 text-right font-mono-num whitespace-nowrap">
                      {formatRelativeDate(file.driveModifiedTime)}
                    </td>

                    <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleStar(file)}
                          className={`p-1.5 rounded-md transition-colors ${
                            file.starred
                              ? 'text-amber-500 hover:bg-amber-50'
                              : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100'
                          }`}
                          title={file.starred ? 'Remove star' : 'Star file'}
                          aria-label={file.starred ? 'Remove star' : 'Star file'}
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${file.starred ? 'fill-amber-400' : ''}`}
                          />
                        </button>

                        {!isFolder && (
                          <button
                            type="button"
                            onClick={() => onDownloadFile(file)}
                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                            title="Download"
                            aria-label={`Download ${file.name}`}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onPreviewFile(file)}
                          className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                          title="Inspect, share, copy or rename"
                          aria-label={`Manage ${file.name}`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onRequestDelete(file)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                          title="Delete"
                          aria-label={`Delete ${file.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
          {files.map((file) => {
            const isFolder = file.fileCategory === 'folder';
            return (
              <div
                key={file.id}
                className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3 hover:border-blue-300 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => (isFolder ? onNavigateFolder(file) : onPreviewFile(file))}
                    className="flex items-start gap-2.5 min-w-0 text-left"
                  >
                    <div className="h-9 w-9 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                      {renderCategoryIcon(file.fileCategory, 'h-4 w-4')}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate hover:text-blue-600">
                        {file.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {formatCategoryLabel(file.fileCategory)} ·{' '}
                        <span className="font-mono-num">
                          {isFolder ? 'Folder' : formatBytes(file.sizeBytes)}
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleStar(file)}
                    className={`p-1 rounded ${
                      file.starred ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'
                    }`}
                    aria-label={file.starred ? 'Remove star' : 'Star file'}
                  >
                    <Star className={`h-4 w-4 ${file.starred ? 'fill-amber-400' : ''}`} />
                  </button>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2 w-2 rounded-xs shrink-0"
                      style={{ backgroundColor: file.accountColor }}
                    />
                    <span className="truncate">{file.accountLabel || file.accountEmail}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isFolder && (
                      <button
                        type="button"
                        onClick={() => onDownloadFile(file)}
                        className="p-1 hover:text-blue-600"
                        aria-label={`Download ${file.name}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRequestDelete(file)}
                      className="p-1 hover:text-red-600"
                      aria-label={`Delete ${file.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pagination && pagination.total > 0 && (
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between gap-4 text-xs text-slate-600">
          <div className="font-mono-num">
            Showing page {pagination.page} of {pagination.totalPages} · {pagination.total} items
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onPageChange(pagination.page - 1)}
              disabled={pagination.page <= 1}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => onPageChange(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

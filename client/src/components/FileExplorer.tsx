import React, { useEffect, useState } from 'react';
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
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  LayoutGrid,
  List,
  MoreVertical,
  Music,
  Pencil,
  Presentation,
  Search,
  Share2,
  Star,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { ConnectedAccount, DriveFileItem } from '../lib/api.ts';
import { formatBytes, formatCategoryLabel, formatRelativeDate } from '../lib/format.ts';

export interface BreadcrumbItem {
  driveId: string;
  name: string;
  accountId: number;
}

interface FileExplorerProps {
  sectionMode?: 'files' | 'starred' | 'shared';
  searchQuery?: string;
  onClearSearch?: () => void;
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
  onOpenNewFolder?: () => void;
  onDropUpload?: (files: File[], targetFolder?: DriveFileItem) => Promise<void> | void;
  onMoveFile?: (file: DriveFileItem, targetFolder: DriveFileItem) => Promise<void> | void;
  onRenameFile?: (file: DriveFileItem, newName: string) => Promise<void> | void;
  onChangeColor?: (file: DriveFileItem, color: string | null) => Promise<void> | void;
}

const FOLDER_COLORS = [
  { hex: '#EA4335', label: 'Red' },
  { hex: '#FBBC04', label: 'Yellow' },
  { hex: '#34A853', label: 'Green' },
  { hex: '#4285F4', label: 'Blue' },
  { hex: '#A142F4', label: 'Purple' },
  { hex: '#F439A0', label: 'Pink' },
  { hex: '#24C1E0', label: 'Teal' },
  { hex: '#FA7B17', label: 'Orange' },
];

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

export function renderCategoryIcon(
  category: string,
  className = 'h-4 w-4',
  customColor?: string | null
) {
  switch (category) {
    case 'folder':
      return (
        <Folder
          className={`${className} ${customColor ? '' : 'text-[#5F6368] fill-[#5F6368]'}`}
          style={customColor ? { color: customColor, fill: customColor } : undefined}
        />
      );
    case 'document':
      return <FileText className={`${className} text-[#4285F4]`} />;
    case 'spreadsheet':
      return <FileSpreadsheet className={`${className} text-[#0F9D58]`} />;
    case 'presentation':
      return <Presentation className={`${className} text-[#F4B400]`} />;
    case 'pdf':
      return <FileText className={`${className} text-[#DB4437]`} />;
    case 'image':
      return <ImageIcon className={`${className} text-[#DB4437]`} />;
    case 'video':
      return <Film className={`${className} text-[#DB4437]`} />;
    case 'audio':
      return <Music className={`${className} text-[#00ACC1]`} />;
    case 'archive':
      return <Archive className={`${className} text-[#5F6368]`} />;
    default:
      return <File className={`${className} text-[#5F6368]`} />;
  }
}

export const FileExplorer: React.FC<FileExplorerProps> = ({
  sectionMode = 'files',
  searchQuery = '',
  onClearSearch,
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
  onOpenNewFolder,
  onDropUpload,
  onMoveFile,
  onRenameFile,
  onChangeColor,
}) => {
  const [selectedFileId, setSelectedFileId] = useState<number | null>(null);
  const [draggingFile, setDraggingFile] = useState<DriveFileItem | null>(null);
  const [dropTargetFolderId, setDropTargetFolderId] = useState<number | null>(null);
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);

  const [contextMenu, setContextMenu] = useState<{
    file: DriveFileItem;
    x: number;
    y: number;
  } | null>(null);

  const [renameTarget, setRenameTarget] = useState<DriveFileItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [contextMenu]);

  const openMenuAt = (e: React.MouseEvent, file: DriveFileItem) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedFileId(file.id);
    const menuWidth = 216;
    const menuHeight = 270;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12);
    setContextMenu({ file, x: Math.max(8, x), y: Math.max(8, y) });
  };

  const handleContainerDragOver = (e: React.DragEvent) => {
    if (!onDropUpload) return;
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isExternalDragOver) setIsExternalDragOver(true);
    }
  };

  const handleContainerDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsExternalDragOver(false);
      setDropTargetFolderId(null);
    }
  };

  const handleContainerDrop = async (e: React.DragEvent) => {
    setIsExternalDragOver(false);
    setDropTargetFolderId(null);
    if (onDropUpload && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      const dropped = Array.from(e.dataTransfer.files);
      await onDropUpload(dropped);
    }
    setDraggingFile(null);
  };

  const handleFolderDragOver = (e: React.DragEvent, folder: DriveFileItem) => {
    if (draggingFile && draggingFile.id === folder.id) return;
    const isExternal = Boolean(onDropUpload) && Array.from(e.dataTransfer.types).includes('Files');
    if (isExternal || draggingFile) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = draggingFile ? 'move' : 'copy';
      setDropTargetFolderId(folder.id);
    }
  };

  const handleFolderDrop = async (e: React.DragEvent, folder: DriveFileItem) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTargetFolderId(null);
    setIsExternalDragOver(false);

    if (onDropUpload && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const dropped = Array.from(e.dataTransfer.files);
      await onDropUpload(dropped, folder);
      return;
    }

    if (draggingFile && draggingFile.id !== folder.id && onMoveFile) {
      await onMoveFile(draggingFile, folder);
    }
    setDraggingFile(null);
  };

  const submitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !onRenameFile) return;
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === renameTarget.name) {
      setRenameTarget(null);
      return;
    }
    setRenaming(true);
    try {
      await onRenameFile(renameTarget, trimmed);
      setRenameTarget(null);
    } finally {
      setRenaming(false);
    }
  };

  const hoveredFolder =
    dropTargetFolderId !== null
      ? files.find((f) => f.id === dropTargetFolderId) ?? null
      : null;

  return (
    <section
      className="relative bg-white overflow-hidden rounded-xl flex-1 min-h-0 flex flex-col"
      onDragOver={handleContainerDragOver}
      onDragLeave={handleContainerDragLeave}
      onDrop={handleContainerDrop}
    >
      {/* Google Drive External Drag-and-Drop Overlay */}
      {isExternalDragOver && (
        <div className="pointer-events-none absolute inset-0 z-30 rounded-xl bg-[#E8F0FE]/90 border-2 border-dashed border-[#0B57D0] flex flex-col items-center justify-center gap-2 backdrop-blur-[1px]">
          <div className="h-14 w-14 rounded-full bg-[#0B57D0] text-white flex items-center justify-center shadow-lg">
            <UploadCloud className="h-7 w-7" />
          </div>
          <p className="text-base font-medium text-[#001D35]">
            {hoveredFolder
              ? `Drop files to upload into "${hoveredFolder.name}"`
              : breadcrumbs.length > 0
              ? `Drop files to upload into "${breadcrumbs[breadcrumbs.length - 1].name}"`
              : 'Drop files to upload to My Drive'}
          </p>
          <p className="text-xs text-[#444746]">
            Files will be uploaded directly to your connected Google Drive
          </p>
        </div>
      )}

      <div className="pb-4 space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Folder breadcrumbs" className="flex items-center gap-1 text-base min-w-0">
            <button
              type="button"
              onClick={() => onNavigateBreadcrumb(-1)}
              className={`px-2 py-1 rounded-full transition-colors whitespace-nowrap ${
                breadcrumbs.length === 0
                  ? 'text-[#1F1F1F] font-normal text-xl'
                  : 'text-[#444746] hover:bg-[#F0F4F9] font-normal text-lg'
              }`}
            >
              My Drive
            </button>
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={crumb.driveId}>
                <ChevronRight className="h-4 w-4 text-[#444746] shrink-0" />
                <button
                  type="button"
                  onClick={() => onNavigateBreadcrumb(idx)}
                  className={`truncate max-w-[200px] px-2 py-1 rounded-full transition-colors ${
                    idx === breadcrumbs.length - 1
                      ? 'text-[#1F1F1F] font-normal text-xl'
                      : 'text-[#444746] hover:bg-[#F0F4F9] font-normal text-lg'
                  }`}
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenNewFolder && accounts.length > 0 && (
              <button
                type="button"
                onClick={onOpenNewFolder}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#444746] bg-white border border-[#747775]/40 hover:bg-[#F0F4F9] rounded-lg transition-colors"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>New folder</span>
              </button>
            )}

            <select
              value={selectedAccountId}
              onChange={(e) => onAccountFilterChange(e.target.value)}
              aria-label="Filter by Google Drive account"
              className="h-8 px-3 text-xs font-medium bg-white border border-[#747775]/40 rounded-lg text-[#444746] hover:bg-[#F0F4F9] focus:outline-none focus:border-[#0B57D0]"
            >
              <option value="all">All Drives ({accounts.length})</option>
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
              className="h-8 px-3 text-xs font-medium bg-white border border-[#747775]/40 rounded-lg text-[#444746] hover:bg-[#F0F4F9] focus:outline-none focus:border-[#0B57D0]"
            >
              <option value="modified:desc">Last modified (Newest)</option>
              <option value="modified:asc">Last modified (Oldest)</option>
              <option value="name:asc">Name (A–Z)</option>
              <option value="name:desc">Name (Z–A)</option>
              <option value="size:desc">Storage used (Largest)</option>
              <option value="size:asc">Storage used (Smallest)</option>
            </select>

            <div className="inline-flex items-center border border-[#747775]/40 rounded-full overflow-hidden">
              <button
                type="button"
                onClick={() => onViewModeChange('list')}
                className={`px-2.5 py-1.5 transition-colors ${
                  viewMode === 'list'
                    ? 'bg-[#C2E7FF] text-[#001D35]'
                    : 'text-[#444746] hover:bg-[#F0F4F9]'
                }`}
                aria-label="List layout"
                title="List layout"
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                className={`px-2.5 py-1.5 transition-colors border-l border-[#747775]/40 ${
                  viewMode === 'grid'
                    ? 'bg-[#C2E7FF] text-[#001D35]'
                    : 'text-[#444746] hover:bg-[#F0F4F9]'
                }`}
                aria-label="Grid layout"
                title="Grid layout"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Google Drive Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => {
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onCategoryFilterChange(cat.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#C2E7FF] text-[#001D35] border-transparent'
                    : 'bg-white text-[#444746] border-[#747775]/40 hover:bg-[#F0F4F9]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
      {isLoading ? (
        <div className="divide-y divide-[#E1E3E1]">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="px-4 py-3.5 flex items-center justify-between gap-4 animate-pulse">
              <div className="flex items-center gap-3 flex-1">
                <div className="h-5 w-5 bg-[#E9EEF6] rounded" />
                <div className="h-4 w-52 bg-[#E9EEF6] rounded" />
              </div>
              <div className="h-4 w-28 bg-[#E9EEF6] rounded" />
              <div className="h-4 w-16 bg-[#E9EEF6] rounded" />
            </div>
          ))}
        </div>
      ) : files.length === 0 ? (
        searchQuery.trim() ? (
          <div className="flex-1 flex flex-col items-center justify-center min-h-[240px] py-10 px-6 text-center rounded-xl bg-[#F8FAFD] border border-[#E1E3E1]">
            <Search className="h-10 w-10 text-[#5F6368] mx-auto mb-3" />
            <p className="text-sm font-medium text-[#1F1F1F]">
              No files or folders found for &ldquo;{searchQuery.trim()}&rdquo;
            </p>
            <p className="mt-1 text-xs text-[#444746]">
              Try a different keyword, or clear the search to view all files.
            </p>
            {onClearSearch && (
              <button
                type="button"
                onClick={onClearSearch}
                className="mt-4 px-5 py-2 text-xs font-medium text-[#0B57D0] border border-[#747775]/40 hover:bg-[#E9EEF6] rounded-full transition-colors"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : sectionMode === 'starred' ? (
          <div className="flex-1 flex flex-col items-center justify-center min-h-[240px] py-10 px-6 text-center rounded-xl bg-[#F8FAFD] border border-[#E1E3E1]">
            <Star className="h-10 w-10 text-[#F4B400] mx-auto mb-3" />
            <p className="text-sm font-medium text-[#1F1F1F]">No starred files yet</p>
            <p className="mt-1 text-xs text-[#444746]">
              Star any file or folder in My Drive to find it quickly here.
            </p>
          </div>
        ) : sectionMode === 'shared' ? (
          <div className="flex-1 flex flex-col items-center justify-center min-h-[240px] py-10 px-6 text-center rounded-xl bg-[#F8FAFD] border border-[#E1E3E1]">
            <Share2 className="h-10 w-10 text-[#0B57D0]/70 mx-auto mb-3" />
            <p className="text-sm font-medium text-[#1F1F1F]">No shared files found</p>
            <p className="mt-1 text-xs text-[#444746]">
              Files shared across your connected Google Drive accounts will appear here.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center min-h-[240px] py-10 px-6 text-center rounded-xl bg-[#F8FAFD] border border-dashed border-[#C4C7C5]">
            <UploadCloud className="h-12 w-12 text-[#0B57D0]/60 mx-auto mb-3" />
            <p className="text-sm font-medium text-[#1F1F1F]">
              Drop files here or click Upload
            </p>
            <p className="mt-1 text-xs text-[#444746]">
              Connect a Google Drive account, drag &amp; drop files, or adjust your filters.
            </p>
            {accounts.length > 0 && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="mt-4 px-5 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full transition-colors"
              >
                Upload File
              </button>
            )}
          </div>
        )
      ) : viewMode === 'list' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="sticky top-0 z-10 bg-white border-b border-[#E1E3E1] text-xs font-medium text-[#444746]">
                <th className="py-2.5 pl-3 pr-3 font-medium">Name</th>
                <th className="hidden sm:table-cell py-2.5 px-3 font-medium">Account</th>
                <th className="hidden md:table-cell py-2.5 px-3 font-medium">Type</th>
                <th className="hidden md:table-cell py-2.5 px-3 text-right font-medium">File size</th>
                <th className="hidden lg:table-cell py-2.5 px-3 text-right font-medium">Date modified</th>
                <th className="py-2.5 pl-3 pr-3 text-right font-medium">Options</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E3E1] text-sm">
              {files.map((file) => {
                const isFolder = file.fileCategory === 'folder';
                const isSelected = selectedFileId === file.id;
                const isDropTarget = isFolder && dropTargetFolderId === file.id;
                return (
                  <tr
                    key={file.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggingFile(file);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(file.id));
                    }}
                    onDragEnd={() => {
                      setDraggingFile(null);
                      setDropTargetFolderId(null);
                    }}
                    onDragOver={isFolder ? (e) => handleFolderDragOver(e, file) : undefined}
                    onDragLeave={
                      isFolder
                        ? () => {
                            if (dropTargetFolderId === file.id) setDropTargetFolderId(null);
                          }
                        : undefined
                    }
                    onDrop={isFolder ? (e) => handleFolderDrop(e, file) : undefined}
                    onClick={() => setSelectedFileId(file.id)}
                    onDoubleClick={() => (isFolder ? onNavigateFolder(file) : onPreviewFile(file))}
                    onContextMenu={(e) => openMenuAt(e, file)}
                    className={`transition-colors group select-none cursor-pointer ${
                      isDropTarget
                        ? 'bg-[#D3E3FD] ring-2 ring-inset ring-[#0B57D0]'
                        : isSelected
                        ? 'bg-[#C2E7FF]/45'
                        : 'hover:bg-[#F0F4F9]'
                    }`}
                  >
                    <td className="py-2.5 pl-3 pr-3 max-w-[200px] sm:max-w-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="shrink-0">
                          {renderCategoryIcon(
                            file.fileCategory,
                            'h-5 w-5 sm:h-[18px] sm:w-[18px]',
                            file.folderColor
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                isFolder ? onNavigateFolder(file) : onPreviewFile(file);
                              }}
                              className="font-medium text-[#1F1F1F] hover:text-[#0B57D0] truncate text-left"
                            >
                              {file.name}
                            </button>
                            {file.shared && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onPreviewFile(file);
                                }}
                                title="Shared — click to manage sharing & permissions"
                                aria-label="Manage sharing permissions"
                                className="p-0.5 rounded text-[#5F6368] hover:text-[#0B57D0] hover:bg-[#E9EEF6] transition-colors shrink-0"
                              >
                                <Share2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="sm:hidden mt-0.5 flex items-center gap-1.5 text-[11px] text-[#444746] truncate">
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: file.accountColor }}
                            />
                            <span className="truncate">{file.accountLabel || file.accountEmail}</span>
                            <span>·</span>
                            <span className="font-mono-num shrink-0">
                              {isFolder ? 'Folder' : formatBytes(file.sizeBytes)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="hidden sm:table-cell py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2 text-xs text-[#444746]">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: file.accountColor }}
                        />
                        <span className="truncate max-w-[160px]">
                          {file.accountLabel || file.accountEmail}
                        </span>
                      </div>
                    </td>

                    <td className="hidden md:table-cell py-2.5 px-3 text-xs text-[#444746] whitespace-nowrap">
                      {formatCategoryLabel(file.fileCategory)}
                    </td>

                    <td className="hidden md:table-cell py-2.5 px-3 text-xs text-[#444746] text-right font-mono-num whitespace-nowrap">
                      {isFolder ? '—' : formatBytes(file.sizeBytes)}
                    </td>

                    <td className="hidden lg:table-cell py-2.5 px-3 text-xs text-[#444746] text-right font-mono-num whitespace-nowrap">
                      {formatRelativeDate(file.driveModifiedTime)}
                    </td>

                    <td className="py-2.5 pl-3 pr-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleStar(file);
                          }}
                          className={`p-1.5 rounded-full transition-colors ${
                            file.starred
                              ? 'text-[#F4B400] hover:bg-[#FEF7E0]'
                              : 'text-[#5F6368] hover:text-[#F4B400] hover:bg-[#E1E3E1]/50'
                          }`}
                          title={file.starred ? 'Remove from Starred' : 'Add to Starred'}
                          aria-label={file.starred ? 'Remove star' : 'Star file'}
                        >
                          <Star
                            className={`h-4 w-4 ${file.starred ? 'fill-[#F4B400]' : ''}`}
                          />
                        </button>

                        {!isFolder && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDownloadFile(file);
                            }}
                            className="p-1.5 text-[#5F6368] hover:text-[#0B57D0] hover:bg-[#E1E3E1]/50 rounded-full transition-colors"
                            title="Download"
                            aria-label={`Download ${file.name}`}
                          >
                            <Download className="h-4 w-4" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => openMenuAt(e, file)}
                          className="p-1.5 text-[#5F6368] hover:text-[#1F1F1F] hover:bg-[#E1E3E1]/60 rounded-full transition-colors"
                          title="More actions"
                          aria-label={`More options for ${file.name}`}
                        >
                          <MoreVertical className="h-4 w-4" />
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
        <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {files.map((file) => {
            const isFolder = file.fileCategory === 'folder';
            const isSelected = selectedFileId === file.id;
            const isDropTarget = isFolder && dropTargetFolderId === file.id;
            return (
              <div
                key={file.id}
                draggable
                onDragStart={(e) => {
                  setDraggingFile(file);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(file.id));
                }}
                onDragEnd={() => {
                  setDraggingFile(null);
                  setDropTargetFolderId(null);
                }}
                onDragOver={isFolder ? (e) => handleFolderDragOver(e, file) : undefined}
                onDragLeave={
                  isFolder
                    ? () => {
                        if (dropTargetFolderId === file.id) setDropTargetFolderId(null);
                      }
                    : undefined
                }
                onDrop={isFolder ? (e) => handleFolderDrop(e, file) : undefined}
                onClick={() => setSelectedFileId(file.id)}
                onDoubleClick={() => (isFolder ? onNavigateFolder(file) : onPreviewFile(file))}
                onContextMenu={(e) => openMenuAt(e, file)}
                className={`rounded-xl p-3.5 flex flex-col justify-between gap-3 transition-colors select-none cursor-pointer ${
                  isDropTarget
                    ? 'bg-[#D3E3FD] ring-2 ring-[#0B57D0]'
                    : isSelected
                    ? 'bg-[#C2E7FF]/55 ring-1 ring-[#0B57D0]/40'
                    : 'bg-[#F0F4F9] hover:bg-[#E9EEF6]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      isFolder ? onNavigateFolder(file) : onPreviewFile(file);
                    }}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                  >
                    <div className="h-9 w-9 rounded-lg bg-white flex items-center justify-center shrink-0">
                      {renderCategoryIcon(file.fileCategory, 'h-5 w-5', file.folderColor)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#1F1F1F] truncate">
                        {file.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#444746]">
                        {formatCategoryLabel(file.fileCategory)} ·{' '}
                        <span className="font-mono-num">
                          {isFolder ? 'Folder' : formatBytes(file.sizeBytes)}
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => openMenuAt(e, file)}
                    className="p-1 rounded-full text-[#5F6368] hover:bg-white/70"
                    aria-label={`More options for ${file.name}`}
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </div>

                <div className="pt-2 border-t border-[#E1E3E1] flex items-center justify-between gap-2 text-xs text-[#444746]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: file.accountColor }}
                    />
                    <span className="truncate">{file.accountLabel || file.accountEmail}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleStar(file);
                      }}
                      className={`p-1 rounded-full ${
                        file.starred ? 'text-[#F4B400]' : 'text-[#5F6368]/60 hover:text-[#F4B400]'
                      }`}
                      aria-label={file.starred ? 'Remove star' : 'Star file'}
                    >
                      <Star className={`h-3.5 w-3.5 ${file.starred ? 'fill-[#F4B400]' : ''}`} />
                    </button>
                    {!isFolder && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDownloadFile(file);
                        }}
                        className="p-1 rounded-full hover:bg-white/70 hover:text-[#0B57D0]"
                        aria-label={`Download ${file.name}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      </div>

      {pagination && pagination.total > 0 && (
        <div className="pt-3 mt-2 border-t border-[#E1E3E1] flex items-center justify-between gap-4 text-xs text-[#444746] shrink-0">
          <div className="font-mono-num">
            Page {pagination.page} of {pagination.totalPages} · {pagination.total} items
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onPageChange(pagination.page - 1)}
              disabled={pagination.page <= 1}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#747775]/40 rounded-full hover:bg-[#F0F4F9] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => onPageChange(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#747775]/40 rounded-full hover:bg-[#F0F4F9] disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Google Drive Context / More Options Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-52 rounded-xl bg-white py-1.5 shadow-xl border border-slate-200/90 text-sm text-[#1F1F1F]"
        >
          <button
            type="button"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              if (target.fileCategory === 'folder') {
                onNavigateFolder(target);
              } else {
                onPreviewFile(target);
              }
            }}
            className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#F0F4F9] text-left"
          >
            <FolderOpen className="h-4 w-4 text-[#444746]" />
            <span>{contextMenu.file.fileCategory === 'folder' ? 'Open folder' : 'Preview'}</span>
          </button>

          {contextMenu.file.fileCategory !== 'folder' && (
            <button
              type="button"
              onClick={() => {
                const target = contextMenu.file;
                setContextMenu(null);
                onDownloadFile(target);
              }}
              className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#F0F4F9] text-left"
            >
              <Download className="h-4 w-4 text-[#444746]" />
              <span>Download</span>
            </button>
          )}

          {onRenameFile && (
            <button
              type="button"
              onClick={() => {
                const target = contextMenu.file;
                setContextMenu(null);
                setRenameTarget(target);
                setRenameValue(target.name);
              }}
              className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#F0F4F9] text-left"
            >
              <Pencil className="h-4 w-4 text-[#444746]" />
              <span>Rename</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              onPreviewFile(target);
            }}
            className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#F0F4F9] text-left"
          >
            <Share2 className="h-4 w-4 text-[#444746]" />
            <span>Share &amp; details</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              onToggleStar(target);
            }}
            className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#F0F4F9] text-left"
          >
            <Star
              className={`h-4 w-4 ${
                contextMenu.file.starred ? 'text-[#F4B400] fill-[#F4B400]' : 'text-[#444746]'
              }`}
            />
            <span>{contextMenu.file.starred ? 'Remove from Starred' : 'Add to Starred'}</span>
          </button>

          {contextMenu.file.webViewLink && (
            <a
              href={contextMenu.file.webViewLink}
              target="_blank"
              rel="noreferrer"
              onClick={() => setContextMenu(null)}
              className="w-full flex items-center gap-3 px-4 py-2 hover:bg-[#F0F4F9] text-left"
            >
              <ExternalLink className="h-4 w-4 text-[#444746]" />
              <span>Open in Google Drive</span>
            </a>
          )}

          {contextMenu.file.fileCategory === 'folder' && onChangeColor && (
            <div className="px-4 py-2 border-t border-[#E1E3E1] mt-1">
              <div className="text-[11px] font-medium text-[#5F6368] mb-2">Folder color</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const target = contextMenu.file;
                    setContextMenu(null);
                    void onChangeColor(target, null);
                  }}
                  title="Default"
                  aria-label="Default folder color"
                  className={`h-5 w-5 rounded-full bg-[#5F6368] border-2 transition-transform hover:scale-110 ${
                    !contextMenu.file.folderColor ? 'border-slate-900 ring-1 ring-slate-400' : 'border-transparent'
                  }`}
                />
                {FOLDER_COLORS.map((c) => {
                  const active = contextMenu.file.folderColor?.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => {
                        const target = contextMenu.file;
                        setContextMenu(null);
                        void onChangeColor(target, c.hex);
                      }}
                      title={c.label}
                      aria-label={`Set folder color ${c.label}`}
                      className={`h-5 w-5 rounded-full border-2 transition-transform hover:scale-110 ${
                        active ? 'border-slate-900 ring-1 ring-slate-400' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  );
                })}
              </div>
            </div>
          )}

          <div className="my-1 border-t border-[#E1E3E1]" />

          <button
            type="button"
            onClick={() => {
              const target = contextMenu.file;
              setContextMenu(null);
              onRequestDelete(target);
            }}
            className="w-full flex items-center gap-3 px-4 py-2 text-[#B3261E] hover:bg-[#FCE8E6] text-left"
          >
            <Trash2 className="h-4 w-4" />
            <span>Move to trash</span>
          </button>
        </div>
      )}

      {/* Google Drive Rename Dialog */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={submitRename}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-medium text-[#1F1F1F]">Rename</h3>
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-[#747775] rounded-lg text-[#1F1F1F] focus:outline-none focus:border-[#0B57D0] focus:ring-2 focus:ring-[#0B57D0]/20"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-4 py-2 text-xs font-medium text-[#0B57D0] hover:bg-[#E8F0FE] rounded-full"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={renaming || !renameValue.trim()}
                className="px-5 py-2 text-xs font-medium text-white bg-[#0B57D0] hover:bg-[#0842A0] rounded-full disabled:opacity-50"
              >
                {renaming ? 'Saving...' : 'OK'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};

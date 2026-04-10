'use client';

import { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Upload, X, FileText, AlertCircle } from 'lucide-react';
import { cn, formatBytes } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { uploadDocuments } from '@/lib/api';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';

const ACCEPTED_TYPES = {
  'application/pdf': ['.pdf'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'text/plain': ['.txt'],
  'text/csv': ['.csv'],
  'application/json': ['.json'],
};

export function UploadDropzone() {
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const router = useRouter();

  const onDrop = useCallback((accepted: File[]) => {
    setFiles((prev) => {
      const existing = new Set(prev.map((f) => f.name));
      return [...prev, ...accepted.filter((f) => !existing.has(f.name))];
    });
  }, []);

  const { getRootProps, getInputProps, isDragActive, fileRejections } = useDropzone({
    onDrop,
    accept: ACCEPTED_TYPES,
    maxSize: 50 * 1024 * 1024,
    multiple: true,
  });

  const removeFile = (name: string) => setFiles((prev) => prev.filter((f) => f.name !== name));

  const handleUpload = async () => {
    if (!files.length) return;
    setUploading(true);
    try {
      const docs = await uploadDocuments(files);
      toast.success(`${docs.length} document${docs.length > 1 ? 's' : ''} queued for processing`);
      setFiles([]);
      router.push('/dashboard');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Drop zone */}
      <div
        {...getRootProps()}
        className={cn(
          'relative border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all duration-200',
          'hover:border-indigo-500/60 hover:bg-indigo-500/3',
          isDragActive
            ? 'border-indigo-500 bg-indigo-500/8 scale-[1.01]'
            : 'border-zinc-700 bg-zinc-900/40'
        )}
      >
        <input {...getInputProps()} />
        <div className="flex flex-col items-center gap-4">
          <div className={cn(
            'w-16 h-16 rounded-2xl flex items-center justify-center transition-colors',
            isDragActive ? 'bg-indigo-500/20' : 'bg-zinc-800'
          )}>
            <Upload className={cn('w-7 h-7 transition-colors', isDragActive ? 'text-indigo-400' : 'text-zinc-500')} />
          </div>
          <div>
            <p className="text-zinc-200 font-medium">
              {isDragActive ? 'Drop files here' : 'Drag & drop documents'}
            </p>
            <p className="text-zinc-500 text-sm mt-1">
              or <span className="text-indigo-400 hover:text-indigo-300 cursor-pointer">browse files</span>
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {['PDF', 'DOCX', 'DOC', 'TXT', 'CSV', 'JSON'].map((ext) => (
              <span key={ext} className="px-2 py-0.5 bg-zinc-800 rounded text-xs text-zinc-500 font-mono">
                .{ext.toLowerCase()}
              </span>
            ))}
          </div>
          <p className="text-xs text-zinc-600">Maximum file size: 50 MB</p>
        </div>
      </div>

      {/* Rejections */}
      {fileRejections.length > 0 && (
        <div className="flex items-start gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-400">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div>
            {fileRejections.map(({ file, errors }) => (
              <p key={file.name}>{file.name}: {errors.map((e) => e.message).join(', ')}</p>
            ))}
          </div>
        </div>
      )}

      {/* File list */}
      {files.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-zinc-400">{files.length} file{files.length > 1 ? 's' : ''} selected</p>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {files.map((file) => (
              <div
                key={file.name}
                className="flex items-center justify-between gap-3 p-3 bg-zinc-900 border border-zinc-800 rounded-xl"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center flex-shrink-0">
                    <FileText className="w-4 h-4 text-zinc-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm text-zinc-200 truncate">{file.name}</p>
                    <p className="text-xs text-zinc-500">{formatBytes(file.size)}</p>
                  </div>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); removeFile(file.name); }}
                  className="text-zinc-600 hover:text-zinc-400 transition-colors p-1 flex-shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Upload button */}
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        onClick={handleUpload}
        disabled={files.length === 0}
        loading={uploading}
      >
        {uploading ? 'Uploading & Queuing...' : `Upload ${files.length > 0 ? `${files.length} ` : ''}Document${files.length !== 1 ? 's' : ''}`}
      </Button>
    </div>
  );
}

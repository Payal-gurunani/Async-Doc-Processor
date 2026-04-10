import { UploadDropzone } from '@/components/ui/UploadDropzone';
import { Upload, Zap, Shield, BarChart3 } from 'lucide-react';

const features = [
  { icon: Zap, title: 'Async Processing', desc: 'Documents processed in background via Celery workers — no waiting.' },
  { icon: BarChart3, title: 'Live Progress', desc: 'Real-time progress tracking via Redis Pub/Sub & WebSockets.' },
  { icon: Shield, title: 'Multi-Stage Pipeline', desc: 'Parse → Extract → Complete with granular stage reporting.' },
];

export default function UploadPage() {
  return (
    <div className="max-w-2xl mx-auto space-y-8">
      {/* Header */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-indigo-400 text-sm font-medium">
          <Upload className="w-4 h-4" />
          <span>Upload Documents</span>
        </div>
        <h1 className="text-2xl font-bold text-zinc-100">Add documents to the queue</h1>
        <p className="text-zinc-400 text-sm">
          Upload one or more documents. Each file is immediately queued for async background processing.
        </p>
      </div>

      {/* Dropzone card */}
      <div className="card">
        <UploadDropzone />
      </div>

      {/* Feature hints */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {features.map(({ icon: Icon, title, desc }) => (
          <div key={title} className="card-sm space-y-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center">
              <Icon className="w-4 h-4 text-indigo-400" />
            </div>
            <p className="text-sm font-medium text-zinc-200">{title}</p>
            <p className="text-xs text-zinc-500 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

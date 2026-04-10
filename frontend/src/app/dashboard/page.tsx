'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { DocumentTable } from '@/components/ui/DocumentTable';
import { useProgressWebSocket } from '@/hooks/useProgressWebSocket';
import { listDocuments, getExportUrl } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Upload, Download, Activity, CheckCircle2, XCircle, FileText } from 'lucide-react';
import type { ProgressEvent } from '@/types';
import toast from 'react-hot-toast';

interface Stats {
  total: number;
  queued: number;
  processing: number;
  completed: number;
  failed: number;
}

function StatCard({ label, value, icon: Icon, color }: { label: string; value: number; icon: React.ElementType; color: string }) {
  return (
    <div className="card-sm flex items-center gap-4">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-2xl font-bold text-zinc-100 tabular-nums">{value}</p>
        <p className="text-xs text-zinc-500">{label}</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats>({ total: 0, queued: 0, processing: 0, completed: 0, failed: 0 });
  const [activeJobs, setActiveJobs] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchStats = useCallback(async () => {
    try {
      const [all, processing, completed, failed, queued] = await Promise.all([
        listDocuments({ page_size: 1 }),
        listDocuments({ page_size: 1, status: 'processing' }),
        listDocuments({ page_size: 1, status: 'completed' }),
        listDocuments({ page_size: 1, status: 'failed' }),
        listDocuments({ page_size: 1, status: 'queued' }),
      ]);
      setStats({
        total: all.total,
        processing: processing.total,
        completed: completed.total,
        failed: failed.total,
        queued: queued.total,
      });
      setActiveJobs(processing.total + queued.total);
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // Upload function
  const handleUpload = async (file: File) => {
    const formData = new FormData();
    formData.append("files", file);

    try {
      const res = await fetch("http://localhost:8000/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      console.log(data);
      toast.success("File uploaded successfully!");
      fetchStats();
    } catch (err) {
      console.error(err);
      toast.error("Upload failed.");
    }
  };

  // Trigger hidden file input click
  const handleButtonClick = () => {
    fileInputRef.current?.click();
  };

  // Handle file selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      handleUpload(e.target.files[0]);
    }
  };

  // Listen to live events to update stats
  const handleEvent = useCallback((event: ProgressEvent) => {
    if (event.status === 'completed' || event.status === 'failed') {
      fetchStats();
    }
  }, [fetchStats]);

  useProgressWebSocket({ onEvent: handleEvent, enabled: true });

  const handleExport = (format: 'json' | 'csv') => {
    window.open(getExportUrl(format), '_blank');
    toast.success(`Exporting finalized documents as ${format.toUpperCase()}`);
  };

  return (
    <div className="space-y-6">
      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        style={{ display: "none" }}
        onChange={handleFileChange}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold text-zinc-100">Dashboard</h1>
            {activeJobs > 0 && (
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 bg-indigo-500/10 border border-indigo-500/20 rounded-full text-xs text-indigo-400 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                {activeJobs} active
              </span>
            )}
          </div>
          <p className="text-zinc-500 text-sm">Monitor and manage document processing jobs</p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => handleExport('csv')}>
            <Download className="w-3.5 h-3.5" /> CSV
          </Button>
          <Button variant="ghost" size="sm" onClick={() => handleExport('json')}>
            <Download className="w-3.5 h-3.5" /> JSON
          </Button>
          <Button variant="primary" size="sm" onClick={handleButtonClick}>
            <Upload className="w-3.5 h-3.5" /> Upload
          </Button>
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total Documents" value={stats.total} icon={FileText} color="bg-zinc-800 text-zinc-400" />
        <StatCard label="Processing" value={stats.processing + stats.queued} icon={Activity} color="bg-indigo-500/10 text-indigo-400" />
        <StatCard label="Completed" value={stats.completed} icon={CheckCircle2} color="bg-emerald-500/10 text-emerald-400" />
        <StatCard label="Failed" value={stats.failed} icon={XCircle} color="bg-red-500/10 text-red-400" />
      </div>

      {/* Table */}
      <div className="card">
        <div className="flex items-center justify-between mb-5">
          <h2 className="section-title">Documents</h2>
        </div>
        <DocumentTable />
      </div>
    </div>
  );
}
import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { StorageAnalyticsResponse } from '../lib/api.ts';
import { formatBytes, formatCategoryLabel } from '../lib/format.ts';

interface StorageAnalyticsProps {
  analytics: StorageAnalyticsResponse | undefined;
  isLoading: boolean;
}

const CATEGORY_COLORS: Record<string, string> = {
  document: '#2563EB',
  spreadsheet: '#059669',
  presentation: '#D97706',
  pdf: '#DC2626',
  image: '#0284C7',
  video: '#4F46E5',
  audio: '#0D9488',
  archive: '#64748B',
  folder: '#94A3B8',
  other: '#CBD5E1',
};

export const StorageAnalytics: React.FC<StorageAnalyticsProps> = ({ analytics, isLoading }) => {
  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-white border border-slate-200 p-5 animate-pulse">
              <div className="h-3.5 w-28 bg-slate-200 rounded" />
              <div className="mt-4 h-7 w-24 bg-slate-200 rounded" />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
          <div className="h-72 rounded-xl bg-white border border-slate-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!analytics) return null;

  const { aggregate, perAccount, totalFilesIndexed, categoryBreakdown } = analytics;
  const overallUtilPct =
    aggregate.totalCapacityBytes > 0
      ? Math.round((aggregate.totalUsedBytes / aggregate.totalCapacityBytes) * 1000) / 10
      : 0;

  const accountChartData = perAccount.map((acc) => ({
    name: acc.label || acc.email.split('@')[0],
    email: acc.email,
    usedGB: Number((acc.quotaUsageBytes / 1024 ** 3).toFixed(2)),
    freeGB: acc.isUnlimitedQuota ? 0 : Number((acc.availableBytes / 1024 ** 3).toFixed(2)),
  }));

  const categoryChartData = categoryBreakdown
    .filter((c) => c.category !== 'folder' && c.bytes > 0)
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 6)
    .map((c) => ({
      name: formatCategoryLabel(c.category),
      key: c.category,
      bytes: c.bytes,
      count: c.count,
      valueGB: Number((c.bytes / 1024 ** 3).toFixed(3)),
    }));

  return (
    <section className="space-y-6" aria-label="Aggregate Storage Analytics">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Aggregate Capacity</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-slate-900">
            {aggregate.hasUnlimitedAccount && aggregate.totalCapacityBytes === 0
              ? 'Workspace Unlimited'
              : formatBytes(aggregate.totalCapacityBytes)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {aggregate.connectedCount} active · {aggregate.accountCount} linked accounts
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Total Used Storage</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-slate-900">
            {formatBytes(aggregate.totalUsedBytes)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {overallUtilPct}% utilized · {formatBytes(aggregate.totalInTrashBytes)} in trash
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Available Headroom</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-blue-600">
            {aggregate.hasUnlimitedAccount && aggregate.totalAvailableBytes === 0
              ? 'Unlimited'
              : formatBytes(aggregate.totalAvailableBytes)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Sum of independent per-account free quotas
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Indexed Files & Folders</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-slate-900">
            {totalFilesIndexed.toLocaleString()}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Synced across connected Google Drives
          </div>
        </div>
      </div>

      {perAccount.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl bg-white border border-slate-200 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Account-Wise Storage Distribution (GB)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Separate Google Drive quotas remain isolated per account for accurate upload routing.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
                  Used
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-slate-200" />
                  Available
                </span>
              </div>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={accountChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} unit=" GB" />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      `${Number(value)} GB`,
                      name === 'usedGB' ? 'Used' : 'Available',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="usedGB" stackId="quota" fill="#2563EB" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="freeGB" stackId="quota" fill="#E2E8F0" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-5">
            <h2 className="text-sm font-semibold text-slate-900">Storage by File Type</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Indexed non-folder file footprint across drives
            </p>
            {categoryChartData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-xs text-slate-400">
                No file size footprint indexed yet
              </div>
            ) : (
              <div className="space-y-4">
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryChartData}
                        dataKey="bytes"
                        nameKey="name"
                        innerRadius={42}
                        outerRadius={68}
                        paddingAngle={2}
                      >
                        {categoryChartData.map((entry) => (
                          <Cell
                            key={entry.key}
                            fill={CATEGORY_COLORS[entry.key] || CATEGORY_COLORS.other}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: unknown) => [formatBytes(Number(value)), 'Footprint']}
                        contentStyle={{
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1.5">
                  {categoryChartData.map((item) => (
                    <div key={item.key} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-slate-700">
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{ backgroundColor: CATEGORY_COLORS[item.key] || '#CBD5E1' }}
                        />
                        <span>{item.name}</span>
                        <span className="text-slate-400">· {item.count}</span>
                      </div>
                      <span className="font-mono-num text-slate-900 font-medium">
                        {formatBytes(item.bytes)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

import React, { useState } from 'react';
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
  const [chartMode, setChartMode] = useState<'used' | 'percent' | 'quota'>('used');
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
      ? Math.round((aggregate.totalUsedBytes / aggregate.totalCapacityBytes) * 10000) / 100
      : 0;
  const totalAvailableGB = (aggregate.totalAvailableBytes / 1024 ** 3).toFixed(1);
  const totalCapacityGB = (aggregate.totalCapacityBytes / 1024 ** 3).toFixed(1);

  const accountChartData = perAccount.map((acc) => {
    const shortEmail = acc.email.split('@')[0];
    const displayName =
      acc.label && acc.label !== 'Personal Gmail' ? acc.label : shortEmail;
    return {
      name: displayName,
      email: acc.email,
      usedGB: Number((acc.quotaUsageBytes / 1024 ** 3).toFixed(2)),
      freeGB: acc.isUnlimitedQuota ? 0 : Number((acc.availableBytes / 1024 ** 3).toFixed(2)),
      usedPct: acc.utilizationPercent,
      freePct: acc.isUnlimitedQuota ? 0 : Number((100 - acc.utilizationPercent).toFixed(1)),
      colorTag: acc.colorTag,
    };
  });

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
              : formatBytes(aggregate.totalCapacityBytes, 2)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {aggregate.totalCapacityBytes >= 1024 ** 4 ? `${Number(totalCapacityGB).toLocaleString()} GB · ` : ''}
            {aggregate.connectedCount} active · {aggregate.accountCount} linked
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Total Used Storage</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-slate-900">
            {formatBytes(aggregate.totalUsedBytes, 2)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {overallUtilPct}% utilized · {formatBytes(aggregate.totalInTrashBytes, 2)} in trash
          </div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-5">
          <div className="text-xs font-medium text-slate-500">Available Headroom</div>
          <div className="mt-2 font-mono-num text-2xl font-semibold text-blue-600">
            {aggregate.hasUnlimitedAccount && aggregate.totalAvailableBytes === 0
              ? 'Unlimited'
              : formatBytes(aggregate.totalAvailableBytes, 2)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            {aggregate.totalAvailableBytes >= 1024 ** 4
              ? `${Number(totalAvailableGB).toLocaleString()} GB free across ${aggregate.accountCount} accounts`
              : 'Sum of independent per-account free quotas'}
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
              <div className="flex items-center gap-3">
                <div className="inline-flex rounded-lg bg-[#F0F4F9] p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => setChartMode('used')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      chartMode === 'used'
                        ? 'bg-white text-[#1F1F1F] shadow-xs'
                        : 'text-[#444746] hover:text-[#1F1F1F]'
                    }`}
                  >
                    Used (GB)
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('percent')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      chartMode === 'percent'
                        ? 'bg-white text-[#1F1F1F] shadow-xs'
                        : 'text-[#444746] hover:text-[#1F1F1F]'
                    }`}
                  >
                    Usage %
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode('quota')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${
                      chartMode === 'quota'
                        ? 'bg-white text-[#1F1F1F] shadow-xs'
                        : 'text-[#444746] hover:text-[#1F1F1F]'
                    }`}
                  >
                    Total Quota
                  </button>
                </div>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={accountChartData} margin={{ top: 14, right: 12, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} interval={0} />
                  <YAxis
                    width={60}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    domain={chartMode === 'percent' ? [0, 100] : [0, 'auto']}
                    tickFormatter={(v: number) =>
                      chartMode === 'percent'
                        ? `${v}%`
                        : v >= 1024
                        ? `${(v / 1024).toFixed(1)} TB`
                        : `${v} GB`
                    }
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => {
                      const num = Number(value);
                      if (name === 'usedPct') return [`${num}%`, 'Used'];
                      return [`${num.toLocaleString()} GB`, name === 'usedGB' ? 'Used' : 'Available'];
                    }}
                    labelFormatter={(label, payload) => {
                      const email = payload?.[0]?.payload?.email;
                      return email ? `${label} (${email})` : String(label);
                    }}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                      color: '#0f172a',
                    }}
                    itemStyle={{ color: '#0f172a' }}
                  />
                  {chartMode === 'percent' ? (
                    <Bar dataKey="usedPct" radius={[6, 6, 0, 0]} minPointSize={4}>
                      {accountChartData.map((entry) => (
                        <Cell key={entry.email} fill={entry.colorTag} />
                      ))}
                    </Bar>
                  ) : (
                    <>
                      <Bar
                        dataKey="usedGB"
                        stackId={chartMode === 'quota' ? 'quota' : undefined}
                        fill="#2563EB"
                        radius={chartMode === 'used' ? [6, 6, 0, 0] : [0, 0, 0, 0]}
                        minPointSize={4}
                      >
                        {chartMode === 'used' &&
                          accountChartData.map((entry) => (
                            <Cell key={entry.email} fill={entry.colorTag} />
                          ))}
                      </Bar>
                      {chartMode === 'quota' && (
                        <Bar
                          dataKey="freeGB"
                          stackId="quota"
                          fill="#CBD5E1"
                          radius={[6, 6, 0, 0]}
                          minPointSize={4}
                        />
                      )}
                    </>
                  )}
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

export interface AccountQuotaSummary {
  accountId: number;
  email: string;
  label: string | null;
  accountType: string;
  colorTag: string;
  status: string;
  isUnlimitedQuota: boolean;
  quotaLimitBytes: number;
  quotaUsageBytes: number;
  quotaUsageInDriveBytes: number;
  quotaUsageInTrashBytes: number;
  availableBytes: number;
  utilizationPercent: number;
}

export interface AllocationRecommendation {
  recommendedAccountId: number | null;
  reason: string;
  candidates: Array<{
    accountId: number;
    email: string;
    label: string | null;
    accountType: string;
    colorTag: string;
    availableBytes: number;
    utilizationPercent: number;
    eligible: boolean;
    disqualificationReason?: string;
  }>;
}

export function computeAccountQuotaMetrics(accounts: Array<{
  id: number;
  email: string;
  label: string | null;
  accountType: string;
  colorTag: string;
  status: string;
  isUnlimitedQuota: boolean;
  quotaLimitBytes: number;
  quotaUsageBytes: number;
  quotaUsageInDriveBytes: number;
  quotaUsageInTrashBytes: number;
}>): {
  aggregate: {
    totalCapacityBytes: number;
    totalUsedBytes: number;
    totalAvailableBytes: number;
    totalInDriveBytes: number;
    totalInTrashBytes: number;
    hasUnlimitedAccount: boolean;
    accountCount: number;
    connectedCount: number;
  };
  perAccount: AccountQuotaSummary[];
} {
  let totalCapacityBytes = 0;
  let totalUsedBytes = 0;
  let totalAvailableBytes = 0;
  let totalInDriveBytes = 0;
  let totalInTrashBytes = 0;
  let hasUnlimitedAccount = false;
  let connectedCount = 0;

  const perAccount: AccountQuotaSummary[] = accounts.map((acc) => {
    if (acc.status === 'connected') connectedCount += 1;
    if (acc.isUnlimitedQuota) hasUnlimitedAccount = true;

    const limit = acc.isUnlimitedQuota ? 0 : Math.max(0, Number(acc.quotaLimitBytes || 0));
    const usage = Math.max(0, Number(acc.quotaUsageBytes || 0));
    const available = acc.isUnlimitedQuota ? Number.MAX_SAFE_INTEGER : Math.max(0, limit - usage);
    const utilizationPercent =
      acc.isUnlimitedQuota || limit === 0
        ? 0
        : Math.min(100, Math.round((usage / limit) * 1000) / 10);

    if (!acc.isUnlimitedQuota) {
      totalCapacityBytes += limit;
      totalAvailableBytes += available;
    }
    totalUsedBytes += usage;
    totalInDriveBytes += Math.max(0, Number(acc.quotaUsageInDriveBytes || 0));
    totalInTrashBytes += Math.max(0, Number(acc.quotaUsageInTrashBytes || 0));

    return {
      accountId: acc.id,
      email: acc.email,
      label: acc.label,
      accountType: acc.accountType,
      colorTag: acc.colorTag,
      status: acc.status,
      isUnlimitedQuota: acc.isUnlimitedQuota,
      quotaLimitBytes: limit,
      quotaUsageBytes: usage,
      quotaUsageInDriveBytes: Math.max(0, Number(acc.quotaUsageInDriveBytes || 0)),
      quotaUsageInTrashBytes: Math.max(0, Number(acc.quotaUsageInTrashBytes || 0)),
      availableBytes: acc.isUnlimitedQuota ? 0 : available,
      utilizationPercent,
    };
  });

  return {
    aggregate: {
      totalCapacityBytes,
      totalUsedBytes,
      totalAvailableBytes,
      totalInDriveBytes,
      totalInTrashBytes,
      hasUnlimitedAccount,
      accountCount: accounts.length,
      connectedCount,
    },
    perAccount,
  };
}

export function recommendUploadDestination(
  accounts: Array<{
    id: number;
    email: string;
    label: string | null;
    accountType: string;
    colorTag: string;
    status: string;
    isUnlimitedQuota: boolean;
    quotaLimitBytes: number;
    quotaUsageBytes: number;
  }>,
  fileSizeBytes: number
): AllocationRecommendation {
  const safeSize = Math.max(0, fileSizeBytes);
  const safetyBuffer = Math.ceil(safeSize * 1.05);

  const candidates = accounts.map((acc) => {
    const limit = Math.max(0, Number(acc.quotaLimitBytes || 0));
    const usage = Math.max(0, Number(acc.quotaUsageBytes || 0));
    const availableBytes = acc.isUnlimitedQuota ? Number.MAX_SAFE_INTEGER : Math.max(0, limit - usage);
    const utilizationPercent =
      acc.isUnlimitedQuota || limit === 0
        ? 0
        : Math.min(100, Math.round((usage / limit) * 1000) / 10);

    let eligible = true;
    let disqualificationReason: string | undefined;

    if (acc.status !== 'connected') {
      eligible = false;
      disqualificationReason = 'Account session needs reconnection before upload';
    } else if (!acc.isUnlimitedQuota && availableBytes < safetyBuffer) {
      eligible = false;
      disqualificationReason = 'Insufficient free quota in this Google account';
    }

    return {
      accountId: acc.id,
      email: acc.email,
      label: acc.label,
      accountType: acc.accountType,
      colorTag: acc.colorTag,
      availableBytes: acc.isUnlimitedQuota ? Number.MAX_SAFE_INTEGER : availableBytes,
      utilizationPercent,
      eligible,
      disqualificationReason,
    };
  });

  const eligibleCandidates = candidates.filter((c) => c.eligible);
  eligibleCandidates.sort((a, b) => {
    if (a.utilizationPercent !== b.utilizationPercent) {
      return a.utilizationPercent - b.utilizationPercent;
    }
    return b.availableBytes - a.availableBytes;
  });

  const best = eligibleCandidates[0];
  if (!best) {
    return {
      recommendedAccountId: null,
      reason:
        accounts.length === 0
          ? 'Connect at least one Google Drive account to upload files.'
          : 'No single connected account currently has enough active quota or an active session for this file.',
      candidates,
    };
  }

  return {
    recommendedAccountId: best.accountId,
    reason: `Lowest storage utilization (${best.utilizationPercent}%) with ample independent quota headroom.`,
    candidates,
  };
}

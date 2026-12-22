import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Loader2,
  Nfc,
  QrCode,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/supabase';
import {
  safeHref,
  type DepositItem,
  type PaymentMethod,
  type TransactionItem,
  type UserProfile,
  type WithdrawalItem,
} from '../types';
import { SuccessPopup, type PopupState } from './SuccessPopup';

interface WalletViewProps {
  user: UserProfile | null;
  initialSubTab?: 'history' | 'deposit' | 'withdraw';
  onRequireAuth: () => void;
  onRefresh: () => void;
}

export function WalletView({ user, initialSubTab, onRequireAuth, onRefresh }: WalletViewProps) {
  const [subTab, setSubTab] = useState<'history' | 'deposit' | 'withdraw'>(initialSubTab || 'history');
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [deposits, setDeposits] = useState<DepositItem[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalItem[]>([]);
  const [pendingEarnings, setPendingEarnings] = useState<number>(user?.pendingEarnings ?? 0);
  const [minHonorWithdraw, setMinHonorWithdraw] = useState(60);

  const [selectedDepMethodId, setSelectedDepMethodId] = useState<number>(0);
  const [depAmount, setDepAmount] = useState('10');
  const [depTxId, setDepTxId] = useState('');
  const [depProofUrl, setDepProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);

  const [selectedWdMethodId, setSelectedWdMethodId] = useState<number>(0);
  const [wdAmount, setWdAmount] = useState('10');
  const [wdAddress, setWdAddress] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [popup, setPopup] = useState<PopupState | null>(null);

  const loadWalletData = async () => {
    try {
      const mRes = await fetch('/api/payment-methods');
      const mData = await mRes.json();
      if (Array.isArray(mData.paymentMethods)) {
        setMethods(mData.paymentMethods);
        if (!selectedDepMethodId && mData.paymentMethods[0]) {
          setSelectedDepMethodId(mData.paymentMethods[0].id);
        }
        if (!selectedWdMethodId && mData.paymentMethods[0]) {
          setSelectedWdMethodId(mData.paymentMethods[0].id);
        }
      }
      if (user) {
        const wRes = await authFetch('/api/wallet');
        const wData = await wRes.json();
        if (Array.isArray(wData.transactions)) setTransactions(wData.transactions);
        if (Array.isArray(wData.deposits)) setDeposits(wData.deposits);
        if (Array.isArray(wData.withdrawals)) setWithdrawals(wData.withdrawals);
        if (typeof wData.pendingEarnings === 'number') {
          setPendingEarnings(wData.pendingEarnings);
        }
        if (typeof wData.minHonorScoreForWithdraw === 'number') {
          setMinHonorWithdraw(wData.minHonorScoreForWithdraw);
        }
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadWalletData();
  }, [user]);

  const activeDepMethod = methods.find((m) => m.id === selectedDepMethodId) || methods[0];
  const activeWdMethod = methods.find((m) => m.id === selectedWdMethodId) || methods[0];

  const handleUploadDepositProof = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploadingProof(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authFetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Upload failed.');
        return;
      }
      setDepProofUrl(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmitDeposit = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await authFetch('/api/deposits', {
        method: 'POST',
        body: JSON.stringify({
          paymentMethodId: activeDepMethod?.id,
          amount: Number(depAmount),
          transactionId: depTxId,
          proofUrl: depProofUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Deposit submission failed.');
        setPopup({ variant: 'error', title: 'Deposit Hoy Nai', message: data.error || 'Deposit submission failed.' });
        return;
      }
      setSuccess('Deposit submitted! Pending finance team verification.');
      setPopup({
        variant: 'success',
        title: 'Balance Add Request Successful! 🎉',
        message: 'Deposit submit hoyeche. Finance team verify korlei balance tomar wallet e add hoye jabe.',
        amount: `$${Number(depAmount).toFixed(2)} USD`,
      });
      setDepTxId('');
      setDepProofUrl('');
      await loadWalletData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deposit failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitWithdrawal = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await authFetch('/api/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          paymentMethodId: activeWdMethod?.id,
          amount: Number(wdAmount),
          destinationAddress: wdAddress,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Withdrawal failed.');
        setPopup({ variant: 'error', title: 'Withdraw Hoy Nai', message: data.error || 'Withdrawal failed.' });
        return;
      }
      setSuccess('Withdrawal request submitted and balance reserved.');
      setPopup({
        variant: 'success',
        title: 'Withdraw Successful! 🎉',
        message: 'Withdrawal request submit hoyeche ar balance reserved ache. Admin process korlei payment peye jaba.',
        amount: `$${Number(wdAmount).toFixed(2)} USD`,
      });
      setWdAddress('');
      onRefresh();
      await loadWalletData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Withdrawal failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="glass-panel rounded-2xl p-8 text-center space-y-4">
        <h2 className="text-xl font-bold text-white">Wallet & Payouts</h2>
        <p className="text-sm text-emerald-200/80">
          Sign in to manage deposits, withdrawals, and your verified reward ledger.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="min-h-[44px] px-6 rounded-xl gold-gradient-btn text-sm font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  const wdNumeric = Number(wdAmount) || 0;
  const wdFee = activeWdMethod ? (wdNumeric * activeWdMethod.feePercent) / 100 : 0;
  const wdNet = Math.max(0, wdNumeric - wdFee);

  const level =
    user.honorScore >= 90 ? '👑 Diamond' :
    user.honorScore >= 75 ? '💎 Platinum' :
    user.honorScore >= 50 ? '🥇 Gold' :
    user.honorScore >= 25 ? '🥈 Silver' : '🥉 Bronze';

  return (
    <div className="space-y-6">
      <SuccessPopup popup={popup} onClose={() => setPopup(null)} />
      {/* Premium bank-card style balance card */}
      <div className="relative overflow-hidden rounded-[1.75rem] p-5 sm:p-6 text-white shadow-2xl shadow-emerald-950/60 border border-[#F3D37A]/30 bg-gradient-to-br from-[#0b3d2a] via-[#06231a] to-black">
        <div className="pointer-events-none absolute -top-16 -right-10 w-56 h-56 rounded-full bg-[#D4AF37]/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-8 w-56 h-56 rounded-full bg-emerald-400/20 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.12] bg-[repeating-linear-gradient(115deg,transparent,transparent_14px,rgba(255,255,255,0.35)_15px)]" />
        <div className="relative">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] tracking-[0.25em] font-bold text-[#F3D37A]">SL GLOBAL TASKS</p>
              <p className="text-[10px] tracking-widest text-emerald-200/70 mt-0.5">PREMIUM WALLET</p>
            </div>
            <Nfc size={22} className="text-[#F3D37A] rotate-90" />
          </div>
          {/* Chip */}
          <div className="mt-5 w-12 h-9 rounded-md bg-gradient-to-br from-[#F3D37A] via-[#D4AF37] to-[#9a7b1e] relative shadow-inner">
            <div className="absolute inset-x-0 top-1/2 h-px bg-black/30" />
            <div className="absolute inset-y-0 left-1/3 w-px bg-black/30" />
            <div className="absolute inset-y-0 right-1/3 w-px bg-black/30" />
          </div>
          <p className="mt-5 text-[11px] tracking-widest text-emerald-200/70">AVAILABLE BALANCE</p>
          <p className="font-mono-num text-4xl font-extrabold mt-1 text-white drop-shadow">
            ${Number(user.walletBalance).toFixed(2)}
          </p>
          <p className="font-mono-num text-sm tracking-[0.2em] text-emerald-100/80 mt-3">
            •••• •••• •••• {String(user.id).padStart(4, '0').slice(-4)}
          </p>
          <div className="flex items-end justify-between mt-4 gap-3">
            <div className="min-w-0">
              <p className="text-[10px] tracking-widest text-emerald-200/60">CARD HOLDER</p>
              <p className="text-sm font-bold uppercase truncate">{user.displayName}</p>
              {user.telegramUsername && (
                <p className="text-[11px] text-emerald-200/70 truncate">@{user.telegramUsername}</p>
              )}
            </div>
            <div className="text-right shrink-0">
              <p className="text-[10px] tracking-widest text-emerald-200/60">LEVEL</p>
              <p className="text-sm font-bold text-[#F3D37A]">{level}</p>
              <p className="text-[11px] text-emerald-200/70">Honor {user.honorScore}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Wallet & Treasury</h1>
          <p className="text-xs text-emerald-300/75">
            Backend-validated ledger across mobile banking, crypto, and bank rails.
          </p>
        </div>

        <div className="flex items-center p-1 rounded-xl bg-[#0B1F17] border border-emerald-500/20 self-start">
          {[
            { id: 'history', label: 'History' },
            { id: 'deposit', label: 'Deposit' },
            { id: 'withdraw', label: 'Withdraw' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSubTab(item.id as 'history' | 'deposit' | 'withdraw');
                setError('');
                setSuccess('');
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                subTab === item.id
                  ? 'bg-[#D4AF37] text-[#06130E]'
                  : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-emerald-300/75">Available Balance (USD)</p>
          <p className="font-mono-num text-2xl font-bold text-[#F3D37A] mt-1">
            ${Number(user.walletBalance).toFixed(2)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-emerald-300/75">Pending Earnings (USD)</p>
          <p className="font-mono-num text-2xl font-bold text-amber-200 mt-1">
            ${Number(pendingEarnings).toFixed(2)}
          </p>
          <p className="text-[11px] text-emerald-300/60 mt-0.5">
            Today: +${Number(user.todayEarnings).toFixed(2)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-emerald-300/75">Total Earnings (USD)</p>
          <p className="font-mono-num text-2xl font-bold text-emerald-300 mt-1">
            ${Number(user.totalEarnings).toFixed(2)}
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-emerald-300/75">Campaign Escrow (USD)</p>
          <p className="font-mono-num text-2xl font-bold text-emerald-100 mt-1">
            ${Number(user.reservedBalance).toFixed(2)}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-red-400/35 bg-red-950/40 text-red-200 text-xs flex items-start gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-300" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl border border-emerald-400/35 bg-emerald-950/40 text-emerald-200 text-xs">
          {success}
        </div>
      )}

      {subTab === 'history' && (
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-white">Transaction & Reward History</h2>
          {transactions.length === 0 ? (
            <p className="text-xs text-emerald-300/75 py-4 text-center">
              No wallet transactions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-emerald-500/10">
              {transactions.map((tx) => (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        tx.amount >= 0
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-[#F3D37A]'
                      }`}
                    >
                      {tx.amount >= 0 ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{tx.description}</p>
                      <p className="text-[11px] text-emerald-300/70">
                        {tx.type.replace('_', ' ')} ·{' '}
                        {new Date(tx.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono-num text-sm font-bold ${
                        tx.amount >= 0 ? 'text-emerald-300' : 'text-[#F3D37A]'
                      }`}
                    >
                      {tx.amount >= 0 ? '+' : ''}${Number(tx.amount).toFixed(2)}
                    </p>
                    <p className="font-mono-num text-[11px] text-emerald-300/60">
                      Bal ${Number(tx.balanceAfter).toFixed(2)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'deposit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Submit Deposit Request</h2>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Payment Method (10 Rails Supported)
              </label>
              <select
                value={selectedDepMethodId}
                onChange={(e) => setSelectedDepMethodId(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {methods
                  .filter((m) => m.supportsDeposit)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (Min ${m.minDeposit})
                    </option>
                  ))}
              </select>
            </div>

            {activeDepMethod && (
              <div className="glass-card-subtle rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F3D37A]">
                    {activeDepMethod.accountName}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(activeDepMethod.accountAddress);
                      setCopiedAddr(true);
                      window.setTimeout(() => setCopiedAddr(false), 1800);
                    }}
                    className="text-xs text-[#F3D37A] flex items-center gap-1 hover:underline"
                  >
                    <Copy size={13} />
                    <span>{copiedAddr ? 'Copied' : 'Copy Address'}</span>
                  </button>
                </div>
                <p className="font-mono-num text-xs text-white break-all bg-[#06130E] p-2.5 rounded-lg border border-emerald-500/20">
                  {activeDepMethod.accountAddress}
                </p>
                {activeDepMethod.qrCodeUrl && safeHref(activeDepMethod.qrCodeUrl) !== '#' ? (
                  <img
                    src={safeHref(activeDepMethod.qrCodeUrl)}
                    alt={`${activeDepMethod.name} QR Code`}
                    referrerPolicy="no-referrer"
                    className="w-32 h-32 rounded-lg bg-white p-1 object-contain"
                  />
                ) : (
                  <div className="flex items-center gap-2 text-[11px] text-emerald-300/75">
                    <QrCode size={14} />
                    <span>{activeDepMethod.instructions}</span>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                  Amount (USD)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={depAmount}
                  onChange={(e) => setDepAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm font-mono-num text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                  Transaction ID / Hash
                </label>
                <input
                  type="text"
                  value={depTxId}
                  onChange={(e) => setDepTxId(e.target.value)}
                  placeholder="Enter exact TXID"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm font-mono-num text-white"
                />
              </div>
            </div>

            <label className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-dashed border-[#D4AF37]/40 bg-[#06130E]/60 text-xs text-emerald-100 cursor-pointer hover:bg-emerald-950/40">
              {uploadingProof ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
              <span>{depProofUrl ? 'Payment Screenshot Uploaded' : 'Upload Payment Proof'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleUploadDepositProof(e.target.files?.[0])}
              />
            </label>

            <button
              type="button"
              onClick={handleSubmitDeposit}
              disabled={busy || uploadingProof}
              className="w-full min-h-[46px] rounded-xl gold-gradient-btn text-sm font-semibold"
            >
              {busy ? 'Submitting...' : 'Submit Deposit'}
            </button>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Deposit History</h2>
            <div className="space-y-3">
              {deposits.map((dep) => (
                <div key={dep.id} className="glass-card-subtle rounded-xl p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">
                      {dep.methodName} · ${Number(dep.amount).toFixed(2)}
                    </span>
                    <span
                      className={`font-semibold capitalize ${
                        dep.status === 'approved'
                          ? 'text-emerald-300'
                          : dep.status === 'rejected'
                            ? 'text-red-300'
                            : 'text-[#F3D37A]'
                      }`}
                    >
                      {dep.status}
                    </span>
                  </div>
                  <p className="font-mono-num text-emerald-300/75 truncate">
                    TX: {dep.transactionId}
                  </p>
                  {dep.adminNote && <p className="text-emerald-200/80">{dep.adminNote}</p>}
                </div>
              ))}
              {deposits.length === 0 && (
                <p className="text-xs text-emerald-300/70">No deposits submitted yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'withdraw' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Request Withdrawal</h2>

            {user.honorScore < minHonorWithdraw && (
              <div className="p-3.5 rounded-xl border border-amber-400/40 bg-amber-950/40 text-amber-200 text-xs flex items-start gap-2">
                <ShieldAlert size={16} className="shrink-0 mt-0.5 text-[#F3D37A]" />
                <span>
                  Withdrawals require Honor Score {minHonorWithdraw}+. Your current score is{' '}
                  {user.honorScore}. Complete valid tasks to restore your score.
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Payout Method
              </label>
              <select
                value={selectedWdMethodId}
                onChange={(e) => setSelectedWdMethodId(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white"
              >
                {methods
                  .filter((m) => m.supportsWithdraw)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (Min ${m.minWithdraw} · Fee {m.feePercent}%)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Amount (USD)
              </label>
              <input
                type="number"
                step="0.5"
                value={wdAmount}
                onChange={(e) => setWdAmount(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm font-mono-num text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200 mb-1.5">
                Destination Wallet / Account Number
              </label>
              <input
                type="text"
                value={wdAddress}
                onChange={(e) => setWdAddress(e.target.value)}
                placeholder="Enter TRC20 address, Binance UID, or bKash/Bank account"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#06130E] border border-emerald-500/25 text-sm text-white"
              />
            </div>

            <div className="glass-card-subtle rounded-xl p-3 text-xs flex items-center justify-between font-mono-num">
              <span className="text-emerald-300/80">Fee: ${wdFee.toFixed(2)}</span>
              <span className="text-[#F3D37A] font-bold">Net Payout: ${wdNet.toFixed(2)}</span>
            </div>

            <button
              type="button"
              onClick={handleSubmitWithdrawal}
              disabled={busy || user.honorScore < minHonorWithdraw}
              className="w-full min-h-[46px] rounded-xl gold-gradient-btn text-sm font-semibold disabled:opacity-50"
            >
              {busy ? 'Processing...' : 'Submit Withdrawal Request'}
            </button>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Withdrawal History</h2>
            <div className="space-y-3">
              {withdrawals.map((wd) => (
                <div key={wd.id} className="glass-card-subtle rounded-xl p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">
                      {wd.methodName} · ${Number(wd.amount).toFixed(2)} (Net $
                      {Number(wd.netAmount).toFixed(2)})
                    </span>
                    <span
                      className={`font-semibold capitalize ${
                        wd.status === 'approved'
                          ? 'text-emerald-300'
                          : wd.status === 'rejected'
                            ? 'text-red-300'
                            : 'text-[#F3D37A]'
                      }`}
                    >
                      {wd.status}
                    </span>
                  </div>
                  <p className="font-mono-num text-emerald-300/75 truncate">
                    To: {wd.destinationAddress}
                  </p>
                  {wd.adminNote && <p className="text-emerald-200/80">{wd.adminNote}</p>}
                </div>
              ))}
              {withdrawals.length === 0 && (
                <p className="text-xs text-emerald-300/70">No withdrawal requests yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { X } from 'lucide-react';

interface LiveRefreshModalProps {
  open: boolean;
  hasServerApiKey: boolean;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
  onRefresh: (personalKey: string) => void;
}

export function LiveRefreshModal({
  open,
  hasServerApiKey,
  isLoading,
  error,
  onClose,
  onRefresh,
}: LiveRefreshModalProps) {
  const [keyInput, setKeyInput] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRefresh(keyInput.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white border border-[#E2E8F0] rounded-lg max-w-md w-full p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Fetch Live CPCB Readings
            </h2>
            <p className="text-xs text-[#64748B] mt-1">
              Calls <span className="font-mono">api.data.gov.in</span> through the backend proxy. Your key is used for this single request and never stored.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="data-gov-key"
              className="block text-xs font-medium text-[#334155] mb-1.5"
            >
              Personal data.gov.in API Key{' '}
              {hasServerApiKey ? '(optional — server secret configured)' : '(required)'}
            </label>
            <input
              id="data-gov-key"
              type="password"
              autoComplete="off"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Paste key from data.gov.in -> My Account"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
            />
          </div>

          {error && (
            <div className="text-xs text-[#DC2626] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isLoading || (!hasServerApiKey && !keyInput.trim())}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-md hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? 'Fetching...' : 'Fetch Live Data'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { DATASET } from '../data/dataset';
import { buildShareUrl } from '../domain/share';
import { getTeamPicks, type DraftState } from '../domain/draft';
import { Icon } from './Icon';
import { Modal } from './Modal';

export function ShareDialog({
  state,
  onClose,
  notify,
}: {
  state: DraftState;
  onClose: () => void;
  notify: (message: string, tone?: 'info' | 'success' | 'warn' | 'error') => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const url = useMemo(() => buildShareUrl(state, window.location.href), [state]);
  const urlRef = useRef(url);
  const closedRef = useRef(false);
  useEffect(
    () => () => {
      closedRef.current = true;
    },
    [],
  );
  // A changed draft means a changed link: the old "Copied" state is stale.
  useEffect(() => {
    urlRef.current = url;
    setCopied(false);
  }, [url]);
  const handleClose = () => {
    closedRef.current = true;
    onClose();
  };
  const picks = getTeamPicks(state, 'radiant').length + getTeamPicks(state, 'dire').length;

  const copy = async () => {
    const targetUrl = url;
    // Ignore a clipboard completion that lands after close/unmount or after
    // the link changed: no stale "Copied" state, no orphan toast.
    const stillCurrent = () => !closedRef.current && urlRef.current === targetUrl;
    try {
      await navigator.clipboard.writeText(targetUrl);
      if (!stillCurrent()) return;
      setCopied(true);
      notify('Draft link copied.', 'success');
    } catch {
      if (closedRef.current) return;
      if (urlRef.current !== targetUrl) {
        // The draft changed while the clipboard write was pending: the
        // fallback must not copy the stale link, but silence is worse —
        // select the current link and say what happened.
        inputRef.current?.focus();
        inputRef.current?.select();
        notify('The draft link changed while copying. Press Copy again for the current link.', 'warn');
        return;
      }
      inputRef.current?.focus();
      inputRef.current?.select();
      try {
        const ok = document.execCommand('copy');
        if (ok) {
          setCopied(true);
          notify('Draft link copied.', 'success');
        } else throw new Error('copy rejected');
      } catch {
        notify('Copy is blocked by this browser. The link is selected — press Ctrl/Cmd+C.', 'warn');
      }
    }
  };

  return (
    <Modal
      title="Share this draft"
      subtitle="The full state travels in the URL. No account, upload or server involved."
      onClose={handleClose}
      eyebrow="Copy draft link"
    >
      <div className="share-summary">
        <span><Icon name="crosshair" size={14} />{picks} heroes placed</span>
        <span><Icon name="layers" size={14} />{state.mode === 'captains' ? 'Captains Mode' : state.mode === 'quick' ? 'Quick Draft' : 'Ranked All Pick'}</span>
        <span><Icon name="chart" size={14} />Patch {DATASET.gamePatch}</span>
      </div>
      <label className="field-label" htmlFor="share-url">Draft link</label>
      <div className="share-field">
        <input
          id="share-url"
          ref={inputRef}
          data-autofocus
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
          spellCheck={false}
        />
        <button type="button" className={copied ? 'btn btn--success' : 'btn btn--primary'} onClick={copy}>
          <Icon name={copied ? 'check' : 'copy'} size={15} />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className="share-note">
        The link preserves mode, first-pick side, picks, bans and position assignments. It contains no
        personal data. If the dataset patch changes, the recipient sees a clear mismatch warning rather
        than a silent reinterpretation.
      </p>
      <div className="share-actions">
        <button type="button" className="btn btn--ghost" onClick={handleClose}>Close</button>
        <a
          className="btn btn--secondary"
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label="Open link (opens in a new tab)"
        >
          <Icon name="external" size={15} />
          Open link
        </a>
      </div>
    </Modal>
  );
}

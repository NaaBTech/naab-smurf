import { DATASET } from '../data/dataset';
import { formatDate } from '../lib/format';
import { Icon } from './Icon';
import { Modal } from './Modal';

export function DataNotes({
  onClose,
  restoreFocusTo = null,
}: {
  onClose: () => void;
  restoreFocusTo?: HTMLElement | null;
}) {
  return (
    <Modal
      title="Data, scoring and limits"
      subtitle="Everything the Draft Lab knows, where it came from, and what it refuses to claim."
      onClose={onClose}
      size="wide"
      restoreFocusTo={restoreFocusTo}
      eyebrow={`Dataset ${DATASET.id} · updated ${formatDate(DATASET.lastUpdated)}`}
    >
      <div className="prose">
        <section>
          <h3>What powers the numbers</h3>
          <p>
            Hero metadata and directional matchup outcomes come from{' '}
            <a
              href={DATASET.providerUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="OpenDota (opens in a new tab)"
            >
              OpenDota <Icon name="external" size={12} />
            </a>
            . For every hero pair, the shipped file records how many parsed public matches the
            candidate won when facing that opponent. The current build covers{' '}
            <strong>{DATASET.matchupDirections.toLocaleString('en-US')}</strong> directional pairs and{' '}
            <strong>{DATASET.totalMatchupGames.toLocaleString('en-US')}</strong> games, retrieved on{' '}
            {formatDate(DATASET.sourceRetrievedAt)} and stamped for statistical patch{' '}
            <strong>{DATASET.patch}</strong>. Draft rules and curated mechanics are separately verified for{' '}
            <strong>{DATASET.gamePatch}</strong>.
          </p>
          <div className="fact-grid">
            <div>
              <span>Population</span>
              <strong>Public parsed matches</strong>
              <small>{DATASET.population}</small>
            </div>
            <div>
              <span>Rank scope</span>
              <strong>All ranks</strong>
              <small>No bracket split is present in the shipped sample.</small>
            </div>
            <div>
              <span>Window</span>
              <strong>Rolling provider sample</strong>
              <small>{DATASET.matchupWindow}</small>
            </div>
            <div>
              <span>Professional data</span>
              <strong>Kept separate</strong>
              <small>{DATASET.proPopulation}</small>
            </div>
            <div>
              <span>Patch alignment</span>
              <strong>Rolling, not patch-filtered</strong>
              <small>{DATASET.patchAlignment}</small>
            </div>
            <div>
              <span>Game version</span>
              <strong>{DATASET.gamePatch}</strong>
              <small>
                Released {formatDate(DATASET.gamePatchReleased)}; notes reviewed{' '}
                {formatDate(DATASET.patchVerifiedAt)}. The matchup dataset was built{' '}
                {formatDate(DATASET.generatedAt)} for patch {DATASET.patch} and remains rolling; it is not a{' '}
                {DATASET.gamePatch} cohort.
              </small>
            </div>
          </div>
          <p>
            The meta term uses a rolling public aggregate and is deliberately bounded. It is not a{' '}
            {DATASET.gamePatch}-only win rate. {DATASET.metaCaveat}
          </p>
        </section>

        <section>
          <h3>Three kinds of evidence — never blended silently</h3>
          <div className="evidence-classes">
            {DATASET.evidenceClasses.map((item) => (
              <div key={item.id} className={`evidence-class evidence-class--${item.id}`}>
                <span className="evidence-class__tag">{item.label}</span>
                <p>{item.detail}</p>
              </div>
            ))}
          </div>
          <p>
            A statistical edge is an observed outcome. A curated synergy is an editorial combination. A
            mechanically inferred interaction is an ability ruling. The interface keeps those labels
            attached to every reason, so a modelled synergy is never read as a proven matchup result.
          </p>
        </section>

        <section>
          <h3>How a Draft Fit score is built</h3>
          <p>
            Draft Fit is a transparent heuristic, not a trained win-probability model. It starts at a
            neutral baseline and adds or subtracts bounded contributions:
          </p>
          <ul className="prose-list">
            <li>
              <strong>Matchups</strong> — shrunk win-rate edges against revealed enemy heroes, weighted by
              confidence.
            </li>
            <li>
              <strong>Mechanics</strong> — curated ability interactions such as silence into a
              mobility-reliant core, or a dispel into a setup combo.
            </li>
            <li>
              <strong>Synergy</strong> — curated combinations and composition overlap with allies.
              Allied-pair win rates are not available and are not claimed.
            </li>
            <li>
              <strong>Role and lane</strong> — editorial position affinity plus a modelled lane exchange
              against the revealed opposing lane.
            </li>
            <li>
              <strong>Composition</strong> — gaps the lineup still needs, such as reliable disable, save,
              initiation, wave clear or frontline.
            </li>
            <li>
              <strong>Meta</strong> — a bounded hero-level public win-rate adjustment, never the main
              driver of the ranking.
            </li>
          </ul>
          <p>
            Scores are capped at 1–99 and labelled <em>Draft Fit</em>. They answer “how well does this
            hero fit this draft?” — not “how likely is this team to win?”
          </p>
        </section>

        <section>
          <h3>Small samples and confidence</h3>
          <p>
            Matchup rates are smoothed toward 50% using a Beta-style prior, so a 12-game sample cannot
            dominate the ranking. Every matchup shows its game count and a confidence band:
          </p>
          <div className="confidence-legend">
            <div><span className="confidence confidence--strong"><span className="confidence__dots"><i className="is-on" /><i className="is-on" /><i className="is-on" /><i className="is-on" /></span>Strong evidence</span><p>Several large samples, roughly 200+ games, support the read.</p></div>
            <div><span className="confidence confidence--moderate"><span className="confidence__dots"><i className="is-on" /><i className="is-on" /><i className="is-on" /><i /></span>Moderate evidence</span><p>A meaningful sample, roughly 80+ games, plus supporting context.</p></div>
            <div><span className="confidence confidence--limited"><span className="confidence__dots"><i className="is-on" /><i className="is-on" /><i /><i /></span>Limited evidence</span><p>A small sample, mechanics, or composition logic carry the read.</p></div>
            <div><span className="confidence confidence--insufficient"><span className="confidence__dots"><i className="is-on" /><i /><i /><i /></span>Insufficient data</span><p>No meaningful sample yet. Only role and composition heuristics apply.</p></div>
          </div>
          <p>
            Confidence describes the evidence, not how good the pick is. A high-confidence unfavourable
            matchup is still unfavourable; a low-confidence favourable one is still uncertain.
          </p>
        </section>

        <section>
          <h3>What is deliberately missing</h3>
          <ul className="prose-list">
            {DATASET.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
          <p>
            The dataset is all-ranks only and does not fabricate bracket-specific evidence. Shared
            drafts carry their dataset and patch IDs so a mismatch is visible when they are reopened.
          </p>
        </section>

        <section>
          <h3>Attribution</h3>
          <p>{DATASET.attribution}</p>
          <p className="fine-print">
            Mechanical notes are editorial content reviewed against the{' '}
            <a
              href={DATASET.patchNotesUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`${DATASET.gamePatch} patch notes (opens in a new tab)`}
            >
              {DATASET.gamePatch} patch notes <Icon name="external" size={12} />
            </a>{' '}
            on {formatDate(DATASET.patchVerifiedAt)}. They are not extracted from Valve&apos;s game files
            automatically and must be re-reviewed when abilities change. Numeric values and item
            interactions are not modelled. This tool is not a prediction service and does not guarantee
            match outcomes.
          </p>
        </section>
      </div>
    </Modal>
  );
}

export function ContactDialogue({ onClose }: { onClose: () => void }) {
  return (
    <section className="dialogue-card" aria-live="polite">
      <div className="dialogue-speaker">
        <span className="speaker-avatar">M</span>
        <span>
          <strong>THE FIXER</strong>
          <small>OLD TOWN CONTACT</small>
        </span>
        <span className="dialogue-tag">UNAFFILIATED</span>
      </div>
      <p>
        “You’re new. That means nobody owes you anything yet—and nobody
        knows what you’re worth. Welcome to Ashfall.”
      </p>
      <button className="dialogue-continue" onClick={onClose}>
        CLOSE <span>ESC</span>
      </button>
    </section>
  );
}
